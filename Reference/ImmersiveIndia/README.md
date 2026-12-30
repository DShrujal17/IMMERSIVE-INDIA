# Immersive India — Photo to 3D

A focused interactive web application that converts multiple images of a shop into an isolated, realistic First-Person virtual 3D grocery shop with an animated shopkeeper.

**Core workflow:**
Upload multiple images of a shop → Gemini Vision analyzes each view & synthesizes `scene.json` → Blender 5.3.1 procedurally builds the textured 3D shop, billing counter equipment (POS + digital weighing scale), and a rigged idle-animated shopkeeper → GLB validation verifies geometry, embedded textures, shopkeeper rig/animation, bounding box, and Blender re-import → Three.js `GLTFLoader` + `PointerLockControls` lets customers walk inside the shop in First-Person Perspective (FPP), inspect products, and talk to the shopkeeper.

---

## Project Structure

```text
ImmersiveIndia/
├── backend/
│   └── ImmersiveIndia.Api/        # ASP.NET Core (.NET 10) Web API & background job worker
├── frontend/
│   ├── photo-to-3d/               # React + TypeScript + Vite + Three.js (FPP Walk & Orbit) UI
│   │   └── src/viewer/            # Modular GLTFLoader, PointerLockControls + OBB collision, Raycaster
│   ├── reconstruction-service/
│   ├── app/
│   │   ├── main.py                # FastAPI orchestration service
│   │   ├── image_analyzer.py      # Two-stage Gemini Vision analyzer -> scene.json
│   │   ├── scene_builder.py       # Scene normalization, shop-metadata/colliders, textures, Blender runner
│   │   └── glb_validator.py       # Binary GLB, texture, shopkeeper rig/animation & Blender re-import checks
│   ├── blender/
│   │   ├── generate_shop.py       # Blender 5.3.1 procedural 3D shop, POS/scale counter & GLB export
│   │   └── shopkeeper_builder.py  # Rigged idle-animated Indian shopkeeper character generator
│   └── requirements.txt
├── storage/
│   └── shops/                     # Per-shop isolated generations: {shopId}/generations/{jobId}/{input,analysis,output/{shop.glb,shop-metadata.json}}
└── README.md
```

---

## Prerequisites (Windows)

- **.NET SDK 10 / 11** (with ASP.NET Core 10.0 runtime)
- **Python 3.11+** (tested with Python 3.15)
- **Node.js 20+** and **npm**
- **Blender 5.3.1** installed at `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (or configured via `BLENDER_EXECUTABLE`)
- **Gemini API Key** from Google AI Studio (`GEMINI_API_KEY`)

No NVIDIA CUDA GPU or local VGGT installation is required.

---

## Setup & Configuration (Windows PowerShell)

### 1. Python Reconstruction Service

```powershell
cd "ImmersiveIndia\reconstruction-service"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Edit `ImmersiveIndia\reconstruction-service\.env` and set your Gemini API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
BLENDER_EXECUTABLE=C:\Program Files\Blender Foundation\Blender 5.3\blender.exe
```

Start the FastAPI service:

```powershell
cd "ImmersiveIndia\reconstruction-service"
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

Verify readiness: open `http://127.0.0.1:8000/health` (check `blenderAvailable: true` and `geminiConfigured: true`).

---

### 2. ASP.NET Core Web API (.NET 10)

In a second PowerShell terminal:

```powershell
cd "ImmersiveIndia\backend\ImmersiveIndia.Api"
dotnet run
```

The API listens on `http://localhost:5054`.

#### Implemented Endpoints
- `POST /api/generation/upload` — Upload multiple shop images (JPG, JPEG, PNG, WebP; configurable minimum of 3 images, 6–10 varied views recommended) and receive a `jobId`.
- `POST /api/generation/{jobId}/start` — Enqueue background Gemini Vision + Blender 3D generation without blocking HTTP requests.
- `GET /api/generation/{jobId}/status` — Poll live status (`Uploaded`, `Analyzing`, `BuildingScene`, `Exporting`, `Validating`, `Completed`, `Failed`) and progress percentage.
- `GET /api/generation/{jobId}/model` — Download the validated `.glb` binary file.
- `GET /api/generation/{jobId}/preview` — Retrieve model URL, validation report, and `scene.json` analysis summary.

Upload validation limits and service URLs are configurable in `ImmersiveIndia\backend\ImmersiveIndia.Api\appsettings.json`.

---

### 3. React + Three.js Frontend

In a third PowerShell terminal:

```powershell
cd "ImmersiveIndia\frontend\photo-to-3d"
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser.

---

## Running Component Tests

### Python Reconstruction & Blender GLB Pipeline Tests

```powershell
cd "ImmersiveIndia\reconstruction-service"
.\.venv\Scripts\pytest.exe -v
```

### .NET Backend Build

```powershell
cd "ImmersiveIndia\backend\ImmersiveIndia.Api"
dotnet build
```

### Frontend Typecheck & Production Build

```powershell
cd "ImmersiveIndia\frontend\photo-to-3d"
npm run build
```
