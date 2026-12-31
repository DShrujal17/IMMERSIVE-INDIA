import { NextResponse } from "next/server";
import { getAccessToken, proxyAuthedJson, readJsonBody, unauthorizedResponse } from "@/lib/api/proxy";
import { getBackendBaseUrl } from "@/lib/api/client";
import type { Product, UpdateProductInput } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  const { productId } = await context.params;
  return proxyAuthedJson<Product>(
    `/api/v1/owner/products/${encodeURIComponent(productId)}`
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  const parsed = await readJsonBody<UpdateProductInput>(request);
  if (!parsed.ok) return parsed.response;

  const { productId } = await context.params;
  return proxyAuthedJson<Product>(
    `/api/v1/owner/products/${encodeURIComponent(productId)}`,
    {
      method: "PATCH",
      body: parsed.data,
    }
  );
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json({ error: { message: "Backend API URL is not configured." } }, { status: 503 });
  }
  const token = await getAccessToken();
  if (!token) return unauthorizedResponse();

  const { productId } = await context.params;
  try {
    const res = await fetch(`${baseUrl}/api/v1/owner/products/${encodeURIComponent(productId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 204) {
      return new NextResponse(null, { status: 204 });
    }
    const payload = await res.json().catch(() => null);
    return NextResponse.json(
      { error: { message: payload?.detail ?? "Failed to delete product.", status: res.status } },
      { status: res.status }
    );
  } catch {
    return NextResponse.json({ error: { message: "Unable to delete product." } }, { status: 503 });
  }
}
