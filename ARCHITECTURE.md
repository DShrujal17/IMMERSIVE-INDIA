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
| `shops` | `ownerId`; unique `shopRequestId`; `isActive, isProfileVisible` | Ownership, public profiles and duplicate approval prevention. |
| `products` | `shopId`; `shopId, category`; `shopId, name` | Shop catalogue and common filters. |
| `assets` | Unique `storageKey`; `uploadedBy`; `shopId` | Opaque file identity, ownership, and shop assets. |

The explicit `--ensure-backend-indexes` command initializes only unique `users.email`, `assets.storageKey` and `shops.shopRequestId` after preflight. Other supporting indexes remain planned. Initialization requires database approval and never runs on normal startup. Ready, owned shop photos are validated on request submission.

API-10 reads the `users` index list before registration, login, or Admin bootstrap. If the nonpartial unique `email` index is absent, those operations fail closed rather than risking duplicate identities. Normal startup and authentication requests do not create the index. Explicit `--inspect-user-email-index` and `--ensure-user-email-index` commands check existing normalized emails and index definitions before an authorized index change. Admin bootstrap is a separate one-time command, not a startup side effect; it skips an existing Admin and never overwrites one.

## Accounts and onboarding

- Public registration allowlist: Customer and Owner. `users.email` is normalized and unique; password hashes are never returned. Admin provisioning requires a separately authorized, idempotent bootstrap using credentials from .NET User Secrets or environment variables. An existing Admin must not be duplicated or overwritten.
- An Owner uploads validated `ShopPhoto` assets, then submits a `shopRequests` document referencing ready assets owned by that Owner. Status moves from Pending to Approved or Rejected. A rejected request can be revised and resubmitted with the same ID; an approved request cannot.
- Approval creates the shop once, links the accepted photos and Owner, and records review metadata. A unique `shops.shopRequestId` index prevents duplicate shops for one request. Multi-document approval must be safely retryable.

## Multiple approved shops

One working 3D shop is the minimum deliverable. Multiple independent requests may be approved. Approval uses a transaction, a Pending-state update and the unique `shopRequestId` index. The driver retries transient transaction conflicts. Repeated decisions return 409. Shop profile visibility and text catalogue access do not depend on 3D publication.

The model no longer writes `pilotSlot`. Legacy documents containing it remain readable and are not rewritten. The old unique partial index is no longer required and is not removed by the initializer.

### Coordinated index migration

1. Obtain database-owner approval. Inspect the target database and its actual index definitions and names. Verify the unique nonpartial `shops.shopRequestId` index and check existing data for duplicates.
2. If needed, run the approved index initializer before enabling approval. Verify the three required unique indexes.
3. Upgrade all approval writers to the multi-shop version. Confirm new shops omit `pilotSlot` and no old writer remains.
4. With separate approval, drop only the verified obsolete unique partial `pilotSlot` index by its actual name. Do not drop collections or modify shop documents. Record the change and recheck indexes and approvals.

Until step 4, the legacy partial index can coexist with new documents that omit `pilotSlot`. Do not roll back to an old approval writer without coordinating the schema and index state.

### Isolated concurrency verification

The opt-in `--multi-shop-integration` test requires a dedicated local MongoDB replica set, the database `immersive_india_multi_shop_test`, and the unique request index initialized separately. It uses a single loopback host with `directConnection=true`, creates disposable requests and shops, and deletes only its generated fixture IDs afterward. It never runs during the ordinary test suite. Obtain approval before initializing indexes or running it.

Set `IMMERSIVE_MULTI_SHOP_TEST_URI` to the local replica-set URI without a database name and `IMMERSIVE_MULTI_SHOP_TEST_ALLOW_WRITES` to `immersive_india_multi_shop_test` for the test process. Run `dotnet run --project tests/ImmersiveIndia.Tests/ImmersiveIndia.Tests.csproj -- --multi-shop-integration`. Remove the environment overrides afterward. Check for leftover fixture records if the process is interrupted. The test exercises independent approvals, a same-request race, repeated approval, and legacy document compatibility.

## Visibility and assets

- Approval sets `isProfileVisible` for an active approved shop; `isPublished` remains false until the 3D experience passes publication checks. The public profile can be viewed without login.
- Public shop DTOs contain name, description, address, and approved photo references. Business contact number is stored but withheld pending the communication decision. Never expose personal phone numbers, personal emails, password hashes, storage paths, or credentials.
- The text catalogue requires authentication and an active, approved, publicly visible shop; it does not require 3D publication. Owner product management is scoped to an approved owned shop and is independent of customer catalogue access.
- Authenticated customers may enter only a finally published 3D shop. Draft scene/model files remain protected. Asset content requires resource-based access; validated uploads use opaque storage keys and cleanup on failure.

## Later integration

Scenes contain versioned asset metadata; hotspots reference an exact scene ID and version. Product details stay live and independent of reconstructed geometry. Renderer format, coordinates, movement, navigation, and owner communication remain open decisions. Do not implement scene, publication, or hotspot functionality as part of API-01.
