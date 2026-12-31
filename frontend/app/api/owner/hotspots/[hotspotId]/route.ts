import { NextResponse } from "next/server";
import { getAccessToken, unauthorizedResponse } from "@/lib/api/proxy";
import { getBackendBaseUrl } from "@/lib/api/client";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ hotspotId: string }> }
) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json({ error: { message: "Backend API URL is not configured." } }, { status: 503 });
  }
  const token = await getAccessToken();
  if (!token) return unauthorizedResponse();

  const { hotspotId } = await context.params;
  try {
    const res = await fetch(`${baseUrl}/api/v1/owner/hotspots/${encodeURIComponent(hotspotId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 204) {
      return new NextResponse(null, { status: 204 });
    }
    const payload = await res.json().catch(() => null);
    return NextResponse.json(
      { error: { message: payload?.detail ?? "Failed to remove placement.", status: res.status } },
      { status: res.status }
    );
  } catch {
    return NextResponse.json({ error: { message: "Unable to remove placement." } }, { status: 503 });
  }
}
