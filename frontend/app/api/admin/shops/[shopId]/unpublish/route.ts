import { proxyAuthedJson } from "@/lib/api/proxy";
import type { PublishShopResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId } = await context.params;
  return proxyAuthedJson<PublishShopResponse>(
    `/api/v1/admin/shops/${encodeURIComponent(shopId)}/unpublish`,
    { method: "POST" }
  );
}
