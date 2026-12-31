import { proxyAuthedJson } from "@/lib/api/proxy";
import type { ProductListResponse } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId } = await context.params;
  const { searchParams } = new URL(request.url);
  const query = new URLSearchParams();

  const search = searchParams.get("search");
  const category = searchParams.get("category");
  const page = searchParams.get("page");
  const pageSize = searchParams.get("pageSize");

  if (search) query.set("search", search);
  if (category) query.set("category", category);
  if (page) query.set("page", page);
  if (pageSize) query.set("pageSize", pageSize);

  const qs = query.toString();
  const path = `/api/v1/shops/${encodeURIComponent(shopId)}/products${qs ? `?${qs}` : ""}`;
  return proxyAuthedJson<ProductListResponse>(path);
}
