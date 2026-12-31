# Planned API contracts

<<<<<<< Updated upstream
These are V3 contracts and approved access decisions. **`GET /health/live`, `GET /health/ready`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /owner/shop-photos`, `GET /assets/{assetId}/content`, `POST /owner/shop-requests`, `GET /owner/shop-requests`, `GET /owner/shop-requests/{requestId}`, `PUT /owner/shop-requests/{requestId}/resubmit`, `GET /admin/shop-requests`, `GET /admin/shop-requests/{requestId}`, `POST /admin/shop-requests/{requestId}/approve`, `POST /admin/shop-requests/{requestId}/reject`, `GET /shops`, `GET /shops/{shopId}`, `GET /owner/shops`, `GET /owner/shops/{shopId}`, `GET /shops/{shopId}/products`, `GET /shops/{shopId}/products/{productId}`, `POST /owner/shops/{shopId}/products`, `GET /owner/shops/{shopId}/products`, `GET /owner/products/{productId}`, and `PATCH /owner/products/{productId}` are implemented**; the other routes remain planned. Versioned routes use `/api/v1`. Protected routes use JWT Bearer. Planned errors use ASP.NET Core Problem Details with safe detail and trace ID; use 400 for validation, 401 for missing/invalid authentication, 403 for forbidden access, 404 for missing/hidden resources, 409 for duplicate or invalid state, and 503 for unavailable dependencies.
=======
These are V3 contracts and approved access decisions. **`GET /health/live`, `GET /health/ready`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /owner/shop-photos`, `GET /assets/{assetId}/content`, `POST /owner/shop-requests`, `GET /owner/shop-requests`, `GET /owner/shop-requests/{requestId}`, `PUT /owner/shop-requests/{requestId}/resubmit`, `GET /admin/shop-requests`, `GET /admin/shop-requests/{requestId}`, `POST /admin/shop-requests/{requestId}/approve`, `POST /admin/shop-requests/{requestId}/reject`, `POST /admin/shops/{shopId}/reconstruct`, `POST /admin/shops/{shopId}/assets`, `POST /admin/shops/{shopId}/publish`, `POST /admin/shops/{shopId}/unpublish`, `GET /shops`, `GET /shops/{shopId}`, `GET /shops/{shopId}/scenes`, `GET /owner/shops`, `GET /owner/shops/{shopId}`, `GET /shops/{shopId}/products`, and `GET /shops/{shopId}/products/{productId}` are implemented**; the other routes remain planned. Versioned routes use `/api/v1`. Protected routes use JWT Bearer. Planned errors use ASP.NET Core Problem Details with safe detail and trace ID; use 400 for validation, 401 for missing/invalid authentication, 403 for forbidden access, 404 for missing/hidden resources, 409 for duplicate or invalid state, and 503 for unavailable dependencies.
>>>>>>> Stashed changes

## Shared conventions

- JSON uses camelCase fields and ObjectIds as strings. MongoDB stores ObjectIds, UTC dates, and Decimal128 prices; JSON prices use decimal strings such as `"120.00"` in INR.
- Request DTOs allowlist editable fields. Owner/user IDs, role claims, review metadata, pilot slot, storage keys, and publication audit fields come from the server or authenticated identity, never from owner-supplied input.
- `201` means created, `200` means retrieved or updated, and `204` means success without a body. Validation uses `400`; missing/invalid authentication uses `401`; forbidden access uses `403`; hidden or missing resources use `404`; duplicate, invalid state, or stale scene version uses `409`; unavailable dependencies use `503`.
- Error bodies use Problem Details with `title`, `status`, safe `detail`, and `traceId`; include field errors when applicable. Do not return stack traces, private contact details, credentials, or database connection details.
- Lists contain `items` and bounded pagination where needed. Both public and owner shop lists use `{ "items": [...] }`. The approved catalogue list uses `{ "items": [...], "page": 1, "pageSize": 10, "totalCount": 0, "totalPages": 0 }`; `pageSize` is capped at 100.
- All **implemented** API endpoints must appear in Swagger/OpenAPI. Planned routes in this document must not be advertised as implemented operations.

## Authentication and onboarding — Kavan

| Method | Route | Access and intent |
| --- | --- | --- |
| POST | `/auth/register` | Public; Customer or Owner only |
| POST | `/auth/login` | Public; returns access token and safe user profile |
| GET | `/auth/me` | Authenticated profile |
| POST | `/owner/shop-photos` | Owner; validated multipart upload |
| GET | `/assets/{assetId}/content` | Public only for approved profile photos; otherwise resource-authorized |
| POST, GET | `/owner/shop-requests` | Owner; create Pending request and list own requests |
| GET | `/owner/shop-requests/{requestId}` | Owning Owner |
| PUT | `/owner/shop-requests/{requestId}/resubmit` | Owning Owner; Rejected only |
| GET | `/admin/shop-requests` | Admin; filtered, paged review list |
| GET | `/admin/shop-requests/{requestId}` | Admin; request and photo review |
| POST | `/admin/shop-requests/{requestId}/accept` | Admin; accepts Pending request (`Accepted`) to build 3D shop before assignment |
| POST | `/admin/shop-requests/{requestId}/assign` | Admin; requires generated/uploaded 3D draft scene, creates Shop, and assigns to Owner (`Approved`) |
| POST | `/admin/shop-requests/{requestId}/approve` | Admin; direct transactional approval of a Pending request |
| POST | `/admin/shop-requests/{requestId}/reject` | Admin; mandatory reason |
| POST | `/admin/shop-requests/{requestId}/reconstruct` | Admin; generates draft `shop-v{N}.glb` for an `Accepted` request |
| POST | `/admin/shop-requests/{requestId}/assets` | Admin; direct `.glb` upload backup for an `Accepted` request |
| GET | `/admin/shop-requests/{requestId}/scene` | Admin; retrieves draft or assigned 3D scene for preview |

Public registration must not accept Admin. Admin bootstrap is a separately authorized one-time command, not a public endpoint or startup side effect. Multiple approved shops are allowed across the platform, while each Owner is restricted to one approved shop; approving a second shop for the same Owner returns 409. Repeated approval of an already approved request must not create another shop.

### Initial request and response shapes

| Operation | Confirmed fields and rules |
| --- | --- |
| Register | `fullName`, normalized unique `email`, `phoneNumber`, password of at least 8 characters, and role `Customer` or `Owner`; Admin is rejected. Returns 201 with a safe user object (`id`, `fullName`, `role`) and no token. Password hash and phone number are not response fields. Requires the unique `users.email` index to be provisioned. |
| Login | Credentials are verified server-side. Response includes `accessToken`, UTC `expiresAt`, and a safe `user` object with `id`, `role`, and `fullName`. Issued JWTs use `sub` for the user ID and `role` for authorization. |
| `GET /auth/me` | Authenticated safe user profile; never return `passwordHash`. |
| Shop photo upload | Owner-only `multipart/form-data` field `files`, 1–5 photos per upload request; Owners may submit multiple batches. JPEG or PNG signatures, at most 5 MiB per file. Returns 201 with an `assets` list containing `assetId`, kind `ShopPhoto`, and status `Ready`. The server determines content type from file bytes, stores an opaque key outside the repository, and attempts cleanup after failure or request cancellation. Storage keys and paths are never returned. |
| Shop request create/resubmit | `shopName`, `description`, `address`, `contactNumber`, and `photoAssetIds`. Address has `street`, `city`, `state`, `postalCode`, and `country`. Photos must be ready `ShopPhoto` assets owned by the authenticated Owner. Owners may reference photos from multiple upload batches. Create returns 201 and Pending. Own-list returns `{ "items": [...] }`; detail is scoped to the Owner. Only a Rejected request may be resubmitted, retaining its ID and clearing review fields. |
| Request review | Admin queue/detail, approval, and rejection are implemented. The queue filters by optional `status` (`Pending`, `Approved`, `Rejected`) and uses `page` (default 1) and `pageSize` (default 20, maximum 100). Detail returns owner, review metadata, and photo content URLs without storage keys. Approval creates the shop and transitions the request in a MongoDB transaction; repeated decisions do not create a second shop. Rejection requires a nonblank `reason`. Live transaction, concurrency, and required-index verification remain pending. |

The request Owner ID always comes from the token. Owners can see only their own requests. Admin review is restricted to Admin. An approved Owner account without an approved shop cannot manage products. Approval requires the unique `shops.shopRequestId` index and enforces a unique `shops.ownerId` constraint (one approved shop per Owner, returning `409` if that Owner already has a shop). Legacy `pilotSlot` fields have no effect on visibility or approval. File storage is configurable between `Cloudinary` (cloud object storage), local `Volume`, and S3-compatible object storage using structured `{ownerId}/{shopId}/...` keys.

`GET /assets/{assetId}/content` currently serves only Ready `ShopPhoto` assets. Admin can read any; an Owner can read their own; anonymous or other authenticated users can read a photo only when an active, visible approved shop references it. This public photo access does not require 3D publication. Missing or private content returns 404; scene asset access remains pending.

## Shop and catalogue boundary — API-05 and API-07 reads integrated from teammate source

| Method | Route | Access and intent |
| --- | --- | --- |
| GET | `/shops`, `/shops/{shopId}` | Public; active, approved, visible profile only |
| GET | `/owner/shops`, `/owner/shops/{shopId}` | Owning approved Owner |
| PATCH | `/admin/shops/{shopId}/profile`, `/admin/shops/{shopId}/status` | Admin; planned approved-profile and active/visibility updates, separate from scene publication |
| POST, GET | `/owner/shops/{shopId}/products` | Owning approved Owner |
| GET, PATCH | `/owner/products/{productId}` | Owning approved Owner |
| GET | `/shops/{shopId}/products`, `/shops/{shopId}/products/{productId}` | Authenticated; active, approved, visible shop; independent of 3D publication |

The public profile returns name, description, address, and approved photo references. The business contact number remains stored but absent from public responses. No personal contact fields, password hashes, internal storage keys, or credentials appear in public DTOs. Catalogue-only products remain valid; no stock quantity or product photos in V3.

### Shop and product shapes

| Shape | Fields and visibility |
| --- | --- |
| Public shop profile | `id`, `name`, `description`, address, and approved `photoAssetIds`. The teammate DTO also has `isPublished` and `createdAt`. Public visibility requires active + approved + `isProfileVisible`; 3D publication is a separate gate. Business contact remains absent. |
| Owner shop detail | Owned approved shop information and status, including business contact and publication fields; server checks resource ownership. Owners may read their own inactive shop, but cannot modify its products or hotspots. |
| Product create | Required `name`, `brand`, normalized `category`, `packageSize`, text `description`, nonnegative decimal-string `price`, and `isAvailable`. Product `shopId` comes from the owned route. V3's stored default is true, but the later approved product requirement makes availability explicit in the create request; the create DTO requires an explicit value. |
| Product update | Only supplied allowed product fields change. No stock quantity, product photo, hard delete, or embedded hotspot position. |
| Product response | `id`, `shopId`, required text fields, decimal-string `price`, `currency: "INR"`, `isAvailable`, `createdAt`, and `updatedAt`. Unavailable products remain visible. |
| Catalogue | Any authenticated role may list/search/filter and read details for an active, approved, publicly visible shop, even before 3D publication. The query uses case-insensitive literal name `search`, normalized `category`, `page` (default 1), and `pageSize` (default 10, maximum 100). |

Product ownership derives from its parent shop. Multiple future hotspots may reference one product; products can exist without any hotspot. The teammate's shop/product DTO and pagination classes are reusable source, subject to the access and envelope agreements above.

## Phase 1 3D Scene & Publication Endpoints — implemented

| Method | Route (relative to `/api/v1`) | Access and intent |
| --- | --- | --- |
| POST | `/admin/shops/{shopId}/reconstruct` | Admin; calls `reconstruction-service` with owner photos to generate `shop-v{N}.glb` + scene metadata |
| POST | `/admin/shops/{shopId}/assets` | Admin; direct multipart `.glb` upload backup (up to 50 MiB, `glTF` header validated) |
| POST | `/admin/shops/{shopId}/publish` | Admin; validates an active scene version exists (`409` if missing) and publishes 3D shop |
| POST | `/admin/shops/{shopId}/unpublish` | Admin; unpublishes customer 3D shop access |
| GET | `/shops/{shopId}/scenes` | Admin, owning Owner, or public/Customer when shop is active and `isPublished` |

`GET /assets/{assetId}/content` serves `Ready` `ShopPhoto` and `SceneModel` (`.glb`) assets. `SceneModel` access is granted to Admin, the owning Owner, or anyone when the shop is active and `isPublished`.

## Phase 2 3D Product & Shelf Hotspot Endpoints — implemented

| Method | Route (relative to `/api/v1`) | Access and intent |
| --- | --- | --- |
| POST | `/owner/shops/{shopId}/products-3d` | Owning Owner; multipart product fields + `frontImage` (plus optional `backImage`, `sideImage`) + `sceneId`/`sceneVersion`/`slotId`/coordinates; generates `product.glb` and saves Product + Hotspot (`409` if slot occupied or version stale) |
| DELETE | `/owner/products/{productId}` | Owning Owner; deletes product and frees its 3D shelf slot |
| DELETE | `/owner/hotspots/{hotspotId}` | Owning Owner; clears a 3D shelf placement |
| GET | `/scenes/{sceneId}/hotspots?version=` | Admin, owning Owner, or public/Customer for published shop; returns live hotspots with product details and `modelUrl` |

`Product` responses now also include `availableQuantity`, `discountPercent`, `offerLabel`, `frontImageUrl`, `backImageUrl`, `sideImageUrl`, and `modelUrl`.

## Provisional 3D and hotspot contracts — not implemented

The routes below are coordination contracts from V3. They depend on the agreed viewer and reconstruction handoff; do not infer a particular model format, coordinate system, or navigation engine from the examples.

| Method | Route (relative to `/api/v1`) | Access and intent |
| --- | --- | --- |
| POST | `/admin/shops/{shopId}/assets` | Admin registers/uploads reconstructed assets |
| POST | `/admin/shops/{shopId}/scenes` | Admin creates a logical scene |
| POST | `/admin/scenes/{sceneId}/versions` | Admin appends version metadata |
| POST | `/admin/scenes/{sceneId}/versions/{version}/activate` | Admin validates and selects a version |
| GET | `/shops/{shopId}/scenes` | Customer if published; own Owner/Admin preview |
| GET | `/scenes/{sceneId}/manifest` | Authorized selected version or Admin preview |
| GET | `/owner/shops/{shopId}/scenes` | Owning Owner preview |
| POST | `/admin/shops/{shopId}/publish` | Admin validates and publishes complete experience |
| POST | `/admin/shops/{shopId}/unpublish` | Admin removes customer 3D access |
| POST | `/owner/scenes/{sceneId}/product-placements` | Owning Owner links an existing product or creates a product with a marker |
| PATCH | `/owner/hotspots/{hotspotId}` | Owning Owner updates a Product marker only |
| GET | `/scenes/{sceneId}/hotspots?version=` | Authorized current version; stale version returns `409` |
| POST | `/admin/scenes/{sceneId}/navigation-hotspots` | Admin creates navigation interaction |
| PATCH | `/admin/hotspots/{hotspotId}` | Admin manages structural hotspot |

Provisional scene-list response: `startSceneId` plus `items` containing `sceneId`, `name`, and selected `version`. A provisional manifest contains `sceneId`, `shopId`, `version`, asset references with authorized `/api/v1/assets/{assetId}/content` URLs, `metadata` describing the agreed format/units, and a `spawnPoint`. Actual metadata fields and coordinate representation await viewer agreement. A hotspot response has `sceneId`, `version`, and `items`; a Product item references `productId`, while Navigation uses `targetSceneId`. Product details are retrieved separately so price and availability stay current.

Each hotspot belongs to an exact `sceneId` and `sceneVersion`. New model versions may require placement review before activation. Customer scene/model files remain protected until publication; an approved public profile alone does not authorize 3D access. Publication validation includes an approved active shop, entry scene, selected versions/assets, navigation, same-shop mappings, and at least three working product interactions for the pilot. Owner product and product-marker edits may continue after publication without changing immutable approved asset metadata.

## Open contract decisions

- Renderer/model format, scene dependencies, coordinate space, units, movement/collision, position picking, and target spawn require the viewer/reconstruction handoff.
- The final shop-list pagination envelope needs consumer agreement. It is not silently defined by the teammate's current DTO.
- Nearby search (API-06) is formally deferred. Its official task ID remains recorded; no location schema or geospatial index is included in the current MVP.
- Owner communication remains required, but voice versus text is undecided. No communication endpoint or schema is approved.

## Health and later work

- `GET /health/live` and `GET /health/ready` are outside `/api/v1`. Liveness returns `{ "status": "Healthy" }`. Readiness performs a read-only MongoDB ping and returns 503 when unconfigured or unreachable. Atlas readiness returned 200 using local User Secrets during API-02 verification.
- Later Kavan-owned work covers admin asset registration, scenes, and publish/unpublish. Kavan is authorized to integrate later hotspot work originally assigned to the teammate. These depend on reconstruction/viewer contracts and are not implemented yet.
- Customer 3D scene access requires authentication and final publication. Owner/admin preview requires resource authorization. Scene manifests and positions in V3 are provisional pending viewer handoff.
- Voice versus text communication remains undecided; no communication endpoint is defined.
