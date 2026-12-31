# Decisions and open items

This log records approved MVP decisions. The local V3 architecture specification overrides conflicting older workbook requirements.

## Approved

| Area | Decision |
| --- | --- |
| Project layout | Use the approved layer-based directories in `ARCHITECTURE.md`, including `Models/` for document models. Do not retain a top-level `Features/` directory; place future teammate code by technical responsibility. |
| Framework | Target `net10.0`. Use the existing SDK if it builds the target; install another only for a demonstrated compatibility issue. Check compatibility with the other backend developer's environment. |
| Public registration | Customer and Owner only. No public Admin registration. |
| Authentication (API-10) | Registration requires a password of at least 8 characters and returns 201 with a safe profile only; login issues JWT. Use ASP.NET Core `PasswordHasher<User>`. JWT validation requires issuer, audience, signature, lifetime, and an active matching user. The one-time Admin bootstrap command reads credentials from User Secrets or environment variables and is never run automatically. |
| Admin bootstrap | Separately authorized, secure, idempotent provisioning. Read Admin email/password from .NET User Secrets or environment variables; hash the password; never duplicate or overwrite an existing Admin. No database provisioning without Kavan's approval. |
| Pilot approval | Multiple Owners/requests, one approved pilot shop. Reserve internal `shops.pilotSlot = "pilot-1"` using a unique partial index for string values. Competing approval returns 409. Deactivation retains the slot. Unique `shopRequestId` also prevents duplicate approval. |
| Public and catalogue access | Homepage and approved visible profile are public. Text catalogue and details require authentication and an active, approved, visible shop, independent of 3D publication. 3D customer access requires authentication and final publication. |
| Nearby search (API-06) | Formally deferred for the one-shop pilot. Preserve the task ID; do not introduce location schema, radius filtering, or a geospatial index in this MVP. Revisit if multi-shop scope is approved. |
| Owner products | Approved Owner manages own shop products independently of customer-facing catalogue permissions. Kavan is authorized to integrate the teammate's existing product and catalogue implementation. |
| Contact exposure | Public shop DTO includes name, description, address, and approved photo references. Store business contact number but withhold it publicly. Never expose personal phone/email, password hash, storage paths, or credentials. |
| Files and data | MongoDB stores metadata and opaque file keys; actual files use persistent storage. Atlas is the initial shared database. Docker comes later. |
| Shop photo upload | Owner-only multipart upload accepts 1–5 JPEG or PNG files up to 5 MiB each. Detect type from file signatures, store files under opaque keys in a configured directory outside the repository, and return safe Ready asset references. A Docker volume may mount that directory later. |

## Open or deferred

- Voice versus text owner communication; no endpoint or schema yet.
- Renderer/model format, coordinates, navigation, collision, position picking, and scene handover.
- Capture/publication consent evidence and any other V3 scope exceptions need review before implementation.
- The unique nonpartial `users.email` index was created and verified in the initial Atlas database after a conflict-free preflight. An approved Customer/Owner HTTP integration check created and removed two synthetic accounts; a later read showed zero users. Running Admin bootstrap or future account-writing tests still requires separate database approval.
- Confirm the other backend developer's .NET environment and share the `pilotSlot` contract before shop persistence work.
