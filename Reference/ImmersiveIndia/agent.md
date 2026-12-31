# AGENT.md — Immersive India: Photo to Interactive 3D Virtual Shop

This file defines the architecture, modeling standards, coordinate contracts, isolation rules, and verification procedures for generating and extending realistic, interactive First-Person 3D grocery stores in **Immersive India — Photo to 3D**.

---

## 1. Mission & Strict Scope

Build and maintain a focused photo-to-3D retail shop reconstruction system:

```text
User uploads 3–20 shop images (+ optional shopId)
    ↓
ASP.NET Core API (.NET 10, port 5054) -> storage/shops/{shopId}/generations/{jobId}/
    ↓
Python FastAPI Service (port 8000)
    ↓
Two-Stage Gemini Vision Analysis -> scene.json
    ↓
Scene Normalization, PBR Textures, Colliders & Hotspots -> render_manifest.json + shop-metadata.json
    ↓
Blender 5.3.1 Headless Python (1 unit = 1 meter) -> shop.glb (architecture + POS/scale + rigged shopkeeper)
    ↓
GLB Validation + Blender Re-import Verification
    ↓
React + TypeScript + Three.js (port 5173) -> Default First-Person Perspective (FPP) Walkthrough + 3D Orbit + GLB Download
```

### Non-Negotiable Exclusions
- **Do NOT** add user accounts/login, owner/customer/admin dashboards, e-commerce carts, purchasing, payments, or unrelated platform modules.
- **Do NOT** require NVIDIA CUDA GPUs or local VGGT installation.
- **Do NOT** share a generic shop GLB across different shops (`shopId` isolation is mandatory).
- **Do NOT** use flat photographs/billboards as fake 3D interiors or hardcoded sample GLBs as generated results.
- **Do NOT** fabricate exact metric measurements or invent product prices (`price` must stay `null` unless genuinely known).

---

## 2. Repository & Module Map

```text
ImmersiveIndia/
├── agent.md                                  # This specification for 3D generation agents
├── README.md                                 # Windows setup & run instructions
├── backend/ImmersiveIndia.Api/               # ASP.NET Core (.NET 10) Web API
│   ├── Controllers/GenerationController.cs   # /upload, /{jobId}/start, /status, /model, /preview
│   ├── Models/GenerationModels.cs            # GenerationStatus, Job/Upload/Preview/Metadata DTOs
│   ├── Options/AppOptions.cs                 # StorageOptions (ShopsPath), UploadLimits, ReconstructionOptions
│   ├── Services/JobStore.cs                  # Shop-isolated directory creation & job lookup
│   ├── Services/ReconstructionClient.cs      # Typed HTTP client to FastAPI service
│   ├── Services/GenerationBackgroundWorker.cs# Async channel worker orchestrating jobs
│   └── appsettings.json                      # Default storage paths, upload limits, allowed CORS origins
├── reconstruction-service/                   # Python FastAPI + Gemini + Blender orchestrator
│   ├── app/
│   │   ├── main.py                           # FastAPI app, /health, /api/reconstruct, status tracking
│   │   ├── image_analyzer.py                 # Two-stage Gemini Vision analyzer -> scene.json
│   │   ├── scene_builder.py                  # Scene normalizer, PIL PBR textures, shop-metadata.json, Blender runner
│   │   └── glb_validator.py                  # Binary GLB, texture, shopkeeper/animation & Blender re-import validator
│   ├── blender/
│   │   ├── generate_shop.py                  # Procedural 3D room, realistic shelving/products, POS/scale counter, GLB export
│   │   └── shopkeeper_builder.py             # Rigged, idle-animated Indian shopkeeper character
│   ├── tests/test_pipeline.py                # Automated pytest suite (analysis, Blender, validation, API, multi-shop isolation)
│   └── .env.example                          # GEMINI_API_KEY, GEMINI_MODEL, BLENDER_EXECUTABLE, host/port template
├── frontend/photo-to-3d/                   # React + TypeScript + Vite + Three.js viewer
│   └── src/
│       ├── App.tsx                           # Single-page upload, optional Shop ID, status polling, Scene summary & Viewer host
│       ├── api.ts                            # API client helpers (uploadShopImages, startGeneration, status, preview)
│       ├── types.ts                          # Shared TS interfaces matching backend + shop-metadata.json
│       ├── components/ShopViewer.tsx         # Walk Inside (FPP default) + 3D Orbit + HUD + Product/Shopkeeper panels
│       ├── components/VirtualJoystick.tsx    # Mobile/touch virtual movement thumbstick
│       └── viewer/
│           ├── shopLoader.ts                 # GLTFLoader, light scaling, AnimationMixer, fallback bounds/colliders
│           ├── firstPersonController.ts      # PointerLockControls, WASD/Shift, touch look, 2D circle-vs-OBB collisions
│           └── interactionManager.ts         # Raycaster product highlights & shopkeeper counter proximity detection
└── storage/shops/{shopId}/generations/{jobId}/
    ├── input/                                # Uploaded reference photographs for this shop/job
    ├── analysis/                             # scene.json, render_manifest.json, textures/, blender_build.log
    └── output/                               # shop.glb, shop-metadata.json, validation.json
```

---

## 3. API, Status & Isolation Contract

- **Backend Endpoints:**
  - `POST /api/generation/upload` — Accepts multipart `files` (3–20 images by default; JPG, JPEG, PNG, WebP) plus optional `shopId`; stores inputs in `storage/shops/{shopId}/generations/{jobId}/input/`.
  - `POST /api/generation/{jobId}/start` — Queues background reconstruction without blocking HTTP.
  - `GET /api/generation/{jobId}/status` — Returns current stage, progress (`0–100`), error details if failed, and `sceneSummary`.
  - `GET /api/generation/{jobId}/model` — Streams `shop.glb` (or legacy `model.glb`).
  - `GET /api/generation/{jobId}/preview` — Returns `modelUrl`, `downloadUrl`, `shopId`, `validation`, `sceneSummary`, and `shopMetadata`.
- **Required Statuses:** `Uploaded`, `Analyzing`, `BuildingScene`, `Exporting`, `Validating`, `Completed`, `Failed`.
- **Isolation Rule:** Always sanitize `shopId` (`JobStore.SanitizeShopId` / backend-generated unique `shop-*` when blank). Never overwrite or read another shop's output files.

---

## 4. Two-Stage Gemini Vision Analysis Rules (`image_analyzer.py`)

- Default model: `gemini-3.5-flash-lite` (avoid `gemini-2.5-flash`, which may return `404` on newer API keys) with exponential retry + fallback models on `503 UNAVAILABLE` or `429`.
- Never log or expose `GEMINI_API_KEY`. Fail clearly with `MissingApiKeyError` if unset.
- **Stage 1 (`analyze_single_image`):** Analyze every uploaded photo independently into `SingleImageObservation` (view type, wall/floor/ceiling materials and colors, fixtures, lights/fans, visible product clusters, confidence, uncertain/occluded notes).
- **Stage 2 (synthesis -> `scene.json`):** Consolidate observations across views into `SynthesizedScene`:
  - Merge repeated observations of the same physical shelf/counter rather than duplicating fixtures.
  - Record inconsistencies (`InconsistencyNote`) because user images may be AI-generated or shot from inconsistent viewpoints.
  - Preserve overall shop layout, aisle geometry, billing counter location, cooler positions, and main color palette from the uploaded photos.
  - Mark `room.is_approximate = True` and document conservative assumptions in `uncertain_details`.

---

## 5. Coordinate System & OBB Collision Geometry (Critical)

1 Blender unit = **1.0 meter**. Do **NOT** break coordinate parity between Python/Blender and Three.js:

| Concept | Blender / `scene.json` (Z-Up) | glTF / Three.js (`export_yup=True`, Y-Up) |
|---|---|---|
| Left / Right | `x` (`-W/2` left wall .. `+W/2` right wall) | `X = x` |
| Front / Back | `y` (`-D/2` storefront entrance .. `+D/2` back wall) | `Z = -y` (`+D/2` entrance .. `-D/2` back) |
| Vertical Height | `z` (`0.0` = top of floor tiles, `+height_m` = ceiling) | `Y = z` |
| Fixture Yaw | `rotation_z_deg` (`0°`: local `-Y` faces storefront) | `rotationYRad = radians(rotation_z_deg)` |

### 2D Oriented Bounding Box (OBB) Inverse Transform
Both `_point_to_obb_distance_2d` in `scene_builder.py` and `FirstPersonController.resolveCollisions` in `firstPersonController.ts` transform world offset `(dx, dz) = (x - centerX, z - centerZ)` into collider-local space using:
```text
lx = dx * cos(rotationYRad) - dz * sin(rotationYRad)
lz = dx * sin(rotationYRad) + dz * cos(rotationYRad)
```
World push-out maps local `(pushLx, pushLz)` back via:
```text
worldPushX =  pushLx * cos(rotationYRad) + pushLz * sin(rotationYRad)
worldPushZ = -pushLx * sin(rotationYRad) + pushLz * cos(rotationYRad)
```
Do not invert the signs on either side independently, and keep `shopLoader.ts` floor-aligned at `y = 0` unless `min.y > 0.25 || min.y < -0.5` so player eye height and colliders stay anchored.

---

## 6. Realistic 3D Shop, Counter & Shopkeeper Generation Rules

### Hard Blender 5.3.1 Technical Constraints
- **No Pillow inside Blender:** Blender 5.3.1's bundled Python does **not** include `PIL` (`Pillow`). All procedural albedo/roughness/normal PNG textures and base64 `64x64` product hotspot thumbnails **MUST** be generated by FastAPI `.venv` Python in `scene_builder.py` and passed via `render_manifest.json`. Never `import PIL` inside `blender/*.py`.
- **Headless CLI Pattern:** Run Blender with `--background --factory-startup --python generate_shop.py -- --manifest <path> --output <path>`.
- **Skinning + Subsurf Modifier Order:** In `shopkeeper_builder.py`, apply any `SUBSURF` modifier (`bpy.ops.object.modifier_apply`) **before** parenting to `ShopkeeperRig` and attaching the `ARMATURE` modifier; otherwise GLB export drops or corrupts bone deformation.
- **GLB Export Flags:** Always export with `export_format="GLB"`, `export_image_format="AUTO"`, `export_texcoords=True`, `export_normals=True`, `export_materials="EXPORT"`, `export_lights=True`, `export_animations=True`, `export_skins=True`, `export_yup=True`, `export_apply=True`.

### Architecture, Furniture & Product Realism (`generate_shop.py`)
- **Room Shell:** Real wall thickness, ceramic tile floor with grout lines & subtle coat reflections, matte painted plaster walls with skirting boards, suspended/grid ceiling with perimeter coves or beams, glass storefront framing, ceiling fans, and recessed LED light panels paired with physical `AREA` lights.
- **Shelving & Racks:** Build black powder-coated vertical slotted uprights, support brackets, base kick-plates, front retaining lips, and beveled laminated wood or painted metal shelf boards—never bare cubes.
- **Refrigerators & Freezers:** Include compressor louvers, dual-pane tinted low-opacity glass (`depthWrite = false` in Three.js), warm lit interior liner, top branding fascia, chrome handles, and wire racks.
- **Grocery Products (`ProductAssetLibrary`):** Reuse shared mesh definitions with UV-mapped printed PBR label textures across contoured shapes (`bottle`, `jerrycan`, `shampoo_bottle`, `dal_pouch`, `pouch`, `packet_stack`, `jar`, `sack`, `can`, `box`, `crate`) arranged neatly with small natural spacing and sparse gaps.
- **Billing Counter (`build_billing_counter`):** Must include overhanging countertop, organizer tray + small bottles + UPI QR standee, **POS computer terminal** (cash drawer, tilted touchscreen facing operator `+Y`, secondary customer readout `-Y`, thermal receipt printer, barcode scanner), **digital weighing scale** (beveled body, brushed steel weighing platter, customer + pole-mounted green LED displays), and an operator chair placed off-center so it does not intersect the standing shopkeeper.

### Realistic Shopkeeper Character (`shopkeeper_builder.py`)
- Place **exactly one** `Shopkeeper` mesh + `ShopkeeperRig` armature behind the detected `billing_counter` (`local +Y` operator side), facing toward customers / storefront (`facing_yaw_deg`).
- In `_compute_shop_metadata` (`scene_builder.py`), automatically flip `rotation_z_deg` by `180°` if a side-wall or back-wall counter points outward into a wall, and nudge slightly inward if operator clearance to the wall is `< 0.34 m`.
- Keep materials non-plastic (`roughness ~ 0.72, coat_weight = 0.0` on skin; woven cotton shirt texture; natural hair with ear clearance; recessed sclera + dark brown iris + blinking upper eyelids `EyeLid_L/R`).
- Never reconstruct the real person's biometric identity from store photos; use a realistic generic shopkeeper with a 180-frame 30fps looping `Idle` animation (breathing, chest/spine sway, subtle head glances, small forearm/hand motion, periodic blinking).

---

## 7. GLB Validation Gate (`glb_validator.py`)

Every job transitioning to `Completed` **must** pass `validate_glb(glb_path, verify_blender_reimport=True, require_shopkeeper=True)`:
- GLB binary header/chunks valid and file size `> 1024` bytes.
- Non-zero meshes, non-zero materials, and embedded textures present.
- `bounding_box_gltf_yup` dimensions within `1.0 m .. 80.0 m`.
- `shopkeeper_count == 1` (`Shopkeeper` node) and `animation_count >= 1`.
- Fresh headless Blender re-import confirms non-zero mesh/material/image counts, valid world bounds, `armatures` (`ShopkeeperRig`), `shopkeepers` (`Shopkeeper`), and `actions` (`Idle`).

---

## 8. Three.js First-Person Viewer & Interactions

- **Default Entry Mode (`Walk Inside (FPP)`):**
  - Spawn at collision-free `shopMetadata.entranceSpawn` (`clearance >= 0.36 m` preferred, player capsule radius `0.27 m`), looking into the shop interior.
  - Desktop controls: Click to engage `PointerLockControls`, `W/A/S/D` or arrows to walk (`2.35 m/s`), `Shift` to sprint (`3.9 m/s`), Mouse to look around, `E` or Click on product/shopkeeper to interact, `Esc` to free cursor.
  - Adjustable eye height (`1.35 m – 1.85 m`, default `1.65 m`), clamped safely below ceiling and above floor.
  - `shopLoader.ts` scales imported Blender `AREA` lights (`clamp(intensity * 0.028, 0.55, 2.1)`) alongside balanced hemisphere/directional fills and `ACESFilmicToneMapping` (`exposure = 0.88`) so white plaster does not blow out.
- **Collision & Boundaries:** `FirstPersonController` resolves circle-vs-OBB collisions across up to 3 solver passes per frame with axis-separated wall sliding against all solid fixtures (`wall_*`, `wall_shelf`, `central_rack`, `billing_counter`, `refrigerator`, `freezer`, `display_stand`, `crate_stack`, `shopkeeper`) while allowing customers to walk freely under `ceiling_light`, `ceiling_fan`, and `ac_unit`.
- **Interactions:**
  - `InteractionManager` raycasts forward (`<= 4.2 m`), stops at opaque walls/shelves/counters, applies a temporary cloned emissive highlight to the hovered product mesh only, and displays a product card with image thumbnail, category, shelf name, description, and `"Price not listed in store photos — ask the shopkeeper at the counter."` when `price === null`.
  - Within `interactionRadiusM` (`2.4 m`) of the shopkeeper/counter, displays the prompt to press `E` and opens a predefined Q&A dialog grounded in `scene.json` categories and amenities.
- **Inspect & Mobile Modes:** Keep `3D Orbit`, `Cutaway` ceiling toggle (in Orbit mode), `Entrance`/`Reset`, `Fullscreen`, `Download GLB`, and toggleable `Touch Pad` (`VirtualJoystick` + touch-drag look + contextual `Inspect Product` / `Talk to Shopkeeper` button).

---

## 9. Setup, Verification & Testing Commands (Windows PowerShell)

All paths below are relative to `ImmersiveIndia/`:

### Run Automated Component Checks
1. **Python Pipeline, Blender Generation, Validator & Multi-Shop Isolation Tests:**
   ```powershell
   cd reconstruction-service
   .\.venv\Scripts\python.exe -m pytest -v
   ```
2. **Backend Build (.NET 10):**
   ```powershell
   cd backend\ImmersiveIndia.Api
   dotnet build
   # Use `dotnet build -c Release --nologo` if Debug output is locked by a running API instance
   ```
3. **Frontend TypeScript Check & Production Bundle:**
   ```powershell
   cd frontend\photo-to-3d
   npm run build
   ```

### Run Services Locally (3 Terminals)
```powershell
# Terminal 1 — FastAPI Reconstruction Service (:8000)
cd reconstruction-service; .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — ASP.NET Core Web API (:5054)
cd backend\ImmersiveIndia.Api; dotnet run

# Terminal 3 — Vite + React + Three.js (:5173)
cd frontend\photo-to-3d; npm run dev
```

### Mandatory Acceptance Checklist Before Claiming Done
When modifying 3D generation, character rigging, metadata, collision physics, or the viewer, verify all 10 criteria and report only directly observed results:
1. Upload shop photographs (optional `shopId`) and generate a shop-specific GLB via `scene.json` + Blender.
2. Confirm `validate_glb` reports `valid: true`, `shopkeeper_count == 1`, `animation_count >= 1`, and Blender re-import passes.
3. Open the shop in the browser and enter **Walk Inside (FPP)** at entrance height (`~1.65 m`).
4. Walk smoothly down every open aisle toward left/right shelves, coolers, and counter.
5. Verify sliding collisions prevent passing through walls, shelves, racks, refrigerators, counter, shopkeeper, floor, or ceiling.
6. Walk within `2.4 m` of the counter, verify the `"Press E to talk"` prompt triggers, and open the shopkeeper dialog.
7. Target/click a shelf product and verify the subtle highlight + product card render without fabricated prices.
8. Generate a second shop with a different layout/counter orientation (e.g., front-left counter) in its own `storage/shops/{shopId}/` folder.
9. Confirm the second shop has its own `shop.glb`, `shop-metadata.json`, inward-facing shopkeeper coordinates, colliders, and never loads the first shop's model.
10. Inspect EEVEE or live Three.js renders from multiple viewing angles (entrance aisle, counter front/side close-up, back aisle) to catch geometry intersections, backward counters, blown-out lighting, or floating objects.
