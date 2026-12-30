import { type ChangeEvent, type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ImagePlus,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  fetchGenerationPreview,
  fetchGenerationStatus,
  resolveApiUrl,
  startGeneration,
  uploadShopImages,
} from './api';
import { ShopViewer } from './components/ShopViewer';
import type {
  GenerationStatus,
  JobStatusResponse,
  PreviewResponse,
  SelectedImage,
} from './types';

const MIN_IMAGES = Math.max(1, Number(import.meta.env.VITE_MIN_IMAGES ?? 3));
const MAX_IMAGES = Math.max(MIN_IMAGES, Number(import.meta.env.VITE_MAX_IMAGES ?? 20));
const MAX_FILE_SIZE_MB = Math.max(1, Number(import.meta.env.VITE_MAX_FILE_SIZE_MB ?? 15));
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const PIPELINE_STAGES: Array<{ key: GenerationStatus; label: string }> = [
  { key: 'Uploaded', label: 'Uploaded' },
  { key: 'Analyzing', label: 'Analyzing Images' },
  { key: 'BuildingScene', label: 'Building 3D Scene' },
  { key: 'Exporting', label: 'Exporting GLB' },
  { key: 'Validating', label: 'Validating GLB' },
  { key: 'Completed', label: 'Completed' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function stageIndex(status: GenerationStatus): number {
  return PIPELINE_STAGES.findIndex((s) => s.key === status);
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedImages, setSelectedImages] = useState<SelectedImage[]>([]);
  const [shopIdInput, setShopIdInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatusResponse | null>(null);
  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      selectedImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isRunning =
    isSubmitting ||
    (jobStatus !== null &&
      jobStatus.status !== 'Completed' &&
      jobStatus.status !== 'Failed' &&
      jobStatus.status !== 'Uploaded');

  const countValid = selectedImages.length >= MIN_IMAGES && selectedImages.length <= MAX_IMAGES;

  const totalSelectedBytes = useMemo(
    () => selectedImages.reduce((acc, item) => acc + item.file.size, 0),
    [selectedImages]
  );

  const addFiles = (incomingList: FileList | File[]) => {
    const incoming = Array.from(incomingList);
    if (incoming.length === 0) return;

    const errors: string[] = [];
    const accepted: SelectedImage[] = [];
    const maxBytes = MAX_FILE_SIZE_MB * 1024 * 1024;

    for (const file of incoming) {
      const ext = getFileExtension(file.name);
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        errors.push(`"${file.name}" skipped: only JPG, JPEG, PNG, and WebP files are supported.`);
        continue;
      }
      if (file.size <= 0) {
        errors.push(`"${file.name}" skipped: file is empty.`);
        continue;
      }
      if (file.size > maxBytes) {
        errors.push(`"${file.name}" skipped: exceeds ${MAX_FILE_SIZE_MB} MB limit.`);
        continue;
      }
      accepted.push({
        id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setSelectedImages((prev) => {
      const remainingSlots = Math.max(0, MAX_IMAGES - prev.length);
      if (accepted.length > remainingSlots) {
        errors.push(`Maximum ${MAX_IMAGES} images allowed; kept the first ${remainingSlots} additions.`);
        accepted.slice(remainingSlots).forEach((item) => URL.revokeObjectURL(item.previewUrl));
      }
      const next = [...prev, ...accepted.slice(0, remainingSlots)];
      return next;
    });

    setValidationError(errors.length > 0 ? errors.join(' ') : null);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isRunning) return;
    if (e.dataTransfer.files) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeImage = (id: string) => {
    if (isRunning) return;
    setSelectedImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
    setValidationError(null);
  };

  const clearImages = () => {
    if (isRunning) return;
    selectedImages.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setSelectedImages([]);
    setValidationError(null);
  };

  const handleGenerate = async () => {
    if (selectedImages.length < MIN_IMAGES) {
      setValidationError(
        `Please select at least ${MIN_IMAGES} shop images (6–10 varied views recommended).`
      );
      return;
    }

    setValidationError(null);
    setIsSubmitting(true);
    setPreviewData(null);
    setJobStatus(null);
    setJobId(null);

    try {
      const uploadRes = await uploadShopImages(selectedImages.map((s) => s.file), shopIdInput);
      setJobId(uploadRes.jobId);
      setJobStatus({
        jobId: uploadRes.jobId,
        shopId: uploadRes.shopId,
        status: uploadRes.status,
        progress: uploadRes.progress,
        message: uploadRes.message,
        imageCount: uploadRes.imageCount,
        modelReady: false,
        createdAtUtc: new Date().toISOString(),
        updatedAtUtc: new Date().toISOString(),
      });

      const started = await startGeneration(uploadRes.jobId);
      setJobStatus(started);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to start 3D generation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Restore job from URL ?jobId=... on initial mount if present
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialJobId = params.get('jobId')?.trim();
    if (!initialJobId) return;

    let cancelled = false;
    setJobId(initialJobId);
    fetchGenerationStatus(initialJobId)
      .then((status) => {
        if (!cancelled) {
          setJobStatus(status);
        }
      })
      .catch(() => {
        // Ignore stale or unknown jobId in URL
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Keep URL query parameter synchronized with active jobId
  useEffect(() => {
    const url = new URL(window.location.href);
    if (jobId) {
      url.searchParams.set('jobId', jobId);
    } else {
      url.searchParams.delete('jobId');
    }
    window.history.replaceState({}, '', url.toString());
  }, [jobId]);

  // Poll status while job is in progress
  useEffect(() => {
    if (!jobId || !jobStatus) return;
    if (jobStatus.status === 'Completed' || jobStatus.status === 'Failed' || jobStatus.status === 'Uploaded') {
      return;
    }

    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const latest = await fetchGenerationStatus(jobId);
        if (!active) return;
        setJobStatus(latest);
      } catch (err) {
        if (!active) return;
        setJobStatus((prev) =>
          prev
            ? {
                ...prev,
                status: 'Failed',
                error: err instanceof Error ? err.message : 'Lost connection while polling status.',
              }
            : prev
        );
      }
    }, 900);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [jobId, jobStatus?.status]);

  // Fetch preview metadata & model URL cleanly once job reaches Completed
  useEffect(() => {
    if (!jobId || jobStatus?.status !== 'Completed') return;

    let cancelled = false;
    fetchGenerationPreview(jobId)
      .then((preview) => {
        if (!cancelled) {
          setPreviewData(preview);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setValidationError(
            err instanceof Error ? err.message : 'Failed to load generated 3D model preview.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [jobId, jobStatus?.status]);

  const modelReady = Boolean(previewData?.modelReady || jobStatus?.modelReady);
  const rawModelPath =
    previewData?.modelUrl ??
    (modelReady && jobId ? `/api/generation/${encodeURIComponent(jobId)}/model` : null);
  const modelUrl = rawModelPath ? resolveApiUrl(rawModelPath) : null;
  const downloadUrl =
    (previewData?.downloadUrl ?? rawModelPath)
      ? resolveApiUrl((previewData?.downloadUrl ?? rawModelPath)!)
      : null;

  const activeStageIdx = jobStatus ? stageIndex(jobStatus.status) : -1;
  const sceneSummary = previewData?.sceneSummary ?? jobStatus?.sceneSummary;
  const validation = previewData?.validation ?? jobStatus?.validation;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Compact Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <Layers className="h-5 w-5" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Immersive India — Photo to 3D
              </h1>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">
              Upload multiple photos of a shop from different angles. Gemini Vision analyzes the layout,
              fixtures, colors, and products, and Blender builds an interactive First-Person virtual
              shop with a shopkeeper behind the counter.
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <span className="font-semibold">Tip:</span> Minimum {MIN_IMAGES} photos required •{' '}
            <span className="font-medium">6–10 varied views recommended</span> (JPG, PNG, WebP)
          </div>
        </div>
      </header>

      {/* Main Responsive Two-Column Workspace */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left Column: Upload, Validation, Generate, Progress & Insights */}
        <section className="flex flex-col gap-5 lg:col-span-5">
          {/* Upload Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
                1. Shop Photos
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  countValid
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {selectedImages.length} / {MIN_IMAGES}+ selected ({formatBytes(totalSelectedBytes)})
              </span>
            </div>

            {/* Optional Shop Identifier for Multi-Shop Isolation */}
            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-600" htmlFor="shop-id-input">
                Shop Name / ID (Optional — keeps each shop isolated)
              </label>
              <input
                id="shop-id-input"
                type="text"
                disabled={isRunning}
                value={shopIdInput}
                onChange={(e) => setShopIdInput(e.target.value)}
                placeholder="e.g. ganesh-kirana-pune (auto-generated if blank)"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none disabled:opacity-60"
              />
            </div>

            {/* Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isRunning) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !isRunning && fileInputRef.current?.click()}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                isRunning
                  ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
                  : isDragging
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-300 bg-slate-50/50 hover:border-indigo-400 hover:bg-indigo-50/30'
              }`}
            >
              <UploadCloud className="h-8 w-8 text-indigo-600" />
              <p className="mt-2 text-sm font-medium text-slate-800">
                Drop shop photos here or click to browse
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports JPG, JPEG, PNG, WebP • Up to {MAX_FILE_SIZE_MB} MB per image • Max {MAX_IMAGES}{' '}
                images
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                multiple
                disabled={isRunning}
                onChange={handleFileInputChange}
                className="hidden"
              />
            </div>

            {/* Validation Banner */}
            {validationError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Image Previews */}
            {selectedImages.length > 0 && (
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    Selected views ({selectedImages.length})
                  </span>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={clearImages}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear all
                  </button>
                </div>

                <div className="grid max-h-72 grid-cols-3 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4">
                  {selectedImages.map((item, idx) => (
                    <div
                      key={item.id}
                      className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="aspect-square w-full object-cover"
                      />
                      <span className="absolute top-1.5 left-1.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeImage(item.id);
                        }}
                        aria-label={`Remove ${item.file.name}`}
                        className="absolute top-1.5 right-1.5 rounded-full bg-slate-900/75 p-1 text-white transition hover:bg-rose-600 disabled:opacity-40"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      <div className="truncate bg-white/95 px-1.5 py-1 text-[10px] text-slate-700">
                        {item.file.name}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Generate Action */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isRunning || !countValid}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate 3D Model
                  </>
                )}
              </button>

              {!isRunning && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ImagePlus className="h-4 w-4" />
                  Add Photos
                </button>
              )}
            </div>
            {!countValid && selectedImages.length > 0 && (
              <p className="mt-2 text-xs text-amber-700">
                Add {MIN_IMAGES - selectedImages.length} more image
                {MIN_IMAGES - selectedImages.length === 1 ? '' : 's'} to reach the minimum of{' '}
                {MIN_IMAGES}.
              </p>
            )}
          </div>

          {/* Generation Status & Progress Card */}
          {jobStatus && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
                  2. Generation Status
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    jobStatus.status === 'Completed'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : jobStatus.status === 'Failed'
                        ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                        : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                  }`}
                >
                  {jobStatus.status === 'Completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : jobStatus.status === 'Failed' ? (
                    <AlertCircle className="h-3.5 w-3.5" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {jobStatus.status}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="mt-3">
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>{jobStatus.message}</span>
                  <span>{jobStatus.progress}%</span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      jobStatus.status === 'Failed'
                        ? 'bg-rose-500'
                        : jobStatus.status === 'Completed'
                          ? 'bg-emerald-500'
                          : 'bg-indigo-600'
                    }`}
                    style={{ width: `${Math.max(4, jobStatus.progress)}%` }}
                  />
                </div>
              </div>

              {/* Pipeline Stage Stepper */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const done =
                    jobStatus.status === 'Completed' ||
                    (activeStageIdx > idx && jobStatus.status !== 'Failed');
                  const current = jobStatus.status === stage.key && jobStatus.status !== 'Completed';
                  return (
                    <div
                      key={stage.key}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                        done
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                          : current
                            ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {stage.label}
                    </div>
                  );
                })}
              </div>

              {jobStatus.status === 'Failed' && jobStatus.error && (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <p className="font-semibold">Error details:</p>
                  <p className="mt-1 whitespace-pre-wrap">{jobStatus.error}</p>
                </div>
              )}

              {downloadUrl && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="text-xs text-emerald-900">
                    <p className="font-semibold">GLB Ready &amp; Validated</p>
                    {validation && (
                      <p className="mt-0.5 text-emerald-800">
                        {formatBytes(validation.file_size_bytes)} • {validation.mesh_count} meshes •{' '}
                        {validation.material_count} materials • {validation.image_count} embedded textures
                      </p>
                    )}
                  </div>
                  <a
                    href={downloadUrl}
                    download={`immersive-india-shop-${jobId ?? 'model'}.glb`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download GLB
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Scene Analysis Summary (from scene.json) */}
          {sceneSummary && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
                3. AI Scene Analysis Summary
              </h2>
              {sceneSummary.shopNameOrType && (
                <p className="mt-2 text-sm font-semibold text-slate-900">
                  {sceneSummary.shopNameOrType}
                </p>
              )}
              {sceneSummary.shopSummary && (
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {sceneSummary.shopSummary}
                </p>
              )}

              {sceneSummary.approximateRoomDimensionsM && (
                <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  <p className="font-semibold text-slate-800">
                    Approximate Room Proportions (visual estimate, not exact measurement):
                  </p>
                  <p className="mt-1">
                    ~{sceneSummary.approximateRoomDimensionsM.width}m (W) × ~
                    {sceneSummary.approximateRoomDimensionsM.depth}m (D) × ~
                    {sceneSummary.approximateRoomDimensionsM.height}m (H)
                    {typeof sceneSummary.approximateRoomDimensionsM.confidence === 'number' &&
                      ` • Confidence: ${Math.round(sceneSummary.approximateRoomDimensionsM.confidence * 100)}%`}
                  </p>
                </div>
              )}

              {sceneSummary.categoryCounts && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {Object.entries(sceneSummary.categoryCounts).map(([cat, count]) => (
                    <span
                      key={cat}
                      className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800"
                    >
                      {cat.replace(/_/g, ' ')}: {count}
                    </span>
                  ))}
                </div>
              )}

              {sceneSummary.uncertainDetails && sceneSummary.uncertainDetails.length > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                  <p className="font-semibold text-slate-700">Uncertain / Occluded Details:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {sceneSummary.uncertainDetails.slice(0, 4).map((note, i) => (
                      <li key={i}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Interactive First-Person + Orbit Three.js Virtual Shop */}
        <section className="flex flex-col lg:col-span-7">
          <ShopViewer
            modelUrl={modelUrl}
            downloadUrl={downloadUrl}
            jobId={jobId}
            shopId={previewData?.shopId ?? jobStatus?.shopId ?? null}
            shopMetadata={previewData?.shopMetadata ?? null}
          />
        </section>
      </main>
    </div>
  );
}
