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

export type PublicRegisterRole = "Customer" | "Owner";
export type UserRole = PublicRegisterRole | "Admin";

export interface RegisterRequest {
  fullName: string;
  email: string;
  phoneNumber: string;
  password: string;
  role: PublicRegisterRole;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  fullName: string;
  role: UserRole;
}

export interface LoginResponse {
  accessToken: string;
  expiresAt: string;
  user: AuthUser;
}

export interface ProblemDetails {
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

export type ApiErrorCode =
  | "BACKEND_UNCONFIGURED"
  | "BACKEND_UNAVAILABLE"
  | "INVALID_SHOP_ID"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UNKNOWN_ERROR";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  status?: number;
  fieldErrors?: Record<string, string[]>;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };
