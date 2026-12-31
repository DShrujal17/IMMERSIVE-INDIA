import { proxyAuthedJson } from "@/lib/api/proxy";
import type { ShopRequestItem } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const { requestId } = await context.params;
  return proxyAuthedJson<ShopRequestItem>(
    `/api/v1/owner/shop-requests/${encodeURIComponent(requestId)}`
  );
}
