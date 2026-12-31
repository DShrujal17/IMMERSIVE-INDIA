import { proxyAuthedJson } from "@/lib/api/proxy";
import type { ShopSceneResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const { requestId } = await context.params;
  return proxyAuthedJson<ShopSceneResponse>(
    `/api/v1/admin/shop-requests/${encodeURIComponent(requestId)}/scene`
  );
}
