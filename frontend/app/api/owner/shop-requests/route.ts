import { proxyAuthedJson, readJsonBody } from "@/lib/api/proxy";
import type {
  ShopRequestInput,
  ShopRequestItem,
  ShopRequestListResponse,
} from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return proxyAuthedJson<ShopRequestListResponse>("/api/v1/owner/shop-requests");
}

export async function POST(request: Request) {
  const parsed = await readJsonBody<ShopRequestInput>(request);
  if (!parsed.ok) return parsed.response;

  return proxyAuthedJson<ShopRequestItem>("/api/v1/owner/shop-requests", {
    method: "POST",
    body: parsed.data,
    successStatus: 201,
  });
}
