# Decisions and open items

This log records approved MVP decisions. The local V3 architecture specification overrides conflicting older workbook requirements.

## Approved

| Area | Decision |
| --- | --- |
| Project layout | Use the approved layer-based directories in `ARCHITECTURE.md`, including `Models/` for document models. Do not retain a top-level `Features/` directory; place future teammate code by technical responsibility. |
| Framework | Target `net10.0`. Use the existing SDK if it builds the target; install another only for a demonstrated compatibility issue. Check compatibility with the other backend developer's environment. |
| Public registration | Customer and Owner only. No public Admin registration. |
| Admin bootstrap | Separately authorized, secure, idempotent provisioning. Read Admin email/password from .NET User Secrets or environment variables; hash the password; never duplicate or overwrite an existing Admin. No database provisioning without Kavan's approval. |
| Pilot approval | Multiple Owners/requests, one approved pilot shop. Reserve internal `shops.pilotSlot = "pilot-1"` using a unique partial index for string values. Competing approval returns 409. Deactivation retains the slot. Unique `shopRequestId` also prevents duplicate approval. |
| Public and catalogue access | Homepage and approved visible profile are public. Text catalogue and details require authentication and an active, approved, visible shop, independent of 3D publication. 3D customer access requires authentication and final publication. |
| Owner products | Approved Owner manages own shop products independently of customer-facing catalogue permissions. Kavan is authorized to integrate the teammate's existing product and catalogue implementation. |
| Contact exposure | Public shop DTO includes name, description, address, and approved photo references. Store business contact number but withhold it publicly. Never expose personal phone/email, password hash, storage paths, or credentials. |
| Files and data | MongoDB stores metadata and opaque file keys; actual files use persistent storage. Atlas is the initial shared database. Docker comes later. |

## Open or deferred

- Voice versus text owner communication; no endpoint or schema yet.
- Renderer/model format, coordinates, navigation, collision, position picking, and scene handover.
- Nearby search (API-06) deferral needs approval; do not silently drop the official task.
- Capture/publication consent evidence and any other V3 scope exceptions need review before implementation.
- Exact Admin bootstrap command and password hashing API will be chosen during their own approved task.
- Confirm the other backend developer's .NET environment and share the `pilotSlot` contract before shop persistence work.
