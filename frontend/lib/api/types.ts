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

export interface OwnerShop {
  id: string;
  ownerId: string;
  shopRequestId: string;
  name: string;
  description: string;
  address: ShopAddress;
  contactNumber: string;
  photoAssetIds: string[];
  isActive: boolean;
  isProfileVisible: boolean;
  isPublished: boolean;
  startSceneId: string | null;
  publishedBy: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerShopListResponse {
  items: OwnerShop[];
}

export interface Product {
  id: string;
  shopId: string;
  name: string;
  brand: string;
  category: string;
  packageSize: string;
  description: string;
  price: string;
  currency: string;
  isAvailable: boolean;
  availableQuantity?: number;
  discountPercent?: number;
  offerLabel?: string | null;
  frontImageUrl?: string | null;
  backImageUrl?: string | null;
  sideImageUrl?: string | null;
  modelUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductListResponse {
  items: Product[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface CreateProductInput {
  name: string;
  brand: string;
  category: string;
  packageSize: string;
  description: string;
  price: string;
  isAvailable: boolean;
}

export interface UpdateProductInput {
  name?: string;
  brand?: string;
  category?: string;
  packageSize?: string;
  description?: string;
  price?: string;
  isAvailable?: boolean;
}

export interface UploadedShopPhotoAsset {
  assetId: string;
  kind: string;
  status: string;
}

export interface ShopPhotoUploadResponse {
  assets: UploadedShopPhotoAsset[];
}

export type ShopRequestStatus = "Pending" | "Accepted" | "Approved" | "Rejected";

export interface ShopRequestInput {
  shopName: string;
  description: string;
  address: ShopAddress;
  contactNumber: string;
  photoAssetIds: string[];
}

export interface ShopRequestItem {
  id: string;
  shopName: string;
  description: string;
  address: ShopAddress;
  contactNumber: string;
  photoAssetIds: string[];
  status: ShopRequestStatus;
  rejectionReason: string | null;
  approvedShopId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopRequestListResponse {
  items: ShopRequestItem[];
}

export interface AdminShopRequestQueueItem {
  id: string;
  ownerId: string;
  shopName: string;
  status: ShopRequestStatus;
  photoCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminShopRequestListResponse {
  items: AdminShopRequestQueueItem[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface AdminShopRequestPhoto {
  assetId: string;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  contentUrl: string;
}

export interface AdminShopRequestDetail {
  id: string;
  ownerId: string;
  shopName: string;
  description: string;
  address: ShopAddress;
  contactNumber: string;
  photos: AdminShopRequestPhoto[];
  status: ShopRequestStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  approvedShopId: string | null;
  createdAt: string;
  updatedAt: string;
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
  | "PAYLOAD_TOO_LARGE"
  | "UNKNOWN_ERROR";

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  status?: number;
  fieldErrors?: Record<string, string[]>;
}

export interface ShopSceneResponse {
  shopId: string;
  sceneId: string;
  name: string;
  activeVersion: number;
  isPublished: boolean;
  modelAssetId: string;
  modelUrl: string;
  engine: string;
  metadata: Record<string, unknown>;
  updatedAt: string;
}

export interface HotspotItemResponse {
  id: string;
  shopId: string;
  sceneId: string;
  sceneVersion: number;
  slotId: string;
  shelfId: string;
  slotKind?: string;
  meshPrefix?: string | null;
  replacesDefaultMesh?: boolean;
  productId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  pickupPosition: [number, number, number];
  product: Product | null;
}

export interface SceneHotspotsResponse {
  sceneId: string;
  version: number;
  items: HotspotItemResponse[];
}

export interface PublishShopResponse {
  shopId: string;
  isPublished: boolean;
  startSceneId: string | null;
  publishedAt: string | null;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };
