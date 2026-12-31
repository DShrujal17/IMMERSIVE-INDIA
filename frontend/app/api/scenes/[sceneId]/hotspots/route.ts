import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "@/lib/api/auth";
import { getBackendBaseUrl } from "@/lib/api/client";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ sceneId: string }> }
) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: { code: "BACKEND_UNCONFIGURED", message: "Backend API URL is not configured." } },
      { status: 503 }
    );
  }

  const { sceneId } = await context.params;
  const { searchParams } = new URL(request.url);
  const version = searchParams.get("version");
  const qs = version ? `?version=${encodeURIComponent(version)}` : "";

  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  try {
    const res = await fetch(
      `${baseUrl}/api/v1/scenes/${encodeURIComponent(sceneId)}/hotspots${qs}`,
      {
        cache: "no-store",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: AbortSignal.timeout(12000),
      }
    );
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        { error: { message: payload?.detail ?? "Unable to load hotspots.", status: res.status } },
        { status: res.status }
      );
    }
    return NextResponse.json(payload, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: { message: "Unable to load hotspots." } },
      { status: 503 }
    );
  }
}
