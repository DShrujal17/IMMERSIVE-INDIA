import { proxyAuthedJson, readJsonBody } from "@/lib/api/proxy";
import type {
  CreateProductInput,
  Product,
  ProductListResponse,
} from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId } = await context.params;
  const { searchParams } = new URL(request.url);
  const query = new URLSearchParams();

  const page = searchParams.get("page");
  const pageSize = searchParams.get("pageSize");
  if (page) query.set("page", page);
  if (pageSize) query.set("pageSize", pageSize);

  const qs = query.toString();
  const path = `/api/v1/owner/shops/${encodeURIComponent(shopId)}/products${qs ? `?${qs}` : ""}`;
  return proxyAuthedJson<ProductListResponse>(path);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const parsed = await readJsonBody<CreateProductInput>(request);
  if (!parsed.ok) return parsed.response;

  const { shopId } = await context.params;
  return proxyAuthedJson<Product>(
    `/api/v1/owner/shops/${encodeURIComponent(shopId)}/products`,
    {
      method: "POST",
      body: parsed.data,
      successStatus: 201,
    }
  );
}
