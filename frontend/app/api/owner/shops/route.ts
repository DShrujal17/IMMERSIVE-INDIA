import { proxyAuthedJson } from "@/lib/api/proxy";
import type { OwnerShopListResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return proxyAuthedJson<OwnerShopListResponse>("/api/v1/owner/shops");
}
