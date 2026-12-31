import { proxyAuthedJson } from "@/lib/api/proxy";
import type { Product } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ shopId: string; productId: string }> }
) {
  const { shopId, productId } = await context.params;
  const path = `/api/v1/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`;
  return proxyAuthedJson<Product>(path);
}
