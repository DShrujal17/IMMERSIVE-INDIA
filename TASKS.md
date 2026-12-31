# Task status and ownership

The original workbook supplies the official API-01–API-12 IDs. Its four-week schedule and five-person allocation are historical. The current training project runs for one week with two backend developers. The teammate's shop/product implementation is available as reusable source, and Kavan is authorized to take over its integration. This file records observed local status; it does not claim remote teammate progress.

| ID | V3 treatment | Current owner / boundary | Local status |
| --- | --- | --- | --- |
| API-01 | Web API scaffold, OpenAPI, liveness | Kavan | Committed and pushed; verified |
| API-02 | MongoDB configuration, connection, readiness | Kavan | Committed and pushed; verified |
| API-03 | Confirm API and provisional scene contracts | Shared coordination; Kavan maintains common contract | Contract draft committed and pushed; consumer decisions remain open |
| API-04 | Users, shop requests, shops, products, assets; scenes/hotspots later | Split by resource; agree shared shop schema first | Five document models and validation implemented; build and local checks passed; indexes documented, not created |
| API-05 | Public/owner shop retrieval | Teammate source; Kavan integration | Four read routes integrated in approved layers; build, database-free tests, and Swagger checks passed; Atlas shop reads not tested |
| API-06 | Nearby search | Formally deferred by Kavan | Deferred; official ID retained, no empty commit |
| API-07 | Product list/detail | Teammate source; Kavan integration | Authenticated catalogue list/detail integrated in approved layers; database-free tests passed; Atlas product reads not tested |
| API-08 | Scene metadata and assets after handover | Kavan, later | Not started |
| API-09 | Hotspot reads and placement extension | Kavan takeover; teammate originally assigned | Not started locally |
| API-10 | Authentication, roles, ownership | Kavan; teammate uses agreed policies | Registration/login/JWT verified locally and against Atlas; test accounts removed; API-05 shop read ownership checked locally; other resource ownership awaits those routes |
| API-11 | Approval, product changes, publication; independent onboarding prerequisites | Kavan; reuse teammate product changes | Owner photo, request/review, multi-shop approval and product management implemented. Live transaction/concurrency and index migration verification pending; scene publication pending. API-11 remains partial. |
| API-12 | Incremental tests and deployment instructions | Each owner for their slice | Database-free auth, shop, catalogue, photo, Owner request, and Admin review checks exist; deployment instructions not started |

Kavan also owns Customer/Owner registration, login/JWT, shop photo upload, owner requests, rejection/resubmission, and Admin review. Preserve and correct the teammate's shop/product work during progressive integration; do not independently duplicate functioning endpoints. Acknowledge imported work in relevant commit descriptions.

## Next task gate

API-01 through API-05, API-07, and API-10 are verified. The API-11 photo checkpoint is preserved, with request/review/approval work committed separately. The solution build and offline checks passed; Swagger was checked against the running application and its OpenAPI document was exported for frontend use. Owner product management and explicit index initialization are implemented. Multi-shop approval replaces the pilot-slot restriction. Live MongoDB transaction/concurrency and required-index migration verification remain pending. API-06 is deferred. Scene publication remains pending.

Required Atlas indexes before live workflow verification: unique ascending `users.email`, `shops.shopRequestId` and `assets.storageKey`. The obsolete `shops.pilotSlot` index requires coordinated, separately approved removal. See ARCHITECTURE.md for the migration procedure. Index changes and test writes require separate approval. Use an isolated database and agree exact disposable records and cleanup before live tests.

Task IDs are for traceability. Prefer ascending order, but complete technical dependencies under their correct IDs first and record why the sequence changed. Return to the interrupted task and verify its acceptance criteria. Teammate code integration begins in dependency-ready, task-associated changes after the API-01/API-02 checkpoints. Each completed official task needs a meaningful task-associated commit with subject `TASK-ID : Commit message`; a deferred task remains tracked without an artificial commit.

API-05 owner shop retrieval requires secure JWT role and identity handling, so API-10 was implemented before API-05. Return to API-05 after the API-10 checkpoint is reviewed; resource ownership enforcement is verified with those shop routes.
