"""Analyze shop photos and generate a 3D shop GLB + scene metadata using Reference/ImmersiveIndia pipeline."""

from __future__ import annotations

import base64
import logging
import os
import tempfile
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from app.glb_validator import GlbValidationError, validate_glb
from app.image_analyzer import GeminiVisionAnalyzer, ImageAnalysisError, MissingApiKeyError
from app.scene_builder import BlenderNotFoundError, SceneBuildError, build_glb_from_scene

logger = logging.getLogger(__name__)


def _extract_palette_hex(images_bytes: list[bytes]) -> tuple[str, str, str]:
    """Extract dominant wall, accent, and floor hex colors from uploaded photos."""
    samples: list[np.ndarray] = []
    for raw in images_bytes:
        with Image.open(BytesIO(raw)) as img:
            rgb = img.convert("RGB").resize((64, 64))
            samples.append(np.asarray(rgb, dtype=np.float32))

    if not samples:
        return ("#EDE6D8", "#6B4423", "#CFC7B8")

    stacked = np.concatenate([s.reshape(-1, 3) for s in samples], axis=0)
    mean_rgb = np.clip(stacked.mean(axis=0), 40, 230)
    wall = np.clip(mean_rgb * 0.4 + np.array([140, 134, 124]), 90, 235).astype(int)
    accent = np.clip(mean_rgb * 0.65, 45, 180).astype(int)
    floor = np.clip(mean_rgb * 0.3 + np.array([132, 125, 115]), 80, 220).astype(int)

    def to_hex(arr: np.ndarray) -> str:
        return f"#{arr[0]:02X}{arr[1]:02X}{arr[2]:02X}"

    return (to_hex(wall), to_hex(accent), to_hex(floor))


def _build_fallback_scene_dict(shop_name: str, images_bytes: list[bytes]) -> dict:
    """Build a valid scene.json layout when GEMINI_API_KEY is not configured."""
    wall_hex, accent_hex, floor_hex = _extract_palette_hex(images_bytes)
    return {
        "shop_name": shop_name,
        "room_summary": {
            "width_m": 8.0,
            "depth_m": 9.0,
            "height_m": 3.2,
            "wall_color_hex": wall_hex,
            "floor_color_hex": floor_hex,
            "ceiling_color_hex": "#F4F1EA",
            "floor_material": "tile",
        },
        "fixtures": [
            {
                "id": "wall_shelf_left",
                "category": "wall_shelf",
                "label": "Left Wall Grocery Shelf",
                "relative_position": "left wall",
                "width_m": 0.6,
                "depth_m": 4.2,
                "height_m": 2.2,
                "x_m": -3.5,
                "y_m": 0.0,
                "rotation_deg": 90.0,
                "material": "laminate_wood",
                "primary_color_hex": accent_hex,
                "secondary_color_hex": "#D9CBB8",
                "shelf_levels": 4,
                "confidence": 0.85,
            },
            {
                "id": "wall_shelf_back",
                "category": "wall_shelf",
                "label": "Back Wall Main Shelf",
                "relative_position": "back wall",
                "width_m": 5.0,
                "depth_m": 0.6,
                "height_m": 2.2,
                "x_m": 0.0,
                "y_m": 3.8,
                "rotation_deg": 0.0,
                "material": "laminate_wood",
                "primary_color_hex": accent_hex,
                "secondary_color_hex": "#D9CBB8",
                "shelf_levels": 4,
                "confidence": 0.85,
            },
            {
                "id": "central_rack_1",
                "category": "central_rack",
                "label": "Center Display Rack",
                "relative_position": "center aisle",
                "width_m": 2.4,
                "depth_m": 0.8,
                "height_m": 1.6,
                "x_m": 0.8,
                "y_m": 0.2,
                "rotation_deg": 0.0,
                "material": "painted_metal",
                "primary_color_hex": accent_hex,
                "secondary_color_hex": "#E5E7EB",
                "shelf_levels": 3,
                "confidence": 0.85,
            },
            {
                "id": "billing_counter_1",
                "category": "billing_counter",
                "label": "Billing Counter",
                "relative_position": "front left",
                "width_m": 2.2,
                "depth_m": 0.8,
                "height_m": 1.0,
                "x_m": -2.2,
                "y_m": -2.4,
                "rotation_deg": 0.0,
                "material": "wood",
                "primary_color_hex": "#4A3222",
                "secondary_color_hex": "#D1BFA7",
                "shelf_levels": 0,
                "confidence": 0.9,
            },
        ],
        "product_clusters": [
            {"category": "dal_pulses", "shape": "dal_pouch", "dominant_colors_hex": ["#D97706", "#F59E0B"], "location_hint": "back wall", "confidence": 0.8},
            {"category": "snacks_chips", "shape": "packet_stack", "dominant_colors_hex": ["#DC2626", "#FBBF24"], "location_hint": "center aisle", "confidence": 0.8},
            {"category": "cooking_oil", "shape": "bottle", "dominant_colors_hex": ["#F59E0B", "#FEF3C7"], "location_hint": "left wall", "confidence": 0.8},
        ],
        "lights_and_fans": [
            {"kind": "ceiling_light", "description": "Warm LED ceiling panel", "relative_position": "center ceiling", "color_hex": "#FFFBEB", "confidence": 0.9},
        ],
        "repeated_observations": [],
        "inconsistencies": [],
        "uncertain_details": [],
    }


def _enrich_metadata_for_platform(shop_name: str, shop_metadata: dict) -> dict:
    """Ensure metadata always includes platform-required spawnPoint, counterPosition, and placeholders."""
    hotspots = shop_metadata.get("hotspots") or []
    placeholders = []
    for idx, hs in enumerate(hotspots[:12], start=1):
        pos = hs.get("position") or [0.0, 1.35, -3.2]
        if isinstance(pos, dict):
            pos_list = [float(pos.get("x", 0.0)), float(pos.get("y", 1.35)), float(pos.get("z", -3.2))]
        else:
            pos_list = list(pos)
        placeholders.append({
            "slotId": hs.get("id") or f"slot-{idx}",
            "shelfId": hs.get("fixtureId") or "Shelf",
            "position": pos_list,
            "rotation": [0, 0, 0],
            "scale": [0.35, 0.4, 0.3],
            "pickupPosition": [pos_list[0], 0.0, round(pos_list[2] + 0.85, 3)],
        })

    if not placeholders:
        placeholders = [
            {"slotId": "slot-1", "shelfId": "BackShelf_1", "position": [-2.2, 1.35, -3.2], "rotation": [0, 0, 0], "scale": [0.35, 0.4, 0.3], "pickupPosition": [-2.2, 0.0, -2.3]},
            {"slotId": "slot-2", "shelfId": "BackShelf_1", "position": [0.0, 1.35, -3.2], "rotation": [0, 0, 0], "scale": [0.35, 0.4, 0.3], "pickupPosition": [0.0, 0.0, -2.3]},
            {"slotId": "slot-3", "shelfId": "BackShelf_1", "position": [2.2, 1.35, -3.2], "rotation": [0, 0, 0], "scale": [0.35, 0.4, 0.3], "pickupPosition": [2.2, 0.0, -2.3]},
        ]

    return {
        **shop_metadata,
        "shopName": shop_name,
        "format": "glb",
        "units": "meters",
        "spawnPoint": shop_metadata.get("spawnPoint") or [0.0, 1.6, 3.2],
        "counterPosition": shop_metadata.get("counterPosition") or [-2.2, 0.0, 2.4],
        "placeholders": placeholders,
    }


def reconstruct_shop(shop_name: str, images_bytes: list[bytes]) -> tuple[bytes, dict, str]:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        input_dir = tmp_dir / "inputs"
        analysis_dir = tmp_dir / "analysis"
        output_dir = tmp_dir / "output"
        input_dir.mkdir(parents=True, exist_ok=True)
        analysis_dir.mkdir(parents=True, exist_ok=True)
        output_dir.mkdir(parents=True, exist_ok=True)

        image_paths: list[Path] = []
        for idx, raw in enumerate(images_bytes, start=1):
            img_path = input_dir / f"photo_{idx}.jpg"
            img_path.write_bytes(raw)
            image_paths.append(img_path)

        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        used_gemini = False
        if api_key and "your_" not in api_key.lower():
            try:
                analyzer = GeminiVisionAnalyzer()
                scene_dict = analyzer.analyze_shop(image_paths=image_paths, output_dir=analysis_dir)
                used_gemini = True
            except (MissingApiKeyError, ImageAnalysisError) as exc:
                logger.warning("Gemini Vision analysis failed, using photo-palette fallback: %s", exc)
                scene_dict = _build_fallback_scene_dict(shop_name, images_bytes)
        else:
            scene_dict = _build_fallback_scene_dict(shop_name, images_bytes)

        glb_path, _normalized, shop_metadata = build_glb_from_scene(
            scene_json=scene_dict,
            output_dir=output_dir,
            analysis_dir=analysis_dir,
            shop_id=shop_name.lower().replace(" ", "-")[:32] or "shop",
            job_id="reconstruct",
        )

        try:
            validate_glb(glb_path, verify_blender_reimport=True, require_shopkeeper=False)
        except GlbValidationError as exc:
            logger.warning("GLB validation warning: %s", exc)

        engine = "gemini-vision-blender" if used_gemini else "blender-procedural"
        enriched = _enrich_metadata_for_platform(shop_name, shop_metadata)
        return glb_path.read_bytes(), enriched, engine


def encode_glb_response(shop_name: str, images_bytes: list[bytes]) -> dict:
    try:
        glb_bytes, metadata, engine = reconstruct_shop(shop_name, images_bytes)
    except (BlenderNotFoundError, SceneBuildError) as exc:
        raise RuntimeError(f"Blender 3D generation failed: {exc}") from exc

    return {
        "engine": engine,
        "glbBase64": base64.b64encode(glb_bytes).decode("ascii"),
        "sizeBytes": len(glb_bytes),
        "metadata": metadata,
    }
