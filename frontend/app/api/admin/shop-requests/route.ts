import { proxyAuthedJson } from "@/lib/api/proxy";
import type { AdminShopRequestListResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = new URLSearchParams();

  const status = searchParams.get("status");
  const page = searchParams.get("page");
  const pageSize = searchParams.get("pageSize");

  if (status) query.set("status", status);
  if (page) query.set("page", page);
  if (pageSize) query.set("pageSize", pageSize);

  const qs = query.toString();
  const path = `/api/v1/admin/shop-requests${qs ? `?${qs}` : ""}`;
  return proxyAuthedJson<AdminShopRequestListResponse>(path);
}
