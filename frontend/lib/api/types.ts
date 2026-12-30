export interface ShopAddress {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface PublicShop {
  id: string;
  name: string;
  description: string;
  address: ShopAddress;
  photoAssetIds: string[];
  isPublished: boolean;
  createdAt: string;
}

export interface ShopListResponse {
  items: PublicShop[];
}

export interface ProblemDetails {
  title?: string;
  status?: number;
  detail?: string;
  traceId?: string;
}

export type ApiErrorCode =
  | "BACKEND_UNCONFIGURED"
  | "BACKEND_UNAVAILABLE"
  | "INVALID_SHOP_ID"
  | "NOT_FOUND"
  | "UNKNOWN_ERROR";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  status?: number;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };
