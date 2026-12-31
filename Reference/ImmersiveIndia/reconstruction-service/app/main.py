"""FastAPI service orchestrating Gemini Vision analysis, Blender 3D generation, shop metadata, and GLB validation."""

from __future__ import annotations

import logging
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, HTTPException
from pydantic import BaseModel, Field

from app.glb_validator import GlbValidationError, validate_glb
from app.image_analyzer import GeminiVisionAnalyzer, ImageAnalysisError, MissingApiKeyError
from app.scene_builder import BlenderNotFoundError, SceneBuildError, build_glb_from_scene, find_blender_executable

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("immersive-india-reconstruction")

_SERVICE_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_SERVICE_ROOT / ".env", override=False)

JobStatusName = Literal[
    "Uploaded",
    "Analyzing",
    "BuildingScene",
    "Exporting",
    "Validating",
    "Completed",
    "Failed",
]


class ReconstructRequest(BaseModel):
    job_id: str = Field(..., min_length=1, max_length=128)
    shop_id: str | None = Field(default=None, max_length=64)
    image_paths: list[str] = Field(..., min_length=1)
    analysis_dir: str | None = Field(default=None)
    output_dir: str = Field(..., min_length=1)


class ValidateGlbRequest(BaseModel):
    glb_path: str = Field(..., min_length=1)
    verify_blender_reimport: bool = True
    require_shopkeeper: bool = False


class JobState(BaseModel):
    job_id: str
    shop_id: str | None = None
    status: JobStatusName
    progress: int = Field(ge=0, le=100)
    message: str
    error: str | None = None
    updated_at_utc: str
    model_path: str | None = None
    scene_json_path: str | None = None
    shop_metadata_path: str | None = None
    scene_summary: dict | None = None
    shop_metadata: dict | None = None
    validation: dict | None = None


class JobStore:
    """Thread-safe in-memory + per-job JSON state store."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, JobState] = {}

    def update(
        self,
        job_id: str,
        output_dir: Path,
        status: JobStatusName,
        progress: int,
        message: str,
        shop_id: str | None = None,
        error: str | None = None,
        model_path: str | None = None,
        scene_json_path: str | None = None,
        shop_metadata_path: str | None = None,
        scene_summary: dict | None = None,
        shop_metadata: dict | None = None,
        validation: dict | None = None,
    ) -> JobState:
        with self._lock:
            existing = self._jobs.get(job_id)
            state = JobState(
                job_id=job_id,
                shop_id=shop_id if shop_id is not None else (existing.shop_id if existing else None),
                status=status,
                progress=progress,
                message=message,
                error=error,
                updated_at_utc=datetime.now(timezone.utc).isoformat(),
                model_path=model_path if model_path is not None else (existing.model_path if existing else None),
                scene_json_path=scene_json_path if scene_json_path is not None else (existing.scene_json_path if existing else None),
                shop_metadata_path=shop_metadata_path if shop_metadata_path is not None else (existing.shop_metadata_path if existing else None),
                scene_summary=scene_summary if scene_summary is not None else (existing.scene_summary if existing else None),
                shop_metadata=shop_metadata if shop_metadata is not None else (existing.shop_metadata if existing else None),
                validation=validation if validation is not None else (existing.validation if existing else None),
            )
            self._jobs[job_id] = state
            status_file = output_dir / "reconstruction_status.json"
            output_dir.mkdir(parents=True, exist_ok=True)
            status_file.write_text(state.model_dump_json(indent=2), encoding="utf-8")
            return state

    def get(self, job_id: str) -> JobState | None:
        with self._lock:
            return self._jobs.get(job_id)


_job_store = JobStore()

app = FastAPI(
    title="Immersive India — Photo to 3D Reconstruction Service",
    version="2.0.0",
)


def _summarize_scene(scene_dict: dict) -> dict:
    room = scene_dict.get("room", {})
    objects = scene_dict.get("objects", [])
    category_counts: dict[str, int] = {}
    for obj in objects:
        cat = obj.get("category", "other")
        category_counts[cat] = category_counts.get(cat, 0) + 1

    return {
        "shopNameOrType": scene_dict.get("shop_name_or_type"),
        "shopSummary": scene_dict.get("shop_summary"),
        "approximateRoomDimensionsM": {
            "width": room.get("width_m"),
            "depth": room.get("depth_m"),
            "height": room.get("height_m"),
            "isApproximate": True,
            "confidence": room.get("dimensions_confidence"),
            "estimationBasis": room.get("estimation_basis"),
        },
        "objectCount": len(objects),
        "categoryCounts": category_counts,
        "repeatedObservationsCount": len(scene_dict.get("repeated_observations") or []),
        "inconsistencies": scene_dict.get("inconsistencies") or [],
        "uncertainDetails": scene_dict.get("uncertain_details") or [],
    }


def _run_pipeline(
    job_id: str,
    shop_id: str,
    image_paths: list[Path],
    analysis_dir: Path,
    output_dir: Path,
) -> None:
    """Execute Gemini Vision -> scene.json -> Blender GLB (with shopkeeper) -> metadata -> validation."""
    try:
        _job_store.update(
            job_id,
            output_dir,
            status="Analyzing",
            progress=10,
            message="Initializing Gemini Vision image analyzer...",
            shop_id=shop_id,
        )

        analyzer = GeminiVisionAnalyzer()
        scene_dict = analyzer.analyze_shop(
            image_paths=image_paths,
            output_dir=analysis_dir,
            progress_cb=lambda pct, msg: _job_store.update(
                job_id,
                output_dir,
                status="Analyzing",
                progress=pct,
                message=msg,
                shop_id=shop_id,
            ),
        )

        scene_json_path = str(analysis_dir / "scene.json")
        scene_summary = _summarize_scene(scene_dict)

        _job_store.update(
            job_id,
            output_dir,
            status="BuildingScene",
            progress=40,
            message="Building shop-specific 3D interior, shopkeeper, and collision layout...",
            shop_id=shop_id,
            scene_json_path=scene_json_path,
            scene_summary=scene_summary,
        )

        glb_path, _normalized_scene, shop_metadata = build_glb_from_scene(
            scene_json=scene_dict,
            output_dir=output_dir,
            analysis_dir=analysis_dir,
            shop_id=shop_id,
            job_id=job_id,
            progress_cb=lambda stage, pct, msg: _job_store.update(
                job_id,
                output_dir,
                status=stage,  # type: ignore[arg-type]
                progress=pct,
                message=msg,
                shop_id=shop_id,
            ),
        )

        _job_store.update(
            job_id,
            output_dir,
            status="Validating",
            progress=90,
            message="Validating GLB structure, textures, shopkeeper rig/animation, bounds, and Blender re-import...",
            shop_id=shop_id,
        )

        validation_report = validate_glb(glb_path, verify_blender_reimport=True, require_shopkeeper=True)
        shop_metadata_path = str(output_dir / "shop-metadata.json")

        _job_store.update(
            job_id,
            output_dir,
            status="Completed",
            progress=100,
            message="Interactive 3D shop and shopkeeper generated and validated successfully.",
            shop_id=shop_id,
            model_path=str(glb_path),
            scene_json_path=scene_json_path,
            shop_metadata_path=shop_metadata_path,
            scene_summary=scene_summary,
            shop_metadata=shop_metadata,
            validation=validation_report,
        )
    except (MissingApiKeyError, ImageAnalysisError, BlenderNotFoundError, SceneBuildError, GlbValidationError) as exc:
        logger.exception("Reconstruction failed for job %s", job_id)
        _job_store.update(
            job_id,
            output_dir,
            status="Failed",
            progress=0,
            message="3D reconstruction failed.",
            shop_id=shop_id,
            error=str(exc),
        )
    except Exception as exc:
        logger.exception("Unexpected error during reconstruction for job %s", job_id)
        _job_store.update(
            job_id,
            output_dir,
            status="Failed",
            progress=0,
            message="Unexpected error during 3D reconstruction.",
            shop_id=shop_id,
            error=str(exc),
        )


@app.get("/health")
def health() -> dict:
    """Readiness check verifying Blender availability and Gemini API key presence."""
    load_dotenv(_SERVICE_ROOT / ".env", override=True)
    blender_ok = False
    blender_path = None
    blender_error = None
    try:
        blender_path = str(find_blender_executable())
        blender_ok = True
    except BlenderNotFoundError as exc:
        blender_error = str(exc)

    api_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    gemini_configured = bool(api_key and api_key != "your_gemini_api_key_here")

    return {
        "status": "ok" if blender_ok else "degraded",
        "blenderAvailable": blender_ok,
        "blenderPath": blender_path,
        "blenderError": blender_error,
        "geminiConfigured": gemini_configured,
        "geminiModel": os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    }


@app.post("/api/reconstruct", status_code=202)
def start_reconstruction(req: ReconstructRequest, background_tasks: BackgroundTasks) -> JobState:
    """Start asynchronous photo-to-3D reconstruction for a shop generation job."""
    resolved_images: list[Path] = []
    for raw_path in req.image_paths:
        p = Path(raw_path).resolve()
        if not p.is_file():
            raise HTTPException(status_code=400, detail=f"Image file not found: {raw_path}")
        resolved_images.append(p)

    output_dir = Path(req.output_dir).resolve()
    analysis_dir = Path(req.analysis_dir).resolve() if req.analysis_dir else output_dir
    output_dir.mkdir(parents=True, exist_ok=True)
    analysis_dir.mkdir(parents=True, exist_ok=True)
    shop_id = req.shop_id or req.job_id

    initial_state = _job_store.update(
        req.job_id,
        output_dir,
        status="Analyzing",
        progress=5,
        message="Reconstruction job queued.",
        shop_id=shop_id,
        error=None,
    )
    background_tasks.add_task(_run_pipeline, req.job_id, shop_id, resolved_images, analysis_dir, output_dir)
    return initial_state


@app.get("/api/reconstruct/{job_id}/status")
def get_reconstruction_status(job_id: str) -> JobState:
    """Poll current reconstruction progress and metadata for job_id."""
    state = _job_store.get(job_id)
    if state is None:
        raise HTTPException(status_code=404, detail=f"Reconstruction job '{job_id}' not found.")
    return state


@app.post("/api/validate")
def validate_existing_glb(req: ValidateGlbRequest) -> dict:
    """Validate an existing GLB file directly."""
    try:
        return validate_glb(
            Path(req.glb_path).resolve(),
            verify_blender_reimport=req.verify_blender_reimport,
            require_shopkeeper=req.require_shopkeeper,
        )
    except GlbValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
