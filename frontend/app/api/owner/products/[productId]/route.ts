import { proxyAuthedJson, readJsonBody } from "@/lib/api/proxy";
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
