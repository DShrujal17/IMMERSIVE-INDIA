import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "@/lib/api/auth";
import { getBackendBaseUrl } from "@/lib/api/client";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: { code: "BACKEND_UNCONFIGURED", message: "Backend API URL is not configured." } },
      { status: 503 }
    );
  }

  const { shopId } = await context.params;
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  try {
    const res = await fetch(
      `${baseUrl}/api/v1/shops/${encodeURIComponent(shopId)}/scenes`,
      {
        cache: "no-store",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: AbortSignal.timeout(12000),
      }
    );
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          error: {
            code: res.status === 404 ? "NOT_FOUND" : "UNKNOWN_ERROR",
            message: payload?.detail ?? "3D scene not available.",
            status: res.status,
          },
        },
        { status: res.status }
      );
    }
    return NextResponse.json(payload, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: { code: "BACKEND_UNAVAILABLE", message: "Unable to load 3D scene." } },
      { status: 503 }
    );
  }
}
