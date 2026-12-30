import { fetchFromBackend } from "./client";
import type { ApiResult, PublicShop, ShopListResponse } from "./types";

export async function getPublicShops(): Promise<ApiResult<ShopListResponse>> {
  return fetchFromBackend<ShopListResponse>("/api/v1/shops");
}

export async function getPublicShopById(
  shopId: string
): Promise<ApiResult<PublicShop>> {
  return fetchFromBackend<PublicShop>(
    `/api/v1/shops/${encodeURIComponent(shopId)}`
  );
}

export function getShopPhotoProxyUrl(assetId: string): string {
  return `/api/assets/${encodeURIComponent(assetId)}`;
}
