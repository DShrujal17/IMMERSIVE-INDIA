import { proxyAuthedJson } from "@/lib/api/proxy";
import type { OwnerShop } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId } = await context.params;
  return proxyAuthedJson<OwnerShop>(
    `/api/v1/owner/shops/${encodeURIComponent(shopId)}`
  );
}
