export type GenerationStatus =
  | 'Uploaded'
  | 'Analyzing'
  | 'BuildingScene'
  | 'Exporting'
  | 'Validating'
  | 'Completed'
  | 'Failed';

export interface SelectedImage {
  id: string;
  file: File;
  previewUrl: string;
}

export interface UploadedImageInfo {
  fileName: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  relativePath: string;
}

export interface UploadResponse {
  jobId: string;
  shopId?: string;
  status: GenerationStatus;
  progress: number;
  message: string;
  imageCount: number;
  minImagesRequired: number;
  images: UploadedImageInfo[];
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  ceilingY: number;
}

export interface EntranceSpawn {
  x: number;
  y: number;
  z: number;
  yawDeg: number;
}

export interface ShopCollider {
  id: string;
  label: string;
  category: string;
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
  rotationYRad: number;
  minY: number;
  maxY: number;
}

export interface ShopkeeperTopic {
  id: string;
  question: string;
  answer: string;
}

export interface ShopkeeperMetadata {
  name: string;
  role: string;
  position: {
    x: number;
    y: number;
    z: number;
  };
  facingYawDeg: number;
  interactionRadiusM: number;
  greeting: string;
  qaTopics: ShopkeeperTopic[];
}

export interface ProductHotspot {
  id: string;
  fixtureId: string;
  fixtureName: string;
  meshPrefix: string;
  shape: string;
  name: string;
  category: string;
  description: string;
  price: number | null;
  priceNote: string;
  thumbnailDataUrl?: string | null;
}

export interface ShopMetadata {
  shopId: string;
  jobId: string;
  shopName: string;
  shopSummary: string;
  roomBounds: RoomBounds;
  entranceSpawn: EntranceSpawn;
  colliders: ShopCollider[];
  shopkeeper: ShopkeeperMetadata;
  products: ProductHotspot[];
}

export interface SceneSummary {
  shopNameOrType?: string;
  shopSummary?: string;
  approximateRoomDimensionsM?: {
    width?: number;
    depth?: number;
    height?: number;
    isApproximate?: boolean;
    confidence?: number;
    estimationBasis?: string;
  };
  objectCount?: number;
  categoryCounts?: Record<string, number>;
  repeatedObservationsCount?: number;
  inconsistencies?: Array<{
    description: string;
    affected_images: string[];
    resolution: string;
  }>;
  uncertainDetails?: string[];
}

export interface ValidationReport {
  valid: boolean;
  file_size_bytes: number;
  mesh_count: number;
  material_count: number;
  texture_count: number;
  image_count: number;
  shopkeeper_count?: number;
  animation_count?: number;
  bounding_box_gltf_yup?: {
    width_m: number;
    height_m: number;
    depth_m: number;
  };
  blender_reimport_verified: boolean;
}

export interface JobStatusResponse {
  jobId: string;
  shopId?: string;
  status: GenerationStatus;
  progress: number;
  message: string;
  error?: string | null;
  imageCount: number;
  modelReady: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
  sceneSummary?: SceneSummary | null;
  validation?: ValidationReport | null;
}

export interface PreviewResponse {
  jobId: string;
  shopId?: string;
  status: GenerationStatus;
  modelReady: boolean;
  modelUrl?: string | null;
  downloadUrl?: string | null;
  fileSizeBytes?: number | null;
  imageCount: number;
  images: UploadedImageInfo[];
  sceneSummary?: SceneSummary | null;
  validation?: ValidationReport | null;
  shopMetadata?: ShopMetadata | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}
