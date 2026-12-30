import { proxyAuthedJson, readJsonBody } from "@/lib/api/proxy";
import type { ShopRequestInput, ShopRequestItem } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function PUT(
  request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const parsed = await readJsonBody<ShopRequestInput>(request);
  if (!parsed.ok) return parsed.response;

  const { requestId } = await context.params;
  return proxyAuthedJson<ShopRequestItem>(
    `/api/v1/owner/shop-requests/${encodeURIComponent(requestId)}/resubmit`,
    {
      method: "PUT",
      body: parsed.data,
    }
  );
}
