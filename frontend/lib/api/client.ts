import type { ApiResult, ProblemDetails } from "./types";

const REQUEST_TIMEOUT_MS = 8000;

export function getBackendBaseUrl(): string | null {
  const raw = process.env.BACKEND_API_BASE_URL?.trim();
  if (!raw) {
    return null;
  }
  return raw.replace(/\/+$/, "");
}

export async function fetchFromBackend<T>(
  path: string,
  init?: RequestInit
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
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      let problem: ProblemDetails | null = null;
      try {
        problem = (await response.json()) as ProblemDetails;
      } catch {
        problem = null;
      }

      if (response.status === 400) {
        return {
          ok: false,
          error: {
            code: "INVALID_SHOP_ID",
            message: problem?.detail ?? "The requested identifier is invalid.",
            status: 400,
          },
        };
      }

      if (response.status === 404) {
        return {
          ok: false,
          error: {
            code: "NOT_FOUND",
            message:
              problem?.detail ??
              "The requested shop could not be found or is not publicly visible.",
            status: 404,
          },
        };
      }

      if (response.status === 503) {
        return {
          ok: false,
          error: {
            code: "BACKEND_UNAVAILABLE",
            message:
              problem?.detail ??
              "The Immersive India service is temporarily unavailable.",
            status: 503,
          },
        };
      }

      return {
        ok: false,
        error: {
          code: "UNKNOWN_ERROR",
          message:
            problem?.detail ??
            problem?.title ??
            `Unexpected backend response (${response.status}).`,
          status: response.status,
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
