import type { ApiErrorCode, ApiResult, ProblemDetails } from "./types";

const REQUEST_TIMEOUT_MS = 12000;

export function getBackendBaseUrl(): string | null {
  const raw = process.env.BACKEND_API_BASE_URL?.trim();
  if (!raw) {
    return null;
  }
  return raw.replace(/\/+$/, "");
}

function mapStatusToErrorCode(
  status: number,
  problem: ProblemDetails | null,
  path: string
): ApiErrorCode {
  if (status === 400) {
    if (
      path.startsWith("/api/v1/shops") &&
      !path.includes("/products") &&
      !problem?.errors &&
      (problem?.detail?.toLowerCase().includes("shopid") ?? true)
    ) {
      return "INVALID_SHOP_ID";
    }
    return "VALIDATION_ERROR";
  }
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 503) return "BACKEND_UNAVAILABLE";
  return "UNKNOWN_ERROR";
}

function getDefaultErrorMessage(status: number, path: string): string {
  if (status === 400) {
    return path.startsWith("/api/v1/shops") && !path.includes("/products")
      ? "The requested identifier is invalid."
      : "Please review the submitted details and try again.";
  }
  if (status === 401) return "Invalid credentials or expired session.";
  if (status === 403) return "You do not have permission to perform this action.";
  if (status === 404) {
    return path.startsWith("/api/v1/shops") && !path.includes("/products")
      ? "The requested shop could not be found or is not publicly visible."
      : "The requested resource could not be found.";
  }
  if (status === 409) return "A conflicting record or state already exists.";
  if (status === 413) return "Uploaded files exceed the maximum allowed size (5 MiB per photo).";
  if (status === 503) return "The Immersive India service is temporarily unavailable.";
  return `Unexpected backend response (${status}).`;
}

export async function fetchFromBackend<T>(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<ApiResult<T>> {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      error: {
        code: "BACKEND_UNCONFIGURED",
        message:
          "Backend API URL is not configured. Set BACKEND_API_BASE_URL in your environment.",
        status: 503,
      },
    };
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  try {
    const timeoutMs = init?.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      let problem: ProblemDetails | null = null;
      try {
        problem = (await response.json()) as ProblemDetails;
      } catch {
        problem = null;
      }

      const code = mapStatusToErrorCode(response.status, problem, normalizedPath);
      const firstFieldError = problem?.errors
        ? Object.values(problem.errors).flat().find(Boolean)
        : undefined;

      return {
        ok: false,
        error: {
          code,
          message:
            problem?.detail ??
            firstFieldError ??
            problem?.title ??
            getDefaultErrorMessage(response.status, normalizedPath),
          status: response.status,
          fieldErrors: problem?.errors,
        },
      };
    }

    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: {
        code: "BACKEND_UNAVAILABLE",
        message:
          "Unable to reach the Immersive India backend service. Please verify the API server is running.",
        status: 503,
      },
    };
  }
}
