"""Modular Gemini Vision shop analyzer for procedural 3D reconstruction.

Pipeline:
1. Analyze every uploaded shop image individually (supports JPG/JPEG/PNG/WebP).
2. Compare observations across all views to consolidate repeated objects,
   flag inconsistencies (including AI-generated perspective differences),
   record source-image references and confidence scores, and identify missing
   or uncertain details.
3. Produce a structured ``scene.json`` without fabricating exact metric claims.
"""

from __future__ import annotations

import json
import logging
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Callable, Literal, Protocol

from dotenv import load_dotenv
from google import genai
from google.genai import types
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

logger = logging.getLogger(__name__)

# Load .env from reconstruction-service root if present without overriding shell env
_SERVICE_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_SERVICE_ROOT / ".env", override=False)

ALLOWED_CATEGORIES = Literal[
    "wall_shelf",
    "central_rack",
    "billing_counter",
    "refrigerator",
    "freezer",
    "ceiling_light",
    "ceiling_fan",
    "ac_unit",
    "display_stand",
    "signboard",
    "crate_stack",
    "entrance_door",
]


class MissingApiKeyError(RuntimeError):
    """Raised when GEMINI_API_KEY is missing or left as a placeholder."""


class ImageAnalysisError(RuntimeError):
    """Raised when Gemini Vision analysis fails or returns unusable output."""


# ---------------------------------------------------------------------------
# Stage 1 schema: single-image observation
# ---------------------------------------------------------------------------


class SingleImageFixture(BaseModel):
    category: ALLOWED_CATEGORIES
    label: str = Field(description="Short descriptive name such as 'Left wall snack shelves'")
    relative_position: str = Field(
        description="Relative position in the view, e.g. 'left wall foreground', 'center aisle', 'back right corner'"
    )
    approx_size_impression: str = Field(
        description="Qualitative size impression relative to room (e.g. 'tall full-height unit', 'medium waist-high counter')"
    )
    material: str = Field(description="Primary material such as painted_metal, wood, laminate_wood, glass_and_metal, plastic")
    primary_color_hex: str = Field(description="Hex color like #E5E7EB")
    secondary_color_hex: str = Field(description="Hex color like #1E3A8A")
    shelf_levels: int = Field(ge=0, le=8, description="Number of visible tiers/shelves, 0 if not shelved")
    visible_products_summary: str = Field(
        description="Products visible on/inside this fixture, packaging styles, and colors"
    )
    confidence: float = Field(ge=0.0, le=1.0)
    notes: str = Field(default="")


class SingleImageLightOrFan(BaseModel):
    kind: Literal["ceiling_light", "ceiling_fan", "ac_unit"]
    description: str
    relative_position: str
    color_hex: str
    confidence: float = Field(ge=0.0, le=1.0)


PRODUCT_SHAPES = Literal[
    "bottle",
    "can",
    "box",
    "pouch",
    "dal_pouch",
    "packet_stack",
    "jar",
    "sack",
    "crate",
    "jerrycan",
    "shampoo_bottle",
]


class SingleImageProductCluster(BaseModel):
    category: str = Field(
        description="e.g. cooking_oil, rice_bag, wheat_flour, dal_pulses, snacks_chips, biscuits, spice_jars, shampoo_detergent, soft_drinks"
    )
    shape: PRODUCT_SHAPES
    dominant_colors_hex: list[str]
    location_hint: str
    confidence: float = Field(ge=0.0, le=1.0)


class SingleImageObservation(BaseModel):
    image_name: str
    view_type: str = Field(
        description="e.g. wide_interior, entrance_view, counter_closeup, left_aisle, right_aisle, back_wall, cooler_zone"
    )
    camera_orientation_hint: str = Field(
        description="Where the camera appears to be looking relative to the shop entrance/back"
    )
    walls_summary: str
    walls_color_hex: str
    walls_material: str
    floor_summary: str
    floor_color_hex: str
    floor_material: str
    ceiling_summary: str
    ceiling_color_hex: str
    ceiling_material: str
    fixtures: list[SingleImageFixture]
    lights_and_fans: list[SingleImageLightOrFan]
    visible_products: list[SingleImageProductCluster]
    overall_confidence: float = Field(ge=0.0, le=1.0)
    uncertain_or_occluded: list[str]


# ---------------------------------------------------------------------------
# Stage 2 schema: unified scene.json synthesized across all images
# ---------------------------------------------------------------------------


class WallSpec(BaseModel):
    side: Literal["back", "front", "left", "right"]
    material: str = Field(description="e.g. painted_plaster, ceramic_tile, brick, wood_panel, glass_storefront")
    color_hex: str
    secondary_color_hex: str
    has_entrance: bool
    entrance_width_m: float = Field(ge=0.0, le=8.0)
    entrance_offset_x_m: float = Field(ge=-6.0, le=6.0)
    has_window: bool
    source_images: list[str]
    confidence: float = Field(ge=0.0, le=1.0)


class FloorSpec(BaseModel):
    material: str = Field(description="e.g. ceramic_tiles, concrete, terrazzo, vinyl, wood")
    color_hex: str
    secondary_color_hex: str
    pattern: Literal["tiles", "concrete", "wood", "terrazzo", "plain"]
    tile_size_m: float = Field(ge=0.2, le=1.5)
    source_images: list[str]
    confidence: float = Field(ge=0.0, le=1.0)


class CeilingSpec(BaseModel):
    material: str = Field(description="e.g. painted_plaster, acoustic_grid, concrete, wood_slats")
    color_hex: str
    has_grid_or_beams: bool
    source_images: list[str]
    confidence: float = Field(ge=0.0, le=1.0)


class RoomSpec(BaseModel):
    width_m: float = Field(
        ge=3.0,
        le=18.0,
        description="Approximate shop interior width along X axis (left to right) in meters",
    )
    depth_m: float = Field(
        ge=3.0,
        le=20.0,
        description="Approximate shop interior depth along Y axis (front entrance -Y to back wall +Y) in meters",
    )
    height_m: float = Field(
        ge=2.4,
        le=5.5,
        description="Approximate ceiling height along Z axis in meters",
    )
    dimensions_confidence: float = Field(ge=0.0, le=1.0)
    estimation_basis: str = Field(
        description="Visual cues used to estimate rough proportions (e.g., shelving bays, door frame, tile grid); never claim exact measured precision"
    )
    walls: list[WallSpec]
    floor: FloorSpec
    ceiling: CeilingSpec


class ProductGroupSpec(BaseModel):
    category: str = Field(
        description="e.g. cooking_oil, rice_bag, wheat_flour, dal_pulses, snack_packets, biscuit_packets, spice_jars, shampoo_bottles, detergent, beverage_bottles"
    )
    shape: PRODUCT_SHAPES
    colors_hex: list[str]
    density: Literal["sparse", "medium", "dense"]
    approx_count: int = Field(ge=1, le=80)


class SceneObjectSpec(BaseModel):
    id: str = Field(description="Unique snake_case identifier such as left_wall_shelf_1")
    category: ALLOWED_CATEGORIES
    name: str
    description: str
    x_m: float = Field(description="Approximate center X coordinate in meters relative to room center (left -X, right +X)")
    y_m: float = Field(description="Approximate center Y coordinate in meters relative to room center (front entrance -Y, back +Y)")
    z_m: float = Field(description="Base Z coordinate in meters (0.0 for floor objects, near ceiling height for ceiling fixtures)")
    rotation_z_deg: float = Field(
        description="Facing yaw in degrees around +Z: 0=faces front (-Y), 90=faces right (+X), 180=faces back (+Y), 270=faces left (-X)"
    )
    width_m: float = Field(ge=0.15, le=12.0, description="Approximate fixture width along its local X axis in meters")
    depth_m: float = Field(ge=0.1, le=6.0, description="Approximate fixture depth along its local Y axis in meters")
    height_m: float = Field(ge=0.05, le=4.0, description="Approximate fixture height along Z axis in meters")
    material: str = Field(
        description="painted_metal, wood, laminate_wood, glass_and_metal, plastic, stainless_steel, or acrylic"
    )
    shelf_style: Literal["open_wall_bracket", "closed_back_unit", "double_sided_gondola", "standard"] = Field(
        default="open_wall_bracket",
        description="open_wall_bracket when shelves mount on vertical wall channels with room wall visible behind; closed_back_unit when shelves have a solid backing panel; double_sided_gondola for center racks; standard for counters/fridges/lights/fans"
    )
    primary_color_hex: str
    secondary_color_hex: str
    accent_color_hex: str
    shelf_levels: int = Field(ge=0, le=8)
    has_glass_front: bool
    door_count: int = Field(ge=0, le=4)
    products: list[ProductGroupSpec]
    source_images: list[str]
    confidence: float = Field(ge=0.0, le=1.0)
    notes: str = Field(default="")


class RepeatedObservation(BaseModel):
    object_id: str
    matched_images: list[str]
    reasoning: str


class InconsistencyNote(BaseModel):
    description: str
    affected_images: list[str]
    resolution: str


class SynthesizedScene(BaseModel):
    shop_name_or_type: str
    shop_summary: str
    room: RoomSpec
    objects: list[SceneObjectSpec]
    repeated_observations: list[RepeatedObservation]
    inconsistencies: list[InconsistencyNote]
    uncertain_details: list[str]


class SceneAnalyzerProvider(Protocol):
    """Modular provider contract so VGGT or cloud providers can be added later."""

    def analyze_shop(
        self,
        image_paths: list[Path],
        output_dir: Path,
        progress_cb: Callable[[int, str], None] | None = None,
    ) -> dict:
        ...


_HEX_RE = re.compile(r"^#?[0-9a-fA-F]{6}$")


def normalize_hex(value: str | None, default: str = "#D1D5DB") -> str:
    """Normalize a color string to uppercase #RRGGBB or return default."""
    if not value:
        return default
    cleaned = value.strip()
    if _HEX_RE.match(cleaned):
        return "#" + cleaned.lstrip("#").upper()
    return default


def _prepare_image_bytes(image_path: Path, max_edge: int = 1280) -> tuple[bytes, str]:
    """Load an image (JPG/PNG/WebP), fix EXIF orientation, resize if large, return JPEG bytes."""
    with Image.open(image_path) as img:
        transposed = ImageOps.exif_transpose(img)
        if transposed.mode not in ("RGB", "L"):
            rgb = transposed.convert("RGB")
        elif transposed.mode == "L":
            rgb = transposed.convert("RGB")
        else:
            rgb = transposed

        width, height = rgb.size
        longest = max(width, height)
        if longest > max_edge:
            scale = max_edge / float(longest)
            new_size = (max(1, int(round(width * scale))), max(1, int(round(height * scale))))
            rgb = rgb.resize(new_size, Image.Resampling.LANCZOS)

        buf = BytesIO()
        rgb.save(buf, format="JPEG", quality=88, optimize=True)
        return buf.getvalue(), "image/jpeg"


_DEFAULT_FALLBACK_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
)

_TRANSIENT_PATTERN = re.compile(
    r"\b(429|503)\b|unavailable|high demand|rate[\s_-]?limit|resource_exhausted|temporarily|timed out"
)


class _TransientGeminiError(Exception):
    """Wrapper for transient API errors eligible for exponential retry."""


class _FallbackEligibleError(Exception):
    """Raised when one model stays overloaded (503/429) or unavailable (404) after retries."""


class GeminiVisionAnalyzer:
    """Analyzes multi-view shop images using Gemini Vision and outputs scene.json."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        client: genai.Client | None = None,
        fallback_models: list[str] | None = None,
    ) -> None:
        if api_key is None and client is None:
            load_dotenv(_SERVICE_ROOT / ".env", override=True)

        resolved_key = (
            api_key
            if api_key is not None
            else (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "")
        ).strip()
        if client is None:
            if not resolved_key or resolved_key == "your_gemini_api_key_here":
                raise MissingApiKeyError(
                    "GEMINI_API_KEY is not configured. Set the GEMINI_API_KEY environment "
                    "variable or add it to reconstruction-service/.env before running reconstruction."
                )
            self.client = genai.Client(api_key=resolved_key)
        else:
            self.client = client

        self.model = (model or os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite").strip()
        if fallback_models is not None:
            raw_fallbacks = fallback_models
        else:
            env_fb = (os.getenv("GEMINI_FALLBACK_MODELS") or "").strip()
            raw_fallbacks = (
                [m.strip() for m in env_fb.split(",") if m.strip()]
                if env_fb
                else list(_DEFAULT_FALLBACK_MODELS)
            )
        self.candidate_models = [self.model] + [m for m in raw_fallbacks if m != self.model]
        self.last_model_used = self.model

    @retry(
        retry=retry_if_exception_type(_TransientGeminiError),
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1.2, min=1.5, max=6),
        reraise=True,
    )
    def _invoke_model_once(
        self,
        model_name: str,
        contents: list,
        schema: type[BaseModel],
        system_instruction: str,
    ) -> BaseModel:
        """Invoke a specific Gemini model with retries on transient 429/503 spikes."""
        try:
            response = self.client.models.generate_content(
                model=model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=0.15,
                    response_mime_type="application/json",
                    response_schema=schema,
                ),
            )
        except Exception as exc:
            msg = str(exc)
            lowered = msg.lower()
            if _TRANSIENT_PATTERN.search(lowered):
                raise _TransientGeminiError(msg) from exc
            if "404" in lowered or "not_found" in lowered:
                raise _FallbackEligibleError(msg) from exc
            raise ImageAnalysisError(f"Gemini Vision API call failed: {msg}") from exc

        parsed = getattr(response, "parsed", None)
        if isinstance(parsed, schema):
            return parsed

        text = getattr(response, "text", None)
        if not text:
            raise ImageAnalysisError("Gemini Vision returned an empty response.")

        try:
            return schema.model_validate_json(text)
        except Exception as exc:
            raise ImageAnalysisError(f"Failed to parse Gemini Vision structured JSON: {exc}") from exc

    def _call_gemini_structured(
        self,
        contents: list,
        schema: type[BaseModel],
        system_instruction: str,
    ) -> BaseModel:
        """Call primary Gemini model with automatic fallback across backup models on 503/429/404."""
        last_error: Exception | None = None
        for idx, model_name in enumerate(self.candidate_models):
            try:
                result = self._invoke_model_once(model_name, contents, schema, system_instruction)
                self.last_model_used = model_name
                return result
            except (_TransientGeminiError, _FallbackEligibleError) as exc:
                last_error = exc
                if idx + 1 < len(self.candidate_models):
                    logger.warning(
                        "Model '%s' unavailable (%s); falling back to '%s'.",
                        model_name,
                        exc,
                        self.candidate_models[idx + 1],
                    )
                    continue
                raise ImageAnalysisError(f"Gemini Vision API call failed: {exc}") from exc

        raise ImageAnalysisError(f"Gemini Vision API call failed: {last_error}")

    def analyze_single_image(self, image_path: Path) -> SingleImageObservation:
        """Analyze one shop image independently."""
        img_bytes, mime_type = _prepare_image_bytes(image_path)
        image_part = types.Part.from_bytes(data=img_bytes, mime_type=mime_type)

        system_instruction = (
            "You are an expert retail-architecture visual analyst. Inspect a single shop photograph "
            "or AI-generated shop concept view carefully. Extract visible layout, walls, floor, "
            "ceiling, shelving units, central display racks, billing counter, refrigerators/freezers, "
            "lights, fans, AC units, signage, materials, colors (as 6-digit hex codes), and visible "
            "product clusters. IMPORTANT: Do NOT invent exact metric measurements; describe relative "
            "positions and qualitative proportions honestly, and list occluded or uncertain details."
        )

        prompt = (
            f"Analyze this individual shop image named '{image_path.name}'. "
            "Identify the camera viewpoint, room shell (walls/floor/ceiling materials, tile vs smooth plaster, "
            "exact muted wall/floor colors, skirting/baseboard, structural wall columns), all visible shop fixtures "
            "(note whether wall shelves are open wall-mounted slotted brackets with the wall visible behind OR solid-back cabinets; "
            "identify central_rack, billing_counter with top material, refrigerator, freezer, display_stand, signboard, "
            "crate_stack, entrance_door), lights (square recessed LED panels vs linear tube lights), ceiling fans, AC units, "
            "and distinct Indian grocery product groups (oil bottles, jerrycans, rice/atta sacks, transparent dal pouches, "
            "snack pouches, flat biscuit stacks, spice jars, shampoo/detergent bottles, beverage bottles) along with how sparsely "
            "or densely each shelf is stocked. Note any obscured areas or uncertain details."
        )

        obs = self._call_gemini_structured(
            contents=[prompt, image_part],
            schema=SingleImageObservation,
            system_instruction=system_instruction,
        )
        obs.image_name = image_path.name
        return obs

    def synthesize_scene(
        self,
        image_paths: list[Path],
        observations: list[SingleImageObservation],
    ) -> SynthesizedScene:
        """Compare observations across all images and synthesize a unified 3D shop layout."""
        contents: list = []
        for idx, img_path in enumerate(image_paths, start=1):
            img_bytes, mime_type = _prepare_image_bytes(img_path, max_edge=1024)
            contents.append(f"Image {idx}: {img_path.name}")
            contents.append(types.Part.from_bytes(data=img_bytes, mime_type=mime_type))

        obs_summary_json = json.dumps([obs.model_dump() for obs in observations], indent=2)
        synthesis_prompt = (
            "You are synthesizing a unified 3D procedural shop scene from multiple images of the SAME shop. "
            "Notice that some or all images may be AI-generated or taken from non-metric viewpoints, so exact "
            "photogrammetric camera consistency is NOT guaranteed. Use them as visual references to build "
            "the best coherent procedural 3D layout that visually resembles the uploaded shop.\n\n"
            "Individual per-image observations:\n"
            f"{obs_summary_json}\n\n"
            "COORDINATE SYSTEM (strictly follow this so Blender builds the shop accurately):\n"
            "- Units: meters (approximate visual proportions only; never claim exact measurement).\n"
            "- Origin (0, 0, 0): center of the shop floor.\n"
            "- X axis: left (-X) to right (+X), within [-width_m/2, +width_m/2].\n"
            "- Y axis: front entrance (-Y) to back wall (+Y), within [-depth_m/2, +depth_m/2].\n"
            "- Z axis: floor (0.0) up to ceiling (+height_m).\n"
            "- rotation_z_deg: direction the FRONT of the object faces:\n"
            "    0   = faces front entrance (-Y) (use for back-wall shelves, entrance-facing billing counter, signboards)\n"
            "    90  = faces right (+X) (use for left-wall shelves along -X wall)\n"
            "    180 = faces back (+Y) (use for front-wall objects facing inward)\n"
            "    270 = faces left (-X) (use for right-wall shelves along +X wall)\n"
            "- Ensure floor-standing fixtures have z_m = 0.0 and fit cleanly inside the room without overlapping.\n"
            "- Ensure ceiling lights and ceiling fans have z_m equal to room.height_m (or slightly below for suspended fixtures).\n\n"
            "CROSS-IMAGE REASONING REQUIREMENTS:\n"
            "1. Match and merge repeated fixtures seen across different photos (record matched image names in source_images and repeated_observations).\n"
            "2. Identify any inconsistencies across photos (e.g. differing shelf counts, lighting, or product placement in AI-generated views) and record them in inconsistencies with your chosen resolution.\n"
            "3. List all occluded, missing, or estimated aspects in uncertain_details.\n"
            "4. Preserve actual colors (prefer natural muted architectural tones rather than pure #FFFFFF or neon colors), shelf style (open_wall_bracket vs closed_back_unit), ceiling smoothness (only set has_grid_or_beams=true if ceiling grid tiles or protruding beams are truly visible), fixture counts, counter stone/wood materials, refrigerator finishes, lighting panels/tubes, ceiling fans, and authentic product density (sparse/medium/dense) and variety observed in the photos."
        )
        contents.append(synthesis_prompt)

        system_instruction = (
            "You are a 3D retail scene architect converting multi-view shop images into a structured "
            "procedural 3D scene specification (scene.json). Prioritize accurate room proportions, "
            "faithful colors/materials, recognizable fixtures, realistic relative placement, and honest "
            "reporting of confidence, cross-image matches, inconsistencies, and uncertain details."
        )

        return self._call_gemini_structured(
            contents=contents,
            schema=SynthesizedScene,
            system_instruction=system_instruction,
        )

    def analyze_shop(
        self,
        image_paths: list[Path],
        output_dir: Path,
        progress_cb: Callable[[int, str], None] | None = None,
    ) -> dict:
        """Run full two-stage Gemini Vision analysis and write scene.json to output_dir."""
        if not image_paths:
            raise ImageAnalysisError("No images provided for analysis.")

        output_dir.mkdir(parents=True, exist_ok=True)
        total = len(image_paths)
        if progress_cb:
            progress_cb(12, f"Analyzing {total} uploaded shop images individually with Gemini Vision...")

        observations_by_idx: dict[int, SingleImageObservation] = {}
        max_workers = min(2, total)
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            future_map = {
                pool.submit(self.analyze_single_image, path): idx
                for idx, path in enumerate(image_paths)
            }
            completed_count = 0
            for future in as_completed(future_map):
                idx = future_map[future]
                observations_by_idx[idx] = future.result()
                completed_count += 1
                if progress_cb:
                    pct = 12 + int((completed_count / total) * 16)
                    progress_cb(pct, f"Analyzed image {completed_count} of {total}...")

        observations = [observations_by_idx[i] for i in range(total)]

        if progress_cb:
            progress_cb(30, "Comparing views across all images and synthesizing scene.json...")

        synthesized = self.synthesize_scene(image_paths, observations)
        scene_dict = _normalize_scene_dict(synthesized, observations, self.last_model_used, len(image_paths))

        scene_path = output_dir / "scene.json"
        scene_path.write_text(json.dumps(scene_dict, indent=2), encoding="utf-8")
        logger.info("Saved scene.json to %s", scene_path)

        if progress_cb:
            progress_cb(38, "Image analysis complete. Generated scene.json.")

        return scene_dict


def _normalize_scene_dict(
    synthesized: SynthesizedScene,
    observations: list[SingleImageObservation],
    model_name: str,
    image_count: int,
) -> dict:
    """Normalize colors, metadata, and uncertainty flags on the final scene.json dictionary."""
    data = synthesized.model_dump()

    # Normalize hex colors in room
    room = data["room"]
    room["is_approximate"] = True
    room["floor"]["color_hex"] = normalize_hex(room["floor"].get("color_hex"), "#D8D3C8")
    room["floor"]["secondary_color_hex"] = normalize_hex(room["floor"].get("secondary_color_hex"), "#B5AFA4")
    room["ceiling"]["color_hex"] = normalize_hex(room["ceiling"].get("color_hex"), "#F3F4F6")
    for wall in room["walls"]:
        wall["color_hex"] = normalize_hex(wall.get("color_hex"), "#EAE6DF")
        wall["secondary_color_hex"] = normalize_hex(wall.get("secondary_color_hex"), "#CBD5E1")

    # Normalize object hex colors and enforce unique IDs
    seen_ids: set[str] = set()
    for index, obj in enumerate(data["objects"], start=1):
        base_id = re.sub(r"[^a-zA-Z0-9_]+", "_", obj.get("id") or f"object_{index}").strip("_") or f"object_{index}"
        candidate = base_id
        suffix = 2
        while candidate in seen_ids:
            candidate = f"{base_id}_{suffix}"
            suffix += 1
        seen_ids.add(candidate)
        obj["id"] = candidate
        obj["is_approximate"] = True
        obj["primary_color_hex"] = normalize_hex(obj.get("primary_color_hex"), "#D97706")
        obj["secondary_color_hex"] = normalize_hex(obj.get("secondary_color_hex"), "#374151")
        obj["accent_color_hex"] = normalize_hex(obj.get("accent_color_hex"), "#EF4444")
        for prod in obj.get("products", []):
            normalized_colors = [normalize_hex(c, "#E11D48") for c in prod.get("colors_hex", []) if c]
            prod["colors_hex"] = normalized_colors or ["#E11D48", "#2563EB", "#16A34A", "#F59E0B"]

    data["image_analyses"] = [obs.model_dump() for obs in observations]
    data["metadata"] = {
        "provider": "gemini-vision",
        "model": model_name,
        "image_count": image_count,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "approximate_geometry_disclaimer": (
            "Dimensions, positions, and layout are approximate visual reconstructions inferred "
            "from reference images and do not represent exact physical measurements."
        ),
    }
    return data
