import { NextResponse } from "next/server";
import { getAccessToken, unauthorizedResponse } from "@/lib/api/proxy";
import { getBackendBaseUrl } from "@/lib/api/client";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: { code: "BACKEND_UNCONFIGURED", message: "Backend API URL is not configured." } },
      { status: 503 }
    );
  }

  const token = await getAccessToken();
  if (!token) {
    return unauthorizedResponse();
  }

  const { requestId } = await context.params;
  try {
    const formData = await request.formData();
    const res = await fetch(
      `${baseUrl}/api/v1/admin/shop-requests/${encodeURIComponent(requestId)}/assets`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        signal: AbortSignal.timeout(60000),
      }
    );
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          error: {
            code: res.status === 400 ? "VALIDATION_ERROR" : "UNKNOWN_ERROR",
            message: payload?.detail ?? "Failed to upload GLB model.",
            status: res.status,
          },
        },
        { status: res.status }
      );
    }
    return NextResponse.json(payload, { status: res.status });
  } catch {
    return NextResponse.json(
      { error: { code: "BACKEND_UNAVAILABLE", message: "Unable to upload GLB model." } },
      { status: 503 }
    );
  }
}
