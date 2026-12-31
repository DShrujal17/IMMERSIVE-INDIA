# Immersive India backend

The current technical baseline is the locally held V3 architecture specification. The original workbook supplies the API-01–API-12 task IDs; its conflicting four-week scope is historical. Multiple shops can be approved. One working 3D shop is the minimum deliverable.

The teammate's extracted project is local reference material. Kavan is authorized to integrate its useful shop/product implementation in later, task-associated changes. It is excluded from Git and is not part of the API-01 checkpoint.

## Current repository state

API-01 has a solution at [ImmersiveIndia.sln](ImmersiveIndia.sln) and a Web API project at [src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj](src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj). It exposes `GET /health/live`; development Swagger UI is at `/swagger` and its JSON at `/swagger/v1/swagger.json`. API-02 adds `GET /health/ready` for a read-only MongoDB ping. Atlas readiness was verified with local User Secrets. Do not infer other implemented endpoints from [API_CONTRACTS.md](API_CONTRACTS.md).

API-04 adds C# models and validation rules for `users`, `shopRequests`, `shops`, `products`, and `assets`. Their indexes are documented in [ARCHITECTURE.md](ARCHITECTURE.md). API-04 itself added no endpoints or database writes; API-10 subsequently created only the approved unique `users.email` index.

API-10 adds Customer/Owner registration, login, authenticated profile retrieval, JWT validation, and an explicit Admin bootstrap command. Bootstrap is a separate authorized operation; verify it per database. The unique `users.email` index was created and verified in the initial shared Atlas database after approval. One synthetic Customer and one synthetic Owner were created for an approved HTTP integration check, then deleted; a separate read confirmed zero users remain. Registration and login fail closed in any environment where the index is absent.

API-05 adds public `GET /api/v1/shops` and `GET /api/v1/shops/{shopId}`, plus Owner-only `GET /api/v1/owner/shops` and `GET /api/v1/owner/shops/{shopId}`. Both lists return `{ "items": [...] }`. Public profiles include only active, visible approved shops and exclude business contact and internal fields. Owner detail checks the authenticated owner's ID and can include an inactive owned shop. This read-only integration adapts the teammate's shop code into the approved layers; it does not create shops or indexes.

API-06 nearby search is formally deferred. API-07 adds authenticated `GET /api/v1/shops/{shopId}/products` and `GET /api/v1/shops/{shopId}/products/{productId}`. The list supports name search, category filtering, and pagination; both routes require an active, visible approved shop but not 3D publication. Product prices are decimal strings. This read-only integration adapts the teammate's catalogue code into the approved layers; it does not create products or indexes.

The first API-11 step adds Owner-only `POST /api/v1/owner/shop-photos`. Send 1–5 JPEG or PNG files per upload request in the multipart `files` field, each at most 5 MiB; multiple batches are allowed. It checks file signatures, saves files under opaque keys in a configured persistent directory, and creates `Ready` asset metadata. The Owner request, Admin review/decision, and authorized photo-serving flows are described below. The required unique `assets.storageKey` index and live Atlas upload test are pending separate database approval.

API-11 adds Owner-only shop request create, own-list, own-detail, and rejected-request resubmission routes. It accepts only Ready shop photo assets uploaded by that Owner. Resubmission keeps the request ID and resets review fields. The Owner request and Admin review flows have passed database-free checks; live Atlas request writes have not been run.

Admin-only `GET /api/v1/admin/shop-requests` and `GET /api/v1/admin/shop-requests/{requestId}` provide a filtered review queue and detail with photo links. `GET /api/v1/assets/{assetId}/content` serves Ready shop photos to Admin, their uploading Owner, or the public when an active, visible approved shop references the photo. It does not serve scene assets. Admin approval and rejection endpoints are implemented; approval uses a MongoDB transaction, while live transaction, concurrency, and required-index verification remain pending.

## Planned stack

ASP.NET Core Web API on `net10.0` and C#. API-01 uses Swashbuckle.AspNetCore 11.0.1 for development Swagger. API-02 uses MongoDB.Driver 3.14.2; Atlas is the planned shared integration database. API-10 uses Microsoft.AspNetCore.Authentication.JwtBearer 10.0.16 and ASP.NET Core's `PasswordHasher<User>`. It pins the transitive Microsoft.Bcl.Cryptography dependency to patched version 10.0.16. Docker comes later. The local machine has SDK 11.0.101, .NET 10 runtime, and .NET 10 reference pack; the `net10.0` project builds with these. Confirm compatibility with the other backend developer's machine before choosing repository-wide SDK pinning.

## Run the API (PowerShell)

From the repository root:

```powershell
dotnet restore ImmersiveIndia.sln
dotnet build ImmersiveIndia.sln --no-restore -m:1
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj --no-launch-profile --urls http://localhost:5187
```

Visit `http://localhost:5187/health/live` for liveness, `http://localhost:5187/health/ready` for MongoDB readiness, or `http://localhost:5187/swagger` for Swagger UI. Swagger is available only in Development and lists all implemented routes. Liveness checks only the API process. Readiness returns 503 when MongoDB is not configured or reachable; it performs a read-only ping when configured. Normal startup does not create collections, indexes, or records. Valid JWT settings are required for normal startup.

## Safe configuration

Use environment variables or .NET User Secrets for Atlas connection strings, JWT signing material, and authorized Admin bootstrap credentials. For API-02, set `MongoDb:ConnectionString` in this API project's User Secrets or set the `MongoDb__ConnectionString` environment variable. `MongoDb:DatabaseName` / `MongoDb__DatabaseName` is optional and defaults to `immersive_india`. Do not put real values in source, examples, logs, or commits. `LocalReferences/` and `TeammateReference/` are ignored by Git; never stage them.

For shop photo uploads, set `FileStorage:RootPath` in User Secrets or `FileStorage__RootPath` as an environment variable. Use an absolute directory outside the repository. Mount the same directory as a persistent volume when Docker is introduced. All API instances must access the same stored files; Atlas only holds metadata. The upload endpoint fails if the root path is absent or points into the Git repository.

For API-10, configure `Jwt:Issuer`, `Jwt:Audience`, `Jwt:Key`, and `Jwt:AccessTokenMinutes` in User Secrets, or use the corresponding `Jwt__...` environment variables. The signing key must contain at least 32 UTF-8 bytes; the token lifetime must be 1–120 minutes. Never store the real key in tracked files. The explicit `--bootstrap-admin` command reads `AdminBootstrap:FullName`, `AdminBootstrap:Email`, `AdminBootstrap:PhoneNumber`, and `AdminBootstrap:Password` from User Secrets or environment variables. It skips an existing Admin, hashes the password, and must be run only after approval for database provisioning. No public Admin registration route exists.

The read-only `--inspect-user-email-index` command checks existing users and indexes without revealing email addresses. The explicit `--ensure-user-email-index` command creates `ux_users_email` only after a conflict-free preflight; it is a database write and requires approval. Run a maintenance command with `dotnet run --project src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj -- --inspect-user-email-index` (or replace the final argument with the separately approved command). Normal API startup never creates indexes.

Run the package-free local checks with `dotnet run --project tests/ImmersiveIndia.Tests/ImmersiveIndia.Tests.csproj`. These use fake repositories and a temporary photo directory; they do not connect to MongoDB. Atlas index creation, Admin provisioning, and database integration tests are not part of those checks.

The optional `--atlas-auth-check` test mode performs live registration, login, and exact test-account cleanup. It requires a running local API, a process-only `IMMERSIVE_AUTH_TEST_MONGO_URI`, and explicit approval for Atlas account writes and deletes. Do not run it as a routine local check.

## Project documents

- [RULES.md](RULES.md): workflow, ownership, and safety rules.
- [SKILLS.md](SKILLS.md): practical project procedures.
- [ARCHITECTURE.md](ARCHITECTURE.md): V3 data and service design.
- [API_CONTRACTS.md](API_CONTRACTS.md): planned endpoints and access rules.
- [TASKS.md](TASKS.md): original IDs and current ownership/status.
- [DECISIONS.md](DECISIONS.md): approved decisions and open questions.

Admin provisioning is separate per database. To provision the first Admin, set `AdminBootstrap:FullName`, `AdminBootstrap:Email`, `AdminBootstrap:PhoneNumber`, and `AdminBootstrap:Password` through .NET User Secrets or environment variables, then run `dotnet run --project src/ImmersiveIndia.Api/ImmersiveIndia.Api.csproj -- --bootstrap-admin`. This command has not been executed in the shared database.

API-11 locally implements owner photo upload, Owner request create/list/detail/resubmit, Admin review/approval/rejection, and authorized photo content. Admin routes require the Admin role; Owner request routes require Owner role. Offline checks passed. Owner product management and multi-shop approval are implemented. Live MongoDB transaction, concurrency and index migration verification remain pending, as does scene publication; API-11 remains partial. The exported OpenAPI snapshot, fetched from the running Development endpoint, is at [docs/openapi/immersive-india-v1.json](docs/openapi/immersive-india-v1.json).

Docker setup and verification remain pending (API-12). Scene asset/publication and viewer contracts remain pending (API-08/API-09 and the scene portion of API-11). API-06 remains deferred.
