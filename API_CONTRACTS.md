# Planned API contracts

These are V3 contracts and approved access decisions. **Only `GET /health/live` and `GET /health/ready` are implemented so far**; the other routes remain planned. Versioned routes use `/api/v1`. Protected routes use JWT Bearer. Planned errors use ASP.NET Core Problem Details with safe detail and trace ID; use 400 for validation, 401 for missing/invalid authentication, 403 for forbidden access, 404 for missing/hidden resources, 409 for duplicate or invalid state, and 503 for unavailable dependencies.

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
| POST | `/admin/shop-requests/{requestId}/approve` | Admin; idempotent approval and pilot-slot reservation |
| POST | `/admin/shop-requests/{requestId}/reject` | Admin; mandatory reason |

Public registration must not accept Admin. Admin bootstrap is a separately authorized operation, not a public endpoint. A different request attempting to take occupied `pilot-1` returns 409. Repeated approval of an already approved request must not create another shop.

## Shop and catalogue boundary — teammate source, Kavan integration

| Method | Route | Access and intent |
| --- | --- | --- |
| GET | `/shops`, `/shops/{shopId}` | Public; active, approved, visible profile only |
| GET | `/owner/shops`, `/owner/shops/{shopId}` | Owning approved Owner |
| PATCH | `/admin/shops/{shopId}/profile`, `/admin/shops/{shopId}/status` | Admin; coordinate exact ownership with teammate |
| POST, GET | `/owner/shops/{shopId}/products` | Owning approved Owner |
| GET, PATCH | `/owner/products/{productId}` | Owning approved Owner |
| GET | `/shops/{shopId}/products`, `/shops/{shopId}/products/{productId}` | Authenticated; active, approved, visible shop; independent of 3D publication |

The public profile returns name, description, address, and approved photo references. The business contact number remains stored but absent from public responses. No personal contact fields, password hashes, internal storage keys, or credentials appear in public DTOs. Catalogue-only products remain valid; no stock quantity or product photos in V3.

## Health and later work

- `GET /health/live` and `GET /health/ready` are outside `/api/v1`. Liveness returns `{ "status": "Healthy" }`. Readiness performs a read-only MongoDB ping and returns 503 when unconfigured or unreachable. Atlas readiness returned 200 using local User Secrets during API-02 verification.
- Later Kavan-owned work covers admin asset registration, scenes, and publish/unpublish. The teammate owns later hotspots. These depend on reconstruction/viewer contracts and are not part of API-01.
- Customer 3D scene access requires authentication and final publication. Owner/admin preview requires resource authorization. Scene manifests and positions in V3 are provisional pending viewer handoff.
- Voice versus text communication remains undecided; no communication endpoint is defined.
