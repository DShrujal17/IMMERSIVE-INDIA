import { proxyAuthedJson, readJsonBody } from "@/lib/api/proxy";
import type { AdminShopRequestDetail } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const parsed = await readJsonBody<{ reason: string }>(request);
  if (!parsed.ok) return parsed.response;

  const { requestId } = await context.params;
  return proxyAuthedJson<AdminShopRequestDetail>(
    `/api/v1/admin/shop-requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: "POST",
      body: parsed.data,
    }
  );
}
