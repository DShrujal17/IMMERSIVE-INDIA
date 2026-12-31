import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "./auth";
import { fetchFromBackend } from "./client";

export async function getAccessToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(AUTH_COOKIE_NAME)?.value ?? null;
}

export function unauthorizedResponse() {
  return NextResponse.json(
    {
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required. Please sign in.",
        status: 401,
      },
    },
    { status: 401 }
  );
}

export async function proxyAuthedJson<T>(
  backendPath: string,
  options?: {
    method?: string;
    body?: unknown;
    successStatus?: number;
    timeoutMs?: number;
  }
) {
  const token = await getAccessToken();
  if (!token) {
    return unauthorizedResponse();
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  let serializedBody: string | undefined;
  if (options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
    serializedBody = JSON.stringify(options.body);
  }

  const result = await fetchFromBackend<T>(backendPath, {
    method: options?.method ?? "GET",
    headers,
    body: serializedBody,
    timeoutMs: options?.timeoutMs,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.error.status ?? 503 }
    );
  }

  return NextResponse.json(result.data, {
    status: options?.successStatus ?? 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function readJsonBody<T>(
  request: Request
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const data = (await request.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid JSON request body.",
            status: 400,
          },
        },
        { status: 400 }
      ),
    };
  }
}
