import { NextResponse } from "next/server";
import { getAccessToken, unauthorizedResponse } from "@/lib/api/proxy";
import { getBackendBaseUrl } from "@/lib/api/client";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: { code: "BACKEND_UNCONFIGURED", message: "Backend API URL is not configured." } },
      { status: 503 }
    );
  }

  const token = await getAccessToken();
  if (!token) return unauthorizedResponse();

  const { shopId } = await context.params;
  try {
    const formData = await request.formData();
    const res = await fetch(
      `${baseUrl}/api/v1/owner/shops/${encodeURIComponent(shopId)}/products-3d`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        signal: AbortSignal.timeout(120000),
      }
    );

    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        {
          error: {
            code: res.status === 409 ? "CONFLICT" : "VALIDATION_ERROR",
            message: payload?.detail ?? "Failed to save 3D product.",
            status: res.status,
          },
        },
        { status: res.status }
      );
    }

    return NextResponse.json(payload, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: { code: "BACKEND_UNAVAILABLE", message: "Unable to reach 3D product service." } },
      { status: 503 }
    );
  }
}
