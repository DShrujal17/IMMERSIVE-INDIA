# Architecture baseline

This is a working summary of the local V3 specification and Kavan's approved MVP decisions. It describes planned design, not implemented code. V3 supersedes conflicting details in the original task workbook.

## Service and storage

- ASP.NET Core Web API (`net10.0`), C#, controller–service–repository structure, validation, Problem Details, logging, and OpenAPI.
- Use a layer-based project layout: `Models/` for MongoDB documents and their validation support; `DTOs/<Domain>/` for contracts; `Controllers/`; `Services/Interfaces/` and `Services/Implementations/`; `Repositories/Interfaces/` and `Repositories/Implementations/`; `Enums/`; `Converters/`; `Infrastructure/MongoDB/`; `HealthChecks/`; and `Configuration/`. Create a folder only when its task needs it. Integrate teammate code into these layers without a top-level `Features/` directory.
- MongoDB.Driver with MongoDB Atlas for initial shared integration. MongoDB stores documents and opaque file references. Files belong in persistent storage; Docker and local MongoDB come later. Atlas alone does not share locally stored uploads.
- API-11 shop photo uploads use an absolute `FileStorage:RootPath` outside the Git repository, suitable for a persistent Docker volume mount later. One to five JPEG/PNG files up to 5 MiB each are accepted after signature and streamed-size checks. Opaque GUID storage keys are saved in `assets`; private paths are never exposed. Failed metadata insertion triggers exact metadata/file cleanup where possible. The shop-photo content route authorizes Admin, the uploading Owner, or public access through an active, visible approved shop; scene asset serving remains pending.
- Collections: `users`, `shopRequests`, `shops`, `products`, `assets`, `scenes`, `hotspots`. Use BSON ObjectId, UTC timestamps, camelCase stored fields, and PascalCase C# properties.
- JWT Bearer protects authenticated routes. Roles are Customer, Owner, and Admin. Owner management also requires resource ownership, not just an Owner role.
- API-10 uses `sub` for the ObjectId user ID and `role` for authorization. Tokens require a configured issuer, audience, signature, and lifetime; protected requests check that the user still exists, is active, and has the same role. JWT configuration fails closed when incomplete. Public registration allows only Customer or Owner; passwords are hashed with ASP.NET Core `PasswordHasher<User>`.

## Initial document models and planned indexes (API-04)

The first five collections have C# document models. Shop and Product are adapted from the teammate's reference implementation. They use BSON ObjectIds, camelCase element names, and Decimal128 for product prices. Address is embedded in shop requests and shops. Data Annotations and conditional validation cover required fields, IDs, nonnegative price, normalized email, and request review states. Later write services must invoke model validation and enforce cross-document checks; model attributes alone do not enforce database rules.

| Collection | Planned indexes | Purpose |
| --- | --- | --- |
| `users` | Unique `email` | One account per normalized email. |
| `shopRequests` | `ownerId`; `status, createdAt` | Owner history and Admin review queue. |
| `shops` | `ownerId`; unique `shopRequestId`; `isActive, isProfileVisible`; unique partial `pilotSlot` where `pilotSlot` is a string | Ownership, public profiles, duplicate approval prevention, and one pilot slot. |
| `products` | `shopId`; `shopId, category`; `shopId, name` | Shop catalogue and common filters. |
| `assets` | Unique `storageKey`; `uploadedBy`; `shopId` | Opaque file identity, ownership, and shop assets. |

These are index specifications only. API-04 does not connect to Atlas, create collections or indexes, or validate existing data. Later persistence tasks must create and verify indexes with explicit database approval. In this MVP, approval must set `pilotSlot` to `pilot-1` before inserting a shop; the partial index then protects concurrent approvals. Validation of ready, owned shop photos also requires database lookups in the later request flow.

API-10 reads the `users` index list before registration, login, or Admin bootstrap. If the nonpartial unique `email` index is absent, those operations fail closed rather than risking duplicate identities. Normal startup and authentication requests do not create the index. Explicit `--inspect-user-email-index` and `--ensure-user-email-index` commands check existing normalized emails and index definitions before an authorized index change. Admin bootstrap is a separate one-time command, not a startup side effect; it skips an existing Admin and never overwrites one.

## Accounts and onboarding

- Public registration allowlist: Customer and Owner. `users.email` is normalized and unique; password hashes are never returned. Admin provisioning requires a separately authorized, idempotent bootstrap using credentials from .NET User Secrets or environment variables. An existing Admin must not be duplicated or overwritten.
- An Owner uploads validated `ShopPhoto` assets, then submits a `shopRequests` document referencing ready assets owned by that Owner. Status moves from Pending to Approved or Rejected. A rejected request can be revised and resubmitted with the same ID; an approved request cannot.
- Approval creates the shop once, links the accepted photos and Owner, and records review metadata. A unique `shops.shopRequestId` index prevents duplicate shops for one request. Multi-document approval must be safely retryable.

## One pilot shop

Multiple Owners and shop requests are allowed, while only one shop may be approved in this MVP. Add an internal `shops.pilotSlot` string with value `pilot-1` for the approved pilot shop. A **unique partial index on `pilotSlot` for shops with a string `pilotSlot`** reserves that value atomically; other shops without this field remain possible for future multi-shop design. A competing approval must fail as HTTP 409 Conflict. Deactivation does not clear `pilotSlot`.

Proposed MongoDB index specification for the shop schema owner (documented only; not created): `keys: { pilotSlot: 1 }`, `unique: true`, `partialFilterExpression: { pilotSlot: { $type: "string" } }`. Keep `pilotSlot` absent until a shop claims a slot; never clear it merely because that shop becomes inactive.

The approval flow must combine the pilot-slot invariant with the unique `shopRequestId` constraint, request status checks, and idempotent transaction or compensation logic appropriate to the MongoDB deployment. Do not expose `pilotSlot` in public DTOs. **The shop-management teammate needs this field and index contract before implementing shop persistence or related queries.**

## Visibility and assets

- Approval sets `isProfileVisible` for an active approved shop; `isPublished` remains false until the 3D experience passes publication checks. The public profile can be viewed without login.
- Public shop DTOs contain name, description, address, and approved photo references. Business contact number is stored but withheld pending the communication decision. Never expose personal phone numbers, personal emails, password hashes, storage paths, or credentials.
- The text catalogue requires authentication and an active, approved, publicly visible shop; it does not require 3D publication. Owner product management is scoped to an approved owned shop and is independent of customer catalogue access.
- Authenticated customers may enter only a finally published 3D shop. Draft scene/model files remain protected. Asset content requires resource-based access; validated uploads use opaque storage keys and cleanup on failure.

## Later integration

Scenes contain versioned asset metadata; hotspots reference an exact scene ID and version. Product details stay live and independent of reconstructed geometry. Renderer format, coordinates, movement, navigation, and owner communication remain open decisions. Do not implement scene, publication, or hotspot functionality as part of API-01.
