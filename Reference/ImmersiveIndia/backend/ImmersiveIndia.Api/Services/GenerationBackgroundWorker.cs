using System.Threading.Channels;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Options;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services;

public sealed class GenerationQueue
{
    private readonly Channel<string> _channel = Channel.CreateUnbounded<string>(
        new UnboundedChannelOptions { SingleReader = true, SingleWriter = false });

    public ValueTask EnqueueAsync(string jobId, CancellationToken ct = default) =>
        _channel.Writer.WriteAsync(jobId, ct);

    public IAsyncEnumerable<string> DequeueAllAsync(CancellationToken ct) =>
        _channel.Reader.ReadAllAsync(ct);
}

public sealed class GenerationBackgroundWorker : BackgroundService
{
    private readonly GenerationQueue _queue;
    private readonly JobStore _jobStore;
    private readonly ReconstructionClient _client;
    private readonly ReconstructionServiceOptions _options;
    private readonly ILogger<GenerationBackgroundWorker> _logger;

    public GenerationBackgroundWorker(
        GenerationQueue queue,
        JobStore jobStore,
        ReconstructionClient client,
        IOptions<ReconstructionServiceOptions> options,
        ILogger<GenerationBackgroundWorker> logger)
    {
        _queue = queue;
        _jobStore = jobStore;
        _client = client;
        _options = options.Value;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var jobId in _queue.DequeueAllAsync(stoppingToken))
        {
            await ProcessJobAsync(jobId, stoppingToken);
        }
    }

    private async Task ProcessJobAsync(string jobId, CancellationToken stoppingToken)
    {
        var job = await _jobStore.GetJobAsync(jobId, stoppingToken);
        if (job is null)
        {
            _logger.LogWarning("Skipping missing job {JobId}", jobId);
            return;
        }

        var inputDir = !string.IsNullOrWhiteSpace(job.InputDir)
            ? job.InputDir!
            : _jobStore.GetJobUploadsDirectory(jobId);
        var outputDir = !string.IsNullOrWhiteSpace(job.OutputDir)
            ? job.OutputDir!
            : _jobStore.GetJobGenerationDirectory(jobId);
        var analysisDir = !string.IsNullOrWhiteSpace(job.AnalysisDir)
            ? job.AnalysisDir!
            : outputDir;

        var imagePaths = job.Images
            .Select(img => Path.Combine(inputDir, img.FileName))
            .Where(File.Exists)
            .ToList();

        if (imagePaths.Count == 0)
        {
            await MarkFailedAsync(jobId, "No uploaded image files were found on disk for this job.", stoppingToken);
            return;
        }

        try
        {
            await _jobStore.UpdateJobAsync(jobId, j =>
            {
                j.Status = GenerationStatus.Analyzing;
                j.Progress = 5;
                j.Message = "Starting Python image analysis & Blender reconstruction pipeline...";
                j.Error = null;
            }, stoppingToken);

            var shopId = string.IsNullOrWhiteSpace(job.ShopId) ? jobId : job.ShopId;
            await _client.StartAsync(jobId, shopId, imagePaths, analysisDir, outputDir, stoppingToken);

            var timeout = TimeSpan.FromMinutes(Math.Max(2, _options.TimeoutMinutes));
            var pollDelay = TimeSpan.FromMilliseconds(Math.Max(250, _options.PollIntervalMs));
            var startedAt = DateTimeOffset.UtcNow;

            while (!stoppingToken.IsCancellationRequested)
            {
                if (DateTimeOffset.UtcNow - startedAt > timeout)
                {
                    await MarkFailedAsync(jobId, $"Reconstruction timed out after {timeout.TotalMinutes:F0} minutes.", stoppingToken);
                    return;
                }

                await Task.Delay(pollDelay, stoppingToken);

                var remote = await _client.GetStatusAsync(jobId, stoppingToken);
                if (remote is null)
                {
                    continue;
                }

                if (!ReconstructionClient.TryParseStatus(remote.Status, out var parsedStatus))
                {
                    parsedStatus = GenerationStatus.Analyzing;
                }

                if (parsedStatus == GenerationStatus.Failed)
                {
                    await MarkFailedAsync(
                        jobId,
                        string.IsNullOrWhiteSpace(remote.Error) ? remote.Message : remote.Error!,
                        stoppingToken);
                    return;
                }

                if (parsedStatus == GenerationStatus.Completed)
                {
                    var expectedModelPath = !string.IsNullOrWhiteSpace(remote.ModelPath)
                        ? remote.ModelPath!
                        : Path.Combine(outputDir, "shop.glb");

                    if (!File.Exists(expectedModelPath) || new FileInfo(expectedModelPath).Length <= 1024)
                    {
                        await MarkFailedAsync(
                            jobId,
                            "Reconstruction reported completion, but the generated GLB model file is missing or empty.",
                            stoppingToken);
                        return;
                    }

                    await _jobStore.UpdateJobAsync(jobId, j =>
                    {
                        j.Status = GenerationStatus.Completed;
                        j.Progress = 100;
                        j.Message = remote.Message;
                        j.Error = null;
                        j.ModelPath = expectedModelPath;
                        j.SceneJsonPath = remote.SceneJsonPath ?? Path.Combine(analysisDir, "scene.json");
                        j.ShopMetadataPath = remote.ShopMetadataPath ?? Path.Combine(outputDir, "shop-metadata.json");
                        j.SceneSummary = remote.SceneSummary;
                        j.ShopMetadata = remote.ShopMetadata;
                        j.Validation = remote.Validation;
                    }, stoppingToken);

                    _logger.LogInformation("Job {JobId} (shop {ShopId}) completed successfully.", jobId, shopId);
                    return;
                }

                await _jobStore.UpdateJobAsync(jobId, j =>
                {
                    j.Status = parsedStatus;
                    j.Progress = Math.Clamp(remote.Progress, 0, 99);
                    j.Message = string.IsNullOrWhiteSpace(remote.Message) ? j.Message : remote.Message;
                    if (remote.SceneSummary.HasValue)
                    {
                        j.SceneSummary = remote.SceneSummary;
                    }
                    if (!string.IsNullOrWhiteSpace(remote.SceneJsonPath))
                    {
                        j.SceneJsonPath = remote.SceneJsonPath;
                    }
                }, stoppingToken);
            }
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Could not reach Python reconstruction service for job {JobId}", jobId);
            await MarkFailedAsync(
                jobId,
                $"Could not connect to Python reconstruction service at {_options.BaseUrl}. Start the FastAPI service and retry. ({ex.Message})",
                stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            _logger.LogInformation("Worker shutdown canceled job {JobId}", jobId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected failure processing job {JobId}", jobId);
            await MarkFailedAsync(jobId, ex.Message, stoppingToken);
        }
    }

    private Task MarkFailedAsync(string jobId, string error, CancellationToken ct) =>
        _jobStore.UpdateJobAsync(jobId, j =>
        {
            j.Status = GenerationStatus.Failed;
            j.Progress = 0;
            j.Message = "3D generation failed.";
            j.Error = error;
        }, ct);
}
