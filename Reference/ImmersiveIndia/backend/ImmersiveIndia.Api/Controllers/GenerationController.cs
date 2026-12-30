using System.Text.Json;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Options;
using ImmersiveIndia.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Controllers;

[ApiController]
[Route("api/generation")]
public sealed class GenerationController : ControllerBase
{
    private readonly JobStore _jobStore;
    private readonly ImageValidator _validator;
    private readonly GenerationQueue _queue;
    private readonly UploadLimitsOptions _limits;

    public GenerationController(
        JobStore jobStore,
        ImageValidator validator,
        GenerationQueue queue,
        IOptions<UploadLimitsOptions> limits)
    {
        _jobStore = jobStore;
        _validator = validator;
        _queue = queue;
        _limits = limits.Value;
    }

    [HttpPost("upload")]
    public async Task<ActionResult<UploadResponse>> Upload(CancellationToken ct)
    {
        if (!Request.HasFormContentType)
        {
            return BadRequest(new { error = "Request must be multipart/form-data containing shop images." });
        }

        var form = await Request.ReadFormAsync(ct);
        var files = form.Files;

        var validation = await _validator.ValidateBatchAsync(files, ct);
        if (!validation.IsValid)
        {
            return BadRequest(new { error = validation.ErrorMessage });
        }

        var rawShopId = form.TryGetValue("shopId", out var shopIdVal) ? shopIdVal.ToString() : null;
        var shopId = JobStore.SanitizeShopId(rawShopId);
        var jobId = $"gen-{DateTimeOffset.UtcNow:yyyyMMddHHmmss}-{Guid.NewGuid():N}"[..27];
        var (_, inputDir, analysisDir, outputDir) = _jobStore.PrepareShopGenerationDirectories(shopId, jobId);

        var uploadedImages = new List<UploadedImageInfo>(files.Count);
        for (var i = 0; i < files.Count; i++)
        {
            var file = files[i];
            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
            var safeStem = SanitizeStem(Path.GetFileNameWithoutExtension(file.FileName));
            var storedName = $"{i + 1:D2}_{safeStem}{ext}";
            var fullPath = Path.Combine(inputDir, storedName);

            await using (var fs = System.IO.File.Create(fullPath))
            {
                await file.CopyToAsync(fs, ct);
            }

            uploadedImages.Add(new UploadedImageInfo
            {
                FileName = storedName,
                OriginalName = Path.GetFileName(file.FileName),
                ContentType = ImageValidator.NormalizeContentType(ext),
                SizeBytes = file.Length,
                RelativePath = Path.Combine("shops", shopId, "generations", jobId, "input", storedName).Replace('\\', '/')
            });
        }

        var record = await _jobStore.CreateJobAsync(shopId, jobId, inputDir, analysisDir, outputDir, uploadedImages, ct);
        return CreatedAtAction(
            nameof(GetStatus),
            new { jobId = record.JobId },
            new UploadResponse
            {
                JobId = record.JobId,
                ShopId = record.ShopId,
                Status = record.Status,
                Progress = record.Progress,
                Message = record.Message,
                ImageCount = record.Images.Count,
                MinImagesRequired = _limits.MinImages,
                Images = record.Images
            });
    }

    [HttpPost("{jobId}/start")]
    public async Task<ActionResult<JobStatusResponse>> Start(string jobId, CancellationToken ct)
    {
        if (!JobStore.IsValidJobId(jobId))
        {
            return BadRequest(new { error = "Invalid generation job ID." });
        }

        var job = await _jobStore.GetJobAsync(jobId, ct);
        if (job is null)
        {
            return NotFound(new { error = $"Generation job '{jobId}' was not found." });
        }

        if (job.Status == GenerationStatus.Completed)
        {
            return Ok(ToStatusResponse(job));
        }

        if (job.Status is GenerationStatus.Analyzing or GenerationStatus.BuildingScene
            or GenerationStatus.Exporting or GenerationStatus.Validating)
        {
            return Accepted(ToStatusResponse(job));
        }

        var updated = await _jobStore.UpdateJobAsync(jobId, j =>
        {
            j.Status = GenerationStatus.Analyzing;
            j.Progress = 2;
            j.Message = "Queued for AI image analysis and 3D scene generation...";
            j.Error = null;
        }, ct);

        await _queue.EnqueueAsync(jobId, ct);
        return Accepted(ToStatusResponse(updated!));
    }

    [HttpGet("{jobId}/status")]
    public async Task<ActionResult<JobStatusResponse>> GetStatus(string jobId, CancellationToken ct)
    {
        if (!JobStore.IsValidJobId(jobId))
        {
            return BadRequest(new { error = "Invalid generation job ID." });
        }

        var job = await _jobStore.GetJobAsync(jobId, ct);
        if (job is null)
        {
            return NotFound(new { error = $"Generation job '{jobId}' was not found." });
        }

        return Ok(ToStatusResponse(job));
    }

    [HttpGet("{jobId}/model")]
    public async Task<IActionResult> GetModel(string jobId, CancellationToken ct)
    {
        if (!JobStore.IsValidJobId(jobId))
        {
            return BadRequest(new { error = "Invalid generation job ID." });
        }

        var job = await _jobStore.GetJobAsync(jobId, ct);
        if (job is null)
        {
            return NotFound(new { error = $"Generation job '{jobId}' was not found." });
        }

        if (job.Status != GenerationStatus.Completed || string.IsNullOrWhiteSpace(job.ModelPath) || !System.IO.File.Exists(job.ModelPath))
        {
            return Conflict(new
            {
                error = job.Status == GenerationStatus.Failed
                    ? (job.Error ?? "Generation failed; no GLB model is available.")
                    : $"Model is not ready yet (current status: {job.Status})."
            });
        }

        var downloadLabel = string.IsNullOrWhiteSpace(job.ShopId) ? job.JobId : $"{job.ShopId}-{job.JobId}";
        return PhysicalFile(
            job.ModelPath,
            contentType: "model/gltf-binary",
            fileDownloadName: $"immersive-india-{downloadLabel}.glb",
            enableRangeProcessing: true);
    }

    [HttpGet("{jobId}/preview")]
    public async Task<ActionResult<PreviewResponse>> GetPreview(string jobId, CancellationToken ct)
    {
        if (!JobStore.IsValidJobId(jobId))
        {
            return BadRequest(new { error = "Invalid generation job ID." });
        }

        var job = await _jobStore.GetJobAsync(jobId, ct);
        if (job is null)
        {
            return NotFound(new { error = $"Generation job '{jobId}' was not found." });
        }

        var modelReady = job.Status == GenerationStatus.Completed
            && !string.IsNullOrWhiteSpace(job.ModelPath)
            && System.IO.File.Exists(job.ModelPath);

        long? fileSizeBytes = modelReady ? new FileInfo(job.ModelPath!).Length : null;

        JsonElement? fullScene = null;
        if (!string.IsNullOrWhiteSpace(job.SceneJsonPath) && System.IO.File.Exists(job.SceneJsonPath))
        {
            var sceneText = await System.IO.File.ReadAllTextAsync(job.SceneJsonPath, ct);
            using var doc = JsonDocument.Parse(sceneText);
            fullScene = doc.RootElement.Clone();
        }

        JsonElement? shopMetadata = job.ShopMetadata;
        if (!shopMetadata.HasValue && !string.IsNullOrWhiteSpace(job.ShopMetadataPath) && System.IO.File.Exists(job.ShopMetadataPath))
        {
            var metaText = await System.IO.File.ReadAllTextAsync(job.ShopMetadataPath, ct);
            using var doc = JsonDocument.Parse(metaText);
            shopMetadata = doc.RootElement.Clone();
        }

        return Ok(new PreviewResponse
        {
            JobId = job.JobId,
            ShopId = string.IsNullOrWhiteSpace(job.ShopId) ? null : job.ShopId,
            Status = job.Status,
            ModelReady = modelReady,
            ModelUrl = modelReady ? $"/api/generation/{job.JobId}/model" : null,
            DownloadUrl = modelReady ? $"/api/generation/{job.JobId}/model" : null,
            FileSizeBytes = fileSizeBytes,
            ImageCount = job.Images.Count,
            Images = job.Images,
            SceneSummary = job.SceneSummary,
            Scene = fullScene,
            ShopMetadata = shopMetadata,
            Validation = job.Validation,
            CreatedAtUtc = job.CreatedAtUtc,
            UpdatedAtUtc = job.UpdatedAtUtc
        });
    }

    private static JobStatusResponse ToStatusResponse(GenerationJobRecord job)
    {
        var modelReady = job.Status == GenerationStatus.Completed
            && !string.IsNullOrWhiteSpace(job.ModelPath)
            && System.IO.File.Exists(job.ModelPath);

        return new JobStatusResponse
        {
            JobId = job.JobId,
            ShopId = string.IsNullOrWhiteSpace(job.ShopId) ? null : job.ShopId,
            Status = job.Status,
            Progress = job.Progress,
            Message = job.Message,
            Error = job.Error,
            ImageCount = job.Images.Count,
            ModelReady = modelReady,
            CreatedAtUtc = job.CreatedAtUtc,
            UpdatedAtUtc = job.UpdatedAtUtc,
            SceneSummary = job.SceneSummary,
            Validation = job.Validation
        };
    }

    private static string SanitizeStem(string stem)
    {
        if (string.IsNullOrWhiteSpace(stem))
        {
            return "image";
        }

        var chars = stem.Select(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' ? ch : '_').ToArray();
        var cleaned = new string(chars).Trim('_');
        if (cleaned.Length > 32)
        {
            cleaned = cleaned[..32];
        }
        return string.IsNullOrEmpty(cleaned) ? "image" : cleaned;
    }
}
