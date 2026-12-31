using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using ImmersiveIndia.Api.Models;
using ImmersiveIndia.Api.Options;
using Microsoft.Extensions.Options;

namespace ImmersiveIndia.Api.Services;

public sealed partial class JobStore
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly string _shopsRoot;
    private readonly string _uploadsRoot;
    private readonly string _generationsRoot;
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();
    private readonly ConcurrentDictionary<string, string> _jobFileIndex = new();

    public JobStore(IOptions<StorageOptions> storageOptions, IWebHostEnvironment env)
    {
        var opts = storageOptions.Value;
        var baseDir = ResolveProjectBaseDirectory(env.ContentRootPath);

        _shopsRoot = ResolveConfiguredPath(opts.ShopsPath, baseDir, env.ContentRootPath);
        _uploadsRoot = ResolveConfiguredPath(opts.UploadsPath, baseDir, env.ContentRootPath);
        _generationsRoot = ResolveConfiguredPath(opts.GenerationsPath, baseDir, env.ContentRootPath);

        Directory.CreateDirectory(_shopsRoot);
        Directory.CreateDirectory(_uploadsRoot);
        Directory.CreateDirectory(_generationsRoot);
    }

    public static bool IsValidJobId(string jobId) =>
        !string.IsNullOrWhiteSpace(jobId) && JobIdRegex().IsMatch(jobId);

    public static bool IsValidShopId(string shopId) =>
        !string.IsNullOrWhiteSpace(shopId) && ShopIdRegex().IsMatch(shopId);

    public static string SanitizeShopId(string? rawShopId)
    {
        if (!string.IsNullOrWhiteSpace(rawShopId))
        {
            var chars = rawShopId.Trim().ToLowerInvariant()
                .Select(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' ? ch : '-')
                .ToArray();
            var cleaned = new string(chars).Trim('-', '_');
            while (cleaned.Contains("--", StringComparison.Ordinal))
            {
                cleaned = cleaned.Replace("--", "-", StringComparison.Ordinal);
            }
            if (cleaned.Length > 40)
            {
                cleaned = cleaned[..40].TrimEnd('-', '_');
            }
            if (cleaned.Length >= 3 && IsValidShopId(cleaned))
            {
                return cleaned;
            }
        }
        return $"shop-{Guid.NewGuid():N}"[..13];
    }

    public (string RootDir, string InputDir, string AnalysisDir, string OutputDir) PrepareShopGenerationDirectories(
        string shopId,
        string jobId)
    {
        EnsureValidShopId(shopId);
        EnsureValidJobId(jobId);
        var genRoot = Path.Combine(_shopsRoot, shopId, "generations", jobId);
        var inputDir = Path.Combine(genRoot, "input");
        var analysisDir = Path.Combine(genRoot, "analysis");
        var outputDir = Path.Combine(genRoot, "output");
        Directory.CreateDirectory(inputDir);
        Directory.CreateDirectory(analysisDir);
        Directory.CreateDirectory(outputDir);
        return (genRoot, inputDir, analysisDir, outputDir);
    }

    public string GetJobUploadsDirectory(string jobId)
    {
        EnsureValidJobId(jobId);
        return Path.Combine(_uploadsRoot, jobId);
    }

    public string GetJobGenerationDirectory(string jobId)
    {
        EnsureValidJobId(jobId);
        return Path.Combine(_generationsRoot, jobId);
    }

    public async Task<GenerationJobRecord> CreateJobAsync(
        string shopId,
        string jobId,
        string inputDir,
        string analysisDir,
        string outputDir,
        List<UploadedImageInfo> images,
        CancellationToken ct)
    {
        EnsureValidShopId(shopId);
        EnsureValidJobId(jobId);
        var now = DateTimeOffset.UtcNow;
        var genRoot = Path.Combine(_shopsRoot, shopId, "generations", jobId);
        Directory.CreateDirectory(genRoot);

        var record = new GenerationJobRecord
        {
            JobId = jobId,
            ShopId = shopId,
            Status = GenerationStatus.Uploaded,
            Progress = 0,
            Message = $"Uploaded {images.Count} shop images for '{shopId}'. Ready to generate 3D shop.",
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
            Images = images,
            InputDir = inputDir,
            AnalysisDir = analysisDir,
            OutputDir = outputDir
        };

        var jobFile = Path.Combine(genRoot, "job.json");
        _jobFileIndex[jobId] = jobFile;
        await SaveJobToFileAsync(jobId, jobFile, record, ct);
        return record;
    }

    public async Task<GenerationJobRecord?> GetJobAsync(string jobId, CancellationToken ct)
    {
        if (!IsValidJobId(jobId))
        {
            return null;
        }

        var jobFile = ResolveExistingJobFile(jobId);
        if (jobFile is null)
        {
            return null;
        }

        var gate = _locks.GetOrAdd(jobId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var json = await File.ReadAllTextAsync(jobFile, ct);
            return JsonSerializer.Deserialize<GenerationJobRecord>(json, JsonOptions);
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<GenerationJobRecord?> UpdateJobAsync(
        string jobId,
        Action<GenerationJobRecord> mutate,
        CancellationToken ct)
    {
        if (!IsValidJobId(jobId))
        {
            return null;
        }

        var jobFile = ResolveExistingJobFile(jobId);
        if (jobFile is null)
        {
            return null;
        }

        var gate = _locks.GetOrAdd(jobId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var json = await File.ReadAllTextAsync(jobFile, ct);
            var record = JsonSerializer.Deserialize<GenerationJobRecord>(json, JsonOptions);
            if (record is null)
            {
                return null;
            }

            mutate(record);
            record.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await WriteJobAtomicAsync(jobFile, record, ct);
            return record;
        }
        finally
        {
            gate.Release();
        }
    }

    private string? ResolveExistingJobFile(string jobId)
    {
        if (_jobFileIndex.TryGetValue(jobId, out var cached) && File.Exists(cached))
        {
            return cached;
        }

        if (Directory.Exists(_shopsRoot))
        {
            foreach (var shopDir in Directory.EnumerateDirectories(_shopsRoot))
            {
                var candidate = Path.Combine(shopDir, "generations", jobId, "job.json");
                if (File.Exists(candidate))
                {
                    _jobFileIndex[jobId] = candidate;
                    return candidate;
                }
            }
        }

        var legacy = Path.Combine(GetJobGenerationDirectory(jobId), "job.json");
        if (File.Exists(legacy))
        {
            _jobFileIndex[jobId] = legacy;
            return legacy;
        }

        return null;
    }

    private async Task SaveJobToFileAsync(string jobId, string jobFile, GenerationJobRecord record, CancellationToken ct)
    {
        var gate = _locks.GetOrAdd(jobId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            await WriteJobAtomicAsync(jobFile, record, ct);
        }
        finally
        {
            gate.Release();
        }
    }

    private static async Task WriteJobAtomicAsync(string jobFile, GenerationJobRecord record, CancellationToken ct)
    {
        var tempFile = jobFile + ".tmp";
        var json = JsonSerializer.Serialize(record, JsonOptions);
        await File.WriteAllTextAsync(tempFile, json, ct);
        File.Move(tempFile, jobFile, overwrite: true);
    }

    private static void EnsureValidJobId(string jobId)
    {
        if (!IsValidJobId(jobId))
        {
            throw new ArgumentException($"Invalid jobId '{jobId}'.", nameof(jobId));
        }
    }

    private static void EnsureValidShopId(string shopId)
    {
        if (!IsValidShopId(shopId))
        {
            throw new ArgumentException($"Invalid shopId '{shopId}'.", nameof(shopId));
        }
    }

    private static string ResolveConfiguredPath(string configuredPath, string? projectRoot, string contentRoot)
    {
        if (Path.IsPathRooted(configuredPath))
        {
            return Path.GetFullPath(configuredPath);
        }

        if (projectRoot is not null && configuredPath.StartsWith("../..", StringComparison.Ordinal))
        {
            var trimmed = configuredPath.TrimStart('.', '/', '\\');
            return Path.GetFullPath(Path.Combine(projectRoot, trimmed));
        }

        return Path.GetFullPath(Path.Combine(contentRoot, configuredPath));
    }

    private static string? ResolveProjectBaseDirectory(string contentRootPath)
    {
        var dir = new DirectoryInfo(contentRootPath);
        while (dir is not null)
        {
            if (Directory.Exists(Path.Combine(dir.FullName, "storage")) &&
                Directory.Exists(Path.Combine(dir.FullName, "reconstruction-service")))
            {
                return dir.FullName;
            }
            dir = dir.Parent;
        }
        return null;
    }

    [GeneratedRegex("^[a-zA-Z0-9_-]{4,64}$")]
    private static partial Regex JobIdRegex();

    [GeneratedRegex("^[a-zA-Z0-9_-]{3,48}$")]
    private static partial Regex ShopIdRegex();
}
