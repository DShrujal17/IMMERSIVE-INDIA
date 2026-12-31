import { proxyAuthedJson } from "@/lib/api/proxy";
import type { ShopSceneResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId } = await context.params;
  return proxyAuthedJson<ShopSceneResponse>(
    `/api/v1/admin/shops/${encodeURIComponent(shopId)}/reconstruct`,
    { method: "POST", timeoutMs: 120000 }
  );
}
