import type { JobStatusResponse, PreviewResponse, UploadResponse } from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export function resolveApiUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail;
    }
    if (typeof data?.title === 'string' && data.title.trim()) {
      return data.title;
    }
  } catch {
    // Fallback to HTTP status text below
  }
  return `Request failed with HTTP ${response.status} (${response.statusText || 'Error'})`;
}

export async function uploadShopImages(files: File[], shopId?: string): Promise<UploadResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file, file.name);
  }
  const cleanShopId = shopId?.trim();
  if (cleanShopId) {
    formData.append('shopId', cleanShopId);
  }

  const response = await fetch(resolveApiUrl('/api/generation/upload'), {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return response.json();
}

export async function startGeneration(jobId: string): Promise<JobStatusResponse> {
  const response = await fetch(resolveApiUrl(`/api/generation/${encodeURIComponent(jobId)}/start`), {
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return response.json();
}

export async function fetchGenerationStatus(jobId: string): Promise<JobStatusResponse> {
  const response = await fetch(resolveApiUrl(`/api/generation/${encodeURIComponent(jobId)}/status`));
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return response.json();
}

export async function fetchGenerationPreview(jobId: string): Promise<PreviewResponse> {
  const response = await fetch(resolveApiUrl(`/api/generation/${encodeURIComponent(jobId)}/preview`));
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return response.json();
}
