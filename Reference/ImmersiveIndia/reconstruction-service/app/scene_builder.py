"""Scene normalization, physically based texture/normal/roughness generation, and Blender orchestration."""

from __future__ import annotations

import base64
import copy
import hashlib
import json
import logging
import math
import os
import random
import shutil
import subprocess
from io import BytesIO
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw, ImageFilter, ImageFont

logger = logging.getLogger(__name__)

_FLOOR_CATEGORIES = {
    "wall_shelf",
    "central_rack",
    "billing_counter",
    "refrigerator",
    "freezer",
    "display_stand",
    "crate_stack",
}
_CEILING_CATEGORIES = {"ceiling_light", "ceiling_fan"}


class BlenderNotFoundError(RuntimeError):
    """Raised when Blender executable cannot be located."""


class SceneBuildError(RuntimeError):
    """Raised when Blender 3D generation fails or times out."""


def find_blender_executable() -> Path:
    """Locate Blender 5.x executable via BLENDER_EXECUTABLE env var or standard paths."""
    configured = (os.getenv("BLENDER_EXECUTABLE") or "").strip()
    if configured:
        candidate = Path(configured)
        if candidate.is_file():
            return candidate
        raise BlenderNotFoundError(
            f"Configured BLENDER_EXECUTABLE does not exist: '{configured}'."
        )

    default_win = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
    if default_win.is_file():
        return default_win

    which_path = shutil.which("blender")
    if which_path:
        return Path(which_path)

    foundation_dir = Path(r"C:\Program Files\Blender Foundation")
    if foundation_dir.is_dir():
        matches = sorted(foundation_dir.glob("Blender */blender.exe"), reverse=True)
        if matches:
            return matches[0]

    raise BlenderNotFoundError(
        "Blender executable not found. Install Blender 5.3.1 or set BLENDER_EXECUTABLE."
    )


def _hex_to_rgb(hex_color: str, fallback: tuple[int, int, int] = (200, 195, 185)) -> tuple[int, int, int]:
    cleaned = (hex_color or "").strip().lstrip("#")
    if len(cleaned) != 6:
        return fallback
    try:
        return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
    except ValueError:
        return fallback


def _clamp_pbr_rgb(
    rgb: tuple[int, int, int],
    min_val: int = 26,
    max_val: int = 228,
    desaturate: float = 0.0,
) -> tuple[int, int, int]:
    """Keep albedo inside physically plausible PBR luminance/saturation bounds."""
    r, g, b = rgb
    if desaturate > 0.0:
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        r = int(round(r * (1.0 - desaturate) + lum * desaturate))
        g = int(round(g * (1.0 - desaturate) + lum * desaturate))
        b = int(round(b * (1.0 - desaturate) + lum * desaturate))
    return (
        max(min_val, min(max_val, r)),
        max(min_val, min(max_val, g)),
        max(min_val, min(max_val, b)),
    )


def _shade_rgb(rgb: tuple[int, int, int], factor: float) -> tuple[int, int, int]:
    return tuple(max(0, min(255, int(round(c * factor)))) for c in rgb)  # type: ignore[return-value]


def _blend_rgb(
    a: tuple[int, int, int],
    b: tuple[int, int, int],
    t: float,
) -> tuple[int, int, int]:
    return tuple(max(0, min(255, int(round(a[i] * (1.0 - t) + b[i] * t)))) for i in range(3))  # type: ignore[return-value]


def _rotated_extents(width: float, depth: float, rot_deg: float) -> tuple[float, float]:
    """Compute world AABB half-extents (hx, hy) for a fixture rotated around Z."""
    rad = math.radians(rot_deg)
    c = abs(math.cos(rad))
    s = abs(math.sin(rad))
    hx = 0.5 * (width * c + depth * s)
    hy = 0.5 * (width * s + depth * c)
    return hx, hy


def normalize_scene_for_blender(raw_scene: dict) -> dict:
    """Normalize room bounds, fixture placements, and overlaps without altering scene.json."""
    scene = copy.deepcopy(raw_scene)
    room = scene.setdefault("room", {})

    room_w = max(3.5, min(16.0, float(room.get("width_m") or 6.0)))
    room_d = max(3.5, min(18.0, float(room.get("depth_m") or 7.0)))
    room_h = max(2.6, min(5.0, float(room.get("height_m") or 3.1)))
    room["width_m"] = round(room_w, 3)
    room["depth_m"] = round(room_d, 3)
    room["height_m"] = round(room_h, 3)

    # Ensure all 4 walls exist
    existing_walls = {w.get("side"): w for w in room.get("walls", []) if w.get("side")}
    walls_list: list[dict] = []
    any_entrance = any(bool(w.get("has_entrance")) for w in existing_walls.values())
    for side in ("back", "front", "left", "right"):
        w = existing_walls.get(side, {})
        has_entrance = bool(w.get("has_entrance", False))
        if side == "front" and not any_entrance:
            has_entrance = True
        ent_w = float(w.get("entrance_width_m") or (min(2.6, room_w * 0.45) if has_entrance else 0.0))
        if has_entrance:
            ent_w = max(1.2, min(room_w - 0.6, ent_w))
        ent_off = float(w.get("entrance_offset_x_m") or 0.0)
        max_off = max(0.0, (room_w - ent_w) * 0.5 - 0.25)
        ent_off = max(-max_off, min(max_off, ent_off))
        walls_list.append(
            {
                "side": side,
                "material": w.get("material") or "painted_plaster",
                "color_hex": w.get("color_hex") or "#EAE0CF",
                "secondary_color_hex": w.get("secondary_color_hex") or "#8E867B",
                "has_entrance": has_entrance,
                "entrance_width_m": round(ent_w, 3),
                "entrance_offset_x_m": round(ent_off, 3),
                "has_window": bool(w.get("has_window", side == "front")),
                "source_images": w.get("source_images") or [],
                "confidence": float(w.get("confidence") or 0.65),
            }
        )
    room["walls"] = walls_list

    floor = room.setdefault("floor", {})
    floor.setdefault("material", "ceramic_tiles")
    floor.setdefault("color_hex", "#CFC9BE")
    floor.setdefault("secondary_color_hex", "#A59E92")
    floor.setdefault("pattern", "tiles")
    floor["tile_size_m"] = max(0.3, min(1.2, float(floor.get("tile_size_m") or 0.6)))

    ceiling = room.setdefault("ceiling", {})
    ceiling.setdefault("material", "painted_plaster")
    ceiling.setdefault("color_hex", "#EAE6DE")
    ceiling["has_grid_or_beams"] = bool(ceiling.get("has_grid_or_beams", False))

    objects = scene.get("objects") or []
    half_w = room_w * 0.5
    half_d = room_d * 0.5
    wall_margin = 0.03

    floor_objs: list[dict] = []
    for obj in objects:
        cat = obj.get("category", "display_stand")
        w = max(0.2, min(room_w - 0.3, float(obj.get("width_m") or 1.2)))
        d = max(0.12, min(room_d - 0.3, float(obj.get("depth_m") or 0.45)))
        h = max(0.04, min(room_h - 0.12, float(obj.get("height_m") or 1.8)))
        rot = float(obj.get("rotation_z_deg") or 0.0) % 360.0

        obj["width_m"] = round(w, 3)
        obj["depth_m"] = round(d, 3)
        obj["height_m"] = round(h, 3)
        obj["rotation_z_deg"] = round(rot, 2)

        x = float(obj.get("x_m") or 0.0)
        y = float(obj.get("y_m") or 0.0)
        z = float(obj.get("z_m") or 0.0)

        hx, hy = _rotated_extents(w, d, rot)
        max_x = max(0.0, half_w - wall_margin - hx)
        max_y = max(0.0, half_d - wall_margin - hy)
        x = max(-max_x, min(max_x, x))
        y = max(-max_y, min(max_y, y))

        if cat in _FLOOR_CATEGORIES:
            z = 0.0
            # Auto-orient wall-mounted fixtures & wall coolers so front faces into the shop
            if cat in ("wall_shelf", "refrigerator", "freezer"):
                near_left = x <= -half_w + max(0.95, d + 0.45)
                near_right = x >= half_w - max(0.95, d + 0.45)
                near_back = y >= half_d - max(0.95, d + 0.45)
                if near_back and (rot <= 35.0 or rot >= 325.0 or abs(rot - 180.0) <= 35.0):
                    rot = 0.0
                elif near_left and not near_back and abs((rot % 180.0) - 90.0) <= 35.0:
                    rot = 90.0
                elif near_right and not near_back and abs((rot % 180.0) - 90.0) <= 35.0:
                    rot = 270.0
                obj["rotation_z_deg"] = round(rot, 2)
                if cat == "wall_shelf":
                    obj.setdefault("shelf_style", "open_wall_bracket")
            floor_objs.append(obj)
        elif cat in _CEILING_CATEGORIES:
            z = room_h
        elif cat == "ac_unit":
            z = max(1.85, min(room_h - h - 0.08, z if z > 1.2 else room_h - h - 0.2))
        elif cat == "signboard":
            z = max(1.9, min(room_h - 0.05, z if z > 1.5 else room_h - h - 0.08))
            if y < -half_d + 0.65 and (rot <= 45.0 or rot >= 315.0):
                y = -half_d - 0.18 - d * 0.5

        obj["x_m"] = round(x, 3)
        obj["y_m"] = round(y, 3)
        obj["z_m"] = round(z, 3)
        obj["shelf_levels"] = max(0, min(7, int(obj.get("shelf_levels") or (4 if "shelf" in cat or "rack" in cat or cat == "refrigerator" else 0))))
        obj["door_count"] = max(0, min(3, int(obj.get("door_count") or (2 if cat == "refrigerator" and w >= 1.1 else (1 if cat == "refrigerator" else 0)))))

    # Pairwise AABB de-overlap for floor fixtures
    priority = {
        "wall_shelf": 0,
        "refrigerator": 1,
        "freezer": 1,
        "billing_counter": 2,
        "central_rack": 3,
        "display_stand": 4,
        "crate_stack": 4,
    }
    floor_objs.sort(key=lambda o: priority.get(o.get("category", ""), 5))
    gap = 0.08
    for _pass in range(4):
        moved = False
        for i in range(len(floor_objs)):
            a = floor_objs[i]
            ahx, ahy = _rotated_extents(a["width_m"], a["depth_m"], a["rotation_z_deg"])
            for j in range(i + 1, len(floor_objs)):
                b = floor_objs[j]
                bhx, bhy = _rotated_extents(b["width_m"], b["depth_m"], b["rotation_z_deg"])
                dx = b["x_m"] - a["x_m"]
                dy = b["y_m"] - a["y_m"]
                ox = (ahx + bhx + gap) - abs(dx)
                oy = (ahy + bhy + gap) - abs(dy)
                if ox > 0.01 and oy > 0.01:
                    if ox < oy:
                        sign = 1.0 if dx >= 0 else -1.0
                        b["x_m"] += sign * ox
                    else:
                        sign = 1.0 if dy >= 0 else -1.0
                        b["y_m"] += sign * oy
                    max_bx = max(0.0, half_w - wall_margin - bhx)
                    max_by = max(0.0, half_d - wall_margin - bhy)
                    b["x_m"] = round(max(-max_bx, min(max_bx, b["x_m"])), 3)
                    b["y_m"] = round(max(-max_by, min(max_by, b["y_m"])), 3)
                    moved = True
        if not moved:
            break

    # Ensure balanced ceiling LED panels exist if Gemini did not list any
    has_light = any(o.get("category") == "ceiling_light" for o in objects)
    if not has_light:
        for idx, gy in enumerate((-room_d * 0.25, room_d * 0.22), start=1):
            objects.append(
                {
                    "id": f"default_ceiling_light_{idx}",
                    "category": "ceiling_light",
                    "name": f"Recessed Ceiling LED Panel {idx}",
                    "description": "Flush warm-white ceiling LED panel",
                    "x_m": 0.0,
                    "y_m": round(gy, 3),
                    "z_m": round(room_h, 3),
                    "rotation_z_deg": 0.0,
                    "width_m": 0.42,
                    "depth_m": 0.42,
                    "height_m": 0.035,
                    "material": "plastic",
                    "primary_color_hex": "#F4F1EA",
                    "secondary_color_hex": "#D1D5DB",
                    "accent_color_hex": "#FFF9EB",
                    "shelf_levels": 0,
                    "has_glass_front": False,
                    "door_count": 0,
                    "products": [],
                    "source_images": [],
                    "confidence": 0.4,
                    "notes": "Auto-added flush ceiling panel light",
                }
            )

    scene["objects"] = objects
    return scene


# ---------------------------------------------------------------------------
# Physically Based Texture, Roughness & Normal Map Synthesis
# ---------------------------------------------------------------------------


def _height_to_normal_map(height_img: Image.Image, strength: float = 2.0) -> Image.Image:
    """Convert an 'L' grayscale heightfield image into a tangent-space RGB normal map."""
    gray = height_img.convert("L")
    w, h = gray.size
    src = gray.tobytes()

    # Fast finite-difference tangent normal computation in pure Python
    out = bytearray(w * h * 3)
    inv_255 = strength / 255.0
    for y in range(h):
        ym = (y - 1) % h
        yp = (y + 1) % h
        row_m = ym * w
        row_0 = y * w
        row_p = yp * w
        for x in range(w):
            xm = (x - 1) % w
            xp = (x + 1) % w
            dx = (src[row_0 + xp] - src[row_0 + xm]) * inv_255
            dy = (src[row_p + x] - src[row_m + x]) * inv_255
            nx = -dx
            ny = -dy
            nz = 1.0
            inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            idx = (row_0 + x) * 3
            out[idx] = max(0, min(255, int(round((nx * inv_len * 0.5 + 0.5) * 255.0))))
            out[idx + 1] = max(0, min(255, int(round((ny * inv_len * 0.5 + 0.5) * 255.0))))
            out[idx + 2] = max(0, min(255, int(round((nz * inv_len * 0.5 + 0.5) * 255.0))))

    return Image.frombytes("RGB", (w, h), bytes(out))


def _save_pbr_set(
    base_path: Path,
    albedo: Image.Image,
    roughness_l: Image.Image,
    height_l: Image.Image,
    normal_strength: float = 1.8,
) -> dict[str, str]:
    """Save albedo, roughness, and normal map PNGs for one material."""
    rough_path = base_path.with_name(f"{base_path.stem}_rough.png")
    norm_path = base_path.with_name(f"{base_path.stem}_normal.png")
    albedo.save(base_path, format="PNG", optimize=True)
    roughness_l.convert("L").save(rough_path, format="PNG", optimize=True)
    _height_to_normal_map(height_l, strength=normal_strength).save(norm_path, format="PNG", optimize=True)
    return {
        "albedo": str(base_path),
        "roughness": str(rough_path),
        "normal": str(norm_path),
    }


def _draw_floor_pbr(base_path: Path, color_hex: str, secondary_hex: str, pattern: str) -> dict[str, str]:
    size = 512
    raw_base = _hex_to_rgb(color_hex, (206, 200, 190))
    base = _clamp_pbr_rgb(raw_base, min_val=95, max_val=214, desaturate=0.12)
    grout = _clamp_pbr_rgb(_hex_to_rgb(secondary_hex, _shade_rgb(base, 0.72)), min_val=60, max_val=155, desaturate=0.2)
    if sum(grout) > sum(base) - 35:
        grout = _shade_rgb(base, 0.74)

    albedo = Image.new("RGB", (size, size), base)
    rough = Image.new("L", (size, size), 56)  # ~0.22 polished ceramic sheen
    height = Image.new("L", (size, size), 192)
    ad = ImageDraw.Draw(albedo)
    rd = ImageDraw.Draw(rough)
    hd = ImageDraw.Draw(height)
    rng = random.Random(42)

    if pattern == "wood":
        plank_h = 64
        for row in range(0, size, plank_h):
            tone = _shade_rgb(base, 0.92 + ((row // plank_h) % 4) * 0.03)
            ad.rectangle([0, row, size, row + plank_h - 3], fill=tone)
            ad.line([0, row + plank_h - 2, size, row + plank_h - 2], fill=grout, width=2)
            rd.rectangle([0, row, size, row + plank_h - 3], fill=110)
            rd.line([0, row + plank_h - 2, size, row + plank_h - 2], fill=215, width=2)
            hd.line([0, row + plank_h - 2, size, row + plank_h - 2], fill=80, width=2)
            for gy in range(row + 6, row + plank_h - 5, 6):
                ad.line([0, gy, size, gy + rng.randint(-1, 1)], fill=_shade_rgb(tone, 0.94), width=1)
                hd.line([0, gy, size, gy], fill=175, width=1)
    elif pattern == "terrazzo":
        rd.rectangle([0, 0, size, size], fill=72)
        for _ in range(900):
            px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
            r = rng.randint(2, 6)
            chip = grout if rng.random() < 0.4 else _shade_rgb(base, rng.uniform(0.75, 1.08))
            ad.ellipse([px - r, py - r, px + r, py + r], fill=chip)
            hd.ellipse([px - r, py - r, px + r, py + r], fill=200)
    elif pattern in ("concrete", "plain"):
        rd.rectangle([0, 0, size, size], fill=165)
        for _ in range(2500):
            px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
            r = rng.randint(2, 8)
            ad.ellipse([px - r, py - r, px + r, py + r], fill=_shade_rgb(base, rng.uniform(0.93, 1.04)))
            rd.ellipse([px - r, py - r, px + r, py + r], fill=rng.randint(145, 195))
            hd.ellipse([px - r, py - r, px + r, py + r], fill=rng.randint(165, 200))
    else:  # realistic polished ceramic shop tiles (2x2 tiles per 512px repeat)
        tile = 256
        for ty in range(0, size, tile):
            for tx in range(0, size, tile):
                var = 0.96 + (((tx // tile) + (ty // tile) * 2) % 4) * 0.018
                tile_rgb = _shade_rgb(base, var)
                ad.rectangle([tx + 3, ty + 3, tx + tile - 4, ty + tile - 4], fill=tile_rgb)
                # Subtle porcelain stone veining inside each tile
                for _ in range(18):
                    x0 = tx + rng.randint(12, tile - 12)
                    y0 = ty + rng.randint(12, tile - 12)
                    x1 = x0 + rng.randint(-45, 45)
                    y1 = y0 + rng.randint(-30, 30)
                    vein_rgb = _shade_rgb(tile_rgb, rng.uniform(0.94, 1.03))
                    ad.line([x0, y0, x1, y1], fill=vein_rgb, width=rng.randint(3, 9))
                    rd.line([x0, y0, x1, y1], fill=rng.randint(46, 68), width=rng.randint(3, 9))
                # Subtle edge highlight + matte recessed grout
                ad.rectangle([tx, ty, tx + tile - 1, ty + tile - 1], outline=grout, width=4)
                rd.rectangle([tx, ty, tx + tile - 1, ty + tile - 1], outline=220, width=4)
                hd.rectangle([tx, ty, tx + tile - 1, ty + tile - 1], outline=75, width=4)

        albedo = albedo.filter(ImageFilter.GaussianBlur(radius=0.5))

    return _save_pbr_set(base_path, albedo, rough, height, normal_strength=2.2)


def _draw_wall_pbr(base_path: Path, color_hex: str, secondary_hex: str, material: str) -> dict[str, str]:
    size = 512
    raw_base = _hex_to_rgb(color_hex, (230, 221, 206))
    # Keep warm cream walls natural & realistic
    base = _clamp_pbr_rgb(raw_base, min_val=155, max_val=224, desaturate=0.06)
    raw_skirt = _hex_to_rgb(secondary_hex, (142, 134, 123))
    # If Gemini supplied a black bracket color as secondary, use realistic taupe ceramic skirting
    if sum(raw_skirt) < 180 or sum(raw_skirt) > sum(base) - 35:
        skirting_rgb = (140, 132, 121)
    else:
        skirting_rgb = _clamp_pbr_rgb(raw_skirt, min_val=90, max_val=170, desaturate=0.18)

    albedo = Image.new("RGB", (size, size), base)
    rough = Image.new("L", (size, size), 212)  # matte painted plaster (~0.83)
    height = Image.new("L", (size, size), 180)
    ad = ImageDraw.Draw(albedo)
    rd = ImageDraw.Draw(rough)
    hd = ImageDraw.Draw(height)
    rng = random.Random(101)

    # Smooth subtle architectural vertical shading + faint 1px paint roller texture
    for y in range(size):
        t = y / float(size - 1)
        ao = 0.94 + 0.06 * math.sin(t * math.pi)
        ad.line([0, y, size, y], fill=_shade_rgb(base, ao))

    for _ in range(4500):
        px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
        ad.point((px, py), fill=_shade_rgb(base, rng.uniform(0.985, 1.012)))
        hd.point((px, py), fill=rng.randint(176, 184))

    if "tile" in material:
        step = 64
        for y in range(0, size, step):
            ad.line([0, y, size, y], fill=_shade_rgb(base, 0.86), width=2)
            hd.line([0, y, size, y], fill=105, width=2)
        for x in range(0, size, step):
            ad.line([x, 0, x, size], fill=_shade_rgb(base, 0.86), width=2)
            hd.line([x, 0, x, size], fill=105, width=2)
        rd.rectangle([0, 0, size, int(size * 0.95)], fill=72)

    # Realistic ~12cm ceramic skirting baseboard along bottom (4% UV height)
    sk_top = int(size * 0.955)
    ad.rectangle([0, sk_top, size, size], fill=skirting_rgb)
    ad.line([0, sk_top, size, sk_top], fill=_shade_rgb(skirting_rgb, 0.78), width=2)
    for tx in range(0, size, 128):
        ad.line([tx, sk_top, tx, size], fill=_shade_rgb(skirting_rgb, 0.84), width=2)
        hd.line([tx, sk_top, tx, size], fill=115, width=2)
    rd.rectangle([0, sk_top, size, size], fill=68)
    hd.rectangle([0, sk_top, size, size], fill=195)
    hd.line([0, sk_top, size, sk_top], fill=125, width=2)

    return _save_pbr_set(base_path, albedo, rough, height, normal_strength=0.6)


def _draw_ceiling_pbr(base_path: Path, color_hex: str, material: str, has_grid: bool) -> dict[str, str]:
    size = 256
    base = _clamp_pbr_rgb(_hex_to_rgb(color_hex, (226, 222, 214)), min_val=150, max_val=224, desaturate=0.1)
    albedo = Image.new("RGB", (size, size), base)
    rough = Image.new("L", (size, size), 218)  # ~0.85 matte ceiling paint
    height = Image.new("L", (size, size), 180)
    ad = ImageDraw.Draw(albedo)
    hd = ImageDraw.Draw(height)
    rng = random.Random(7)

    for _ in range(900):
        px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
        ad.point((px, py), fill=_shade_rgb(base, rng.uniform(0.96, 1.02)))
        hd.point((px, py), fill=rng.randint(172, 188))

    if has_grid and "acoustic" in material:
        line_c = _shade_rgb(base, 0.90)
        for step in range(0, size, 128):
            ad.line([step, 0, step, size], fill=line_c, width=2)
            ad.line([0, step, size, step], fill=line_c, width=2)
            hd.line([step, 0, step, size], fill=145, width=2)
            hd.line([0, step, size, step], fill=145, width=2)

    return _save_pbr_set(base_path, albedo, rough, height, normal_strength=0.9)


def _draw_material_pbr(
    base_path: Path,
    color_hex: str,
    material: str,
    is_stone: bool = False,
) -> dict[str, str]:
    size = 256
    raw = _hex_to_rgb(color_hex, (180, 175, 165))
    base = _clamp_pbr_rgb(raw, min_val=30, max_val=218, desaturate=0.08)
    albedo = Image.new("RGB", (size, size), base)
    rough = Image.new("L", (size, size), 150)
    height = Image.new("L", (size, size), 180)
    ad = ImageDraw.Draw(albedo)
    rd = ImageDraw.Draw(rough)
    hd = ImageDraw.Draw(height)
    rng = random.Random(hashlib.md5(f"{color_hex}:{material}".encode()).hexdigest())

    m = material.lower()
    if is_stone or "stone" in m or "granite" in m:
        rd.rectangle([0, 0, size, size], fill=68)  # polished stone counter
        for _ in range(1800):
            px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
            r = rng.randint(1, 4)
            fleck = _shade_rgb(base, rng.uniform(0.65, 1.28))
            ad.ellipse([px - r, py - r, px + r, py + r], fill=fleck)
            rd.ellipse([px - r, py - r, px + r, py + r], fill=rng.randint(52, 92))
            hd.ellipse([px - r, py - r, px + r, py + r], fill=rng.randint(165, 195))
    elif "wood" in m or "laminate" in m:
        rd.rectangle([0, 0, size, size], fill=115)  # satin wood laminate (~0.45)
        for y in range(0, size, 3):
            factor = 0.90 + 0.14 * math.sin(y * 0.18) * 0.5 + rng.uniform(-0.03, 0.03)
            ad.line([0, y, size, y], fill=_shade_rgb(base, factor), width=3)
            hd.line([0, y, size, y], fill=int(180 + rng.randint(-15, 15)), width=2)
            rd.line([0, y, size, y], fill=rng.randint(102, 132), width=2)
    elif "metal" in m or "steel" in m:
        is_dark = sum(base) < 220
        rd.rectangle([0, 0, size, size], fill=112 if is_dark else 84)
        for x in range(0, size, 2):
            factor = 0.94 + rng.uniform(-0.04, 0.05)
            ad.line([x, 0, x, size], fill=_shade_rgb(base, factor), width=1)
            hd.line([x, 0, x, size], fill=rng.randint(168, 192), width=1)
        if is_dark:
            # Fine powder-coat stipple
            for _ in range(1400):
                px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
                hd.point((px, py), fill=rng.randint(158, 202))
    else:
        rd.rectangle([0, 0, size, size], fill=140)
        for _ in range(900):
            px, py = rng.randint(0, size - 1), rng.randint(0, size - 1)
            ad.point((px, py), fill=_shade_rgb(base, rng.uniform(0.95, 1.04)))
            hd.point((px, py), fill=rng.randint(172, 188))

    return _save_pbr_set(base_path, albedo, rough, height, normal_strength=1.5)


def _draw_signboard_texture(path: Path, bg_hex: str, accent_hex: str, title: str) -> None:
    w, h = 512, 160
    bg = _clamp_pbr_rgb(_hex_to_rgb(bg_hex, (30, 58, 120)), min_val=28, max_val=200)
    accent = _clamp_pbr_rgb(_hex_to_rgb(accent_hex, (217, 138, 24)), min_val=40, max_val=215)
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle([8, 8, w - 9, h - 9], outline=accent, width=5)
    draw.rectangle([18, h - 30, w - 18, h - 18], fill=accent)

    label = (title or "GENERAL STORE")[:30].upper()
    text_color = (238, 236, 230) if sum(bg) < 420 else (28, 32, 38)
    max_text_w = w - 56
    font = ImageFont.load_default()
    if hasattr(ImageFont, "load_default"):
        for size_px in (26, 22, 18, 16, 14):
            try:
                candidate = ImageFont.load_default(size=size_px)
            except TypeError:
                candidate = ImageFont.load_default()
            bbox = draw.textbbox((0, 0), label, font=candidate)
            if (bbox[2] - bbox[0]) <= max_text_w:
                font = candidate
                break
            font = candidate

    bbox = draw.textbbox((0, 0), label, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = max(24, (w - tw) // 2)
    ty = max(24, (h - 34 - th) // 2)
    draw.text((tx, ty), label, fill=text_color, font=font)
    img.save(path, format="PNG", optimize=True)


def _draw_fridge_header_texture(path: Path, primary_hex: str, accent_hex: str) -> None:
    w, h = 256, 96
    bg = _clamp_pbr_rgb(_hex_to_rgb(primary_hex, (42, 86, 178)), min_val=34, max_val=205)
    accent = _clamp_pbr_rgb(_hex_to_rgb(accent_hex, (195, 48, 48)), min_val=36, max_val=205)
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, h - 18, w, h], fill=accent)
    draw.rectangle([16, 16, w - 16, h - 28], fill=_blend_rgb(bg, (235, 238, 242), 0.2), outline=(235, 238, 242), width=2)
    img.save(path, format="PNG", optimize=True)


def _draw_product_pbr(
    base_path: Path,
    shape: str,
    primary_hex: str,
    secondary_hex: str,
) -> dict[str, str]:
    """Generate realistic 512x512 packaging albedo, roughness, and normal maps."""
    size = 512
    base = _clamp_pbr_rgb(_hex_to_rgb(primary_hex, (195, 58, 45)), min_val=32, max_val=218, desaturate=0.14)
    band = _clamp_pbr_rgb(_hex_to_rgb(secondary_hex, (218, 178, 62)), min_val=40, max_val=222, desaturate=0.12)
    paper = (232, 228, 218)
    dark_ink = (42, 44, 48)
    rng = random.Random(hashlib.md5(f"{shape}:{primary_hex}:{secondary_hex}".encode()).hexdigest())

    albedo = Image.new("RGB", (size, size), base)
    rough = Image.new("L", (size, size), 128)
    height = Image.new("L", (size, size), 180)
    ad = ImageDraw.Draw(albedo)
    rd = ImageDraw.Draw(rough)
    hd = ImageDraw.Draw(height)

    if shape in ("bottle", "jerrycan"):
        # Golden translucent oil or beverage bottle with realistic wrap label & ribs
        rd.rectangle([0, 0, size, size], fill=42)  # glossy PET sheen
        for y in range(0, size, 32):
            rib = 195 if (y // 32) % 2 == 0 else 160
            hd.rectangle([0, y, size, y + 14], fill=rib)
        # Neck & cap accent band at top, realistic label panel across middle
        ad.rectangle([0, 0, size, 64], fill=_shade_rgb(band, 0.85))
        ad.rectangle([0, 155, size, 365], fill=paper)
        ad.rectangle([0, 155, size, 178], fill=band)
        ad.rectangle([0, 345, size, 365], fill=_shade_rgb(base, 0.78))
        # Brand emblem + nutrition/barcode micro-lines
        ad.rounded_rectangle([54, 198, 240, 324], radius=16, fill=base, outline=_shade_rgb(band, 0.8), width=4)
        ad.ellipse([96, 222, 198, 300], fill=band)
        for by in range(210, 320, 14):
            bw = rng.randint(60, 150)
            ad.rectangle([280, by, 280 + bw, by + 6], fill=dark_ink if by % 28 == 0 else (110, 115, 122))
        rd.rectangle([0, 155, size, 365], fill=95)
    elif shape == "shampoo_bottle":
        rd.rectangle([0, 0, size, size], fill=98)  # satin HDPE
        ad.rectangle([0, 0, size, 55], fill=_shade_rgb(base, 0.65))
        ad.rounded_rectangle([52, 108, size - 52, 418], radius=24, fill=paper, outline=band, width=4)
        ad.rectangle([82, 144, size - 82, 224], fill=band)
        ad.ellipse([160, 244, size - 160, 340], fill=base)
        for bx in range(110, size - 110, 12):
            ad.line([bx, 362, bx, 392], fill=dark_ink, width=rng.choice((2, 4)))
    elif shape == "can":
        rd.rectangle([0, 0, size, size], fill=64)  # metallic satin
        ad.rectangle([0, 0, size, 48], fill=(185, 190, 196))
        ad.rectangle([0, size - 40, size, size], fill=(175, 180, 186))
        ad.rectangle([0, 110, size, 390], fill=band)
        ad.rectangle([60, 155, size - 60, 345], fill=paper, outline=base, width=4)
        ad.rectangle([96, 195, size - 96, 255], fill=base)
        ad.rectangle([96, 275, size - 150, 305], fill=dark_ink)
    elif shape == "dal_pouch":
        # Clear pouch packed with natural lentil/dal grains + top header strip
        grain_base = _clamp_pbr_rgb(base, min_val=95, max_val=210, desaturate=0.18)
        ad.rectangle([0, 0, size, size], fill=_shade_rgb(grain_base, 0.85))
        rd.rectangle([0, 0, size, size], fill=70)
        for _ in range(1600):
            gx, gy = rng.randint(6, size - 7), rng.randint(72, size - 48)
            rx, ry = rng.randint(5, 9), rng.randint(4, 8)
            g_col = _shade_rgb(grain_base, rng.uniform(0.76, 1.18))
            ad.ellipse([gx - rx, gy - ry, gx + rx, gy + ry], fill=g_col)
            hd.ellipse([gx - rx, gy - ry, gx + rx, gy + ry], fill=rng.randint(145, 225))
        # Clear heat-sealed top & bottom border + small printed brand tag
        ad.rectangle([0, 0, size, 64], fill=_blend_rgb(paper, band, 0.35))
        ad.rectangle([0, size - 36, size, size], fill=(210, 214, 218))
        ad.rounded_rectangle([110, 130, size - 110, 250], radius=12, fill=paper, outline=band, width=4)
        ad.rectangle([140, 160, size - 140, 200], fill=_shade_rgb(grain_base, 0.7))
        for sy in range(8, 56, 8):
            hd.line([0, sy, size, sy], fill=135, width=2)
    elif shape == "pouch":
        # Realistic snack/chips foil bag with vertical fold sheen + crimped top/bottom seals
        rd.rectangle([0, 0, size, size], fill=76)
        seal_col = _blend_rgb(base, (190, 195, 200), 0.35)
        ad.rectangle([0, 0, size, 42], fill=seal_col)
        ad.rectangle([0, size - 42, size, size], fill=seal_col)
        for sy in list(range(6, 40, 6)) + list(range(size - 38, size - 4, 6)):
            hd.line([0, sy, size, sy], fill=135, width=2)
        # Subtle vertical lighting gradient for curved pouch look
        for x in range(size):
            t = abs(x - size * 0.5) / (size * 0.5)
            shade = 1.06 - 0.22 * (t ** 1.5)
            ad.line([x, 42, x, size - 42], fill=_shade_rgb(base, shade))
        # Brand header banner & appetizing snack visual medallion
        ad.polygon([(0, 120), (size, 82), (size, 210), (0, 248)], fill=band)
        ad.rounded_rectangle([96, 108, size - 96, 204], radius=24, fill=paper, outline=_shade_rgb(base, 0.75), width=5)
        ad.rectangle([136, 134, size - 136, 178], fill=base)
        # Golden chips cluster inside lower pouch visual
        for _ in range(32):
            cx = rng.randint(135, size - 135)
            cy = rng.randint(255, 395)
            crx, cry = rng.randint(18, 34), rng.randint(12, 22)
            chip_c = _blend_rgb((212, 162, 62), band, rng.uniform(0.1, 0.5))
            ad.ellipse([cx - crx, cy - cry, cx + crx, cy + cry], fill=chip_c, outline=_shade_rgb(chip_c, 0.78), width=2)
        # Barcode/net weight footer
        ad.rectangle([64, 425, size - 64, 456], fill=paper)
        for bx in range(84, 210, 8):
            ad.line([bx, 430, bx, 451], fill=dark_ink, width=rng.choice((2, 3)))
    elif shape in ("box", "packet_stack"):
        rd.rectangle([0, 0, size, size], fill=148)  # printed matte cardboard/wrap
        ad.rectangle([0, 0, size, size], fill=paper)
        ad.rectangle([18, 18, size - 18, size - 18], fill=base, outline=_shade_rgb(band, 0.85), width=8)
        ad.rectangle([38, 52, size - 38, 195], fill=paper)
        ad.rectangle([58, 76, size - 58, 168], fill=band)
        ad.rectangle([72, 232, size - 72, 382], fill=_blend_rgb(paper, band, 0.22), outline=paper, width=4)
        for by in range(404, 464, 14):
            ad.rectangle([56, by, rng.randint(220, size - 60), by + 7], fill=paper)
        hd.rectangle([18, 18, size - 18, size - 18], outline=140, width=6)
    elif shape == "jar":
        # Glass jar with visible spice/pickle texture + paper wrap label + metallic lid
        rd.rectangle([0, 0, size, size], fill=46)  # glossy glass
        spice = _clamp_pbr_rgb(base, min_val=55, max_val=175, desaturate=0.1)
        ad.rectangle([0, 0, size, size], fill=spice)
        for _ in range(1200):
            px, py = rng.randint(0, size - 1), rng.randint(90, size - 20)
            r = rng.randint(2, 5)
            ad.ellipse([px - r, py - r, px + r, py + r], fill=_shade_rgb(spice, rng.uniform(0.75, 1.25)))
        # Metallic screw lid at top + clean wrap label
        ad.rectangle([0, 0, size, 86], fill=_shade_rgb(band, 0.82))
        rd.rectangle([0, 0, size, 86], fill=78)
        for lx in range(0, size, 12):
            hd.line([lx, 4, lx, 82], fill=145 if (lx // 12) % 2 == 0 else 205, width=4)
        ad.rectangle([0, 170, size, 380], fill=paper)
        ad.rectangle([0, 170, size, 194], fill=band)
        ad.rectangle([0, 358, size, 380], fill=_shade_rgb(base, 0.78))
        ad.rounded_rectangle([120, 214, size - 120, 336], radius=14, fill=_shade_rgb(base, 0.9), outline=band, width=4)
        rd.rectangle([0, 170, size, 380], fill=155)
    elif shape == "sack":
        # Woven polypropylene / burlap 25kg rice/atta sack
        rd.rectangle([0, 0, size, size], fill=186)
        sack_base = _clamp_pbr_rgb(_blend_rgb(base, (220, 214, 198), 0.7), min_val=145, max_val=218)
        ad.rectangle([0, 0, size, size], fill=sack_base)
        for y in range(0, size, 8):
            ad.line([0, y, size, y], fill=_shade_rgb(sack_base, 0.90), width=2)
            hd.line([0, y, size, y], fill=150 if (y // 8) % 2 == 0 else 205, width=3)
        for x in range(0, size, 8):
            ad.line([x, 0, x, size], fill=_shade_rgb(sack_base, 0.92), width=2)
            hd.line([x, 0, x, size], fill=155 if (x // 8) % 2 == 0 else 200, width=3)
        # Printed front rice/flour label & top stitch band
        ad.rectangle([0, 0, size, 36], fill=_shade_rgb(band, 0.85))
        ad.rectangle([58, 128, size - 58, 386], fill=paper, outline=band, width=8)
        ad.rectangle([82, 158, size - 82, 232], fill=base)
        ad.ellipse([186, 250, size - 186, 355], fill=band)
        rd.rectangle([58, 128, size - 58, 386], fill=150)
    else:  # crate
        rd.rectangle([0, 0, size, size], fill=175)
        for y in range(0, size, 64):
            ad.rectangle([0, y, size, y + 52], fill=_shade_rgb(base, 0.92 if (y // 64) % 2 else 1.03))
            ad.rectangle([0, y + 52, size, y + 63], fill=_shade_rgb(base, 0.55))
            hd.rectangle([0, y + 52, size, y + 63], fill=90)

    return _save_pbr_set(base_path, albedo, rough, height, normal_strength=1.7)


def generate_textures(scene: dict, output_dir: Path) -> dict:
    """Create procedural PBR texture sets (albedo, roughness, normal) in output_dir/textures."""
    tex_dir = output_dir / "textures"
    tex_dir.mkdir(parents=True, exist_ok=True)

    room = scene["room"]
    textures: dict = {
        "walls": {},
        "objects": {},
        "products": {},
    }

    textures["floor"] = _draw_floor_pbr(
        tex_dir / "floor.png",
        room["floor"]["color_hex"],
        room["floor"]["secondary_color_hex"],
        room["floor"].get("pattern", "tiles"),
    )

    textures["ceiling"] = _draw_ceiling_pbr(
        tex_dir / "ceiling.png",
        room["ceiling"]["color_hex"],
        room["ceiling"].get("material", "painted_plaster"),
        bool(room["ceiling"].get("has_grid_or_beams", False)),
    )

    for wall in room["walls"]:
        textures["walls"][wall["side"]] = _draw_wall_pbr(
            tex_dir / f"wall_{wall['side']}.png",
            wall["color_hex"],
            wall["secondary_color_hex"],
            wall.get("material", "painted_plaster"),
        )

    textures["dark_interior"] = _draw_material_pbr(tex_dir / "dark_interior.png", "#23262C", "painted_metal")
    textures["powder_black"] = _draw_material_pbr(tex_dir / "powder_black.png", "#22252A", "painted_metal")
    textures["chrome_trim"] = _draw_material_pbr(tex_dir / "chrome_trim.png", "#B9BFC7", "stainless_steel")
    textures["anodized_frame"] = _draw_material_pbr(tex_dir / "anodized_frame.png", "#33373E", "painted_metal")
    textures["stone_counter"] = _draw_material_pbr(tex_dir / "stone_counter.png", "#705647", "granite", is_stone=True)
    textures["glass_tint"] = _draw_material_pbr(tex_dir / "glass_tint.png", "#D8E8EE", "glass")
    textures["light_emissive"] = _draw_material_pbr(tex_dir / "light_emissive.png", "#FFF8E8", "plastic")

    prod_palette_cache: dict[tuple[str, str, str], dict[str, str]] = {}
    shop_title = scene.get("shop_name_or_type") or "Immersive India Store"

    for obj in scene["objects"]:
        oid = obj["id"]
        mat = obj.get("material", "painted_metal")
        prim_pbr = _draw_material_pbr(tex_dir / f"obj_{oid}_primary.png", obj["primary_color_hex"], mat)
        sec_pbr = _draw_material_pbr(tex_dir / f"obj_{oid}_secondary.png", obj["secondary_color_hex"], mat)

        entry: dict = {
            "primary": prim_pbr,
            "secondary": sec_pbr,
        }
        if obj["category"] == "billing_counter":
            entry["countertop"] = _draw_material_pbr(
                tex_dir / f"obj_{oid}_top.png",
                obj.get("secondary_color_hex") or "#6F5647",
                "granite",
                is_stone=True,
            )
        if obj["category"] in ("refrigerator", "freezer"):
            header_path = tex_dir / f"obj_{oid}_header.png"
            _draw_fridge_header_texture(header_path, obj["primary_color_hex"], obj["accent_color_hex"])
            entry["header"] = str(header_path)
        if obj["category"] == "signboard":
            sign_path = tex_dir / f"obj_{oid}_sign.png"
            _draw_signboard_texture(sign_path, obj["primary_color_hex"], obj["accent_color_hex"], shop_title)
            entry["sign"] = str(sign_path)

        textures["objects"][oid] = entry

        for prod in obj.get("products", []):
            shape = prod.get("shape", "box")
            colors = prod.get("colors_hex") or [obj["accent_color_hex"], obj["primary_color_hex"]]
            for c_idx, c_hex in enumerate(colors):
                sec_c = colors[(c_idx + 1) % len(colors)] if len(colors) > 1 else "#D8D3C8"
                key = (shape, c_hex, sec_c)
                if key not in prod_palette_cache:
                    digest = hashlib.md5(f"{shape}:{c_hex}:{sec_c}".encode("utf-8")).hexdigest()[:10]
                    p_pbr = _draw_product_pbr(tex_dir / f"prod_{shape}_{digest}.png", shape, c_hex, sec_c)
                    prod_palette_cache[key] = p_pbr
                    textures["products"][f"{shape}:{c_hex}:{sec_c}"] = p_pbr

    # Include default Indian grocery staple textures for natural product variety on shelves
    staple_defaults = [
        ("dal_pouch", "#D49B35", "#2B5B3C"),
        ("bottle", "#D69E2E", "#B9382C"),
        ("jar", "#9A3412", "#D9A441"),
        ("packet_stack", "#C2410C", "#E5C158"),
        ("pouch", "#B91C1C", "#D97706"),
        ("sack", "#D6CEC0", "#2E6F40"),
        ("shampoo_bottle", "#1F2937", "#0F766E"),
        ("box", "#2563EB", "#D97706"),
    ]
    for s_shape, c1, c2 in staple_defaults:
        s_key = f"{s_shape}:{c1}:{c2}"
        if s_key not in textures["products"]:
            digest = hashlib.md5(s_key.encode("utf-8")).hexdigest()[:10]
            textures["products"][s_key] = _draw_product_pbr(
                tex_dir / f"prod_{s_shape}_{digest}.png", s_shape, c1, c2
            )

    textures["shopkeeper"] = _generate_shopkeeper_textures(tex_dir)
    return textures


def _generate_shopkeeper_textures(tex_dir: Path) -> dict[str, dict[str, str]]:
    """Generate realistic skin, cotton shirt, trouser, hair, leather, and eye PBR texture sets."""
    sk_dir = tex_dir / "shopkeeper"
    sk_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(303)

    sz = 256
    skin_base = (166, 118, 90)
    skin_a = Image.new("RGB", (sz, sz), skin_base)
    skin_r = Image.new("L", (sz, sz), 184)  # ~0.72 matte natural skin (never glossy plastic)
    skin_h = Image.new("L", (sz, sz), 180)
    sd = ImageDraw.Draw(skin_a)
    shd = ImageDraw.Draw(skin_h)
    for _ in range(3000):
        px, py = rng.randint(0, sz - 1), rng.randint(0, sz - 1)
        f = rng.uniform(0.96, 1.04)
        sd.point((px, py), fill=tuple(max(0, min(255, int(c * f))) for c in skin_base))  # type: ignore[arg-type]
        shd.point((px, py), fill=rng.randint(174, 186))
    skin_a = skin_a.filter(ImageFilter.GaussianBlur(radius=0.6))
    skin_set = _save_pbr_set(sk_dir / "skin.png", skin_a, skin_r, skin_h, normal_strength=0.4)

    lip_a = Image.new("RGB", (64, 64), (132, 78, 68))
    lip_r = Image.new("L", (64, 64), 165)
    lip_h = Image.new("L", (64, 64), 180)
    lip_set = _save_pbr_set(sk_dir / "lips.png", lip_a, lip_r, lip_h, normal_strength=0.3)

    shirt_base = (98, 128, 156)
    shirt_a = Image.new("RGB", (sz, sz), shirt_base)
    shirt_r = Image.new("L", (sz, sz), 210)
    shirt_h = Image.new("L", (sz, sz), 180)
    sad = ImageDraw.Draw(shirt_a)
    shd2 = ImageDraw.Draw(shirt_h)
    for y in range(0, sz, 4):
        c = tuple(int(v * (0.96 if (y // 4) % 2 == 0 else 1.03)) for v in shirt_base)
        sad.line([0, y, sz, y], fill=c, width=1)  # type: ignore[arg-type]
        shd2.line([0, y, sz, y], fill=172 if (y // 4) % 2 == 0 else 188, width=1)
    for x in range(0, sz, 16):
        sad.line([x, 0, x, sz], fill=tuple(int(v * 0.91) for v in shirt_base), width=1)  # type: ignore[arg-type]
    shirt_set = _save_pbr_set(sk_dir / "shirt.png", shirt_a, shirt_r, shirt_h, normal_strength=1.0)

    trouser_base = (42, 47, 56)
    tr_a = Image.new("RGB", (sz, sz), trouser_base)
    tr_r = Image.new("L", (sz, sz), 205)
    tr_h = Image.new("L", (sz, sz), 180)
    tad = ImageDraw.Draw(tr_a)
    thd = ImageDraw.Draw(tr_h)
    for y in range(0, sz, 4):
        tad.line([0, y, sz, y], fill=tuple(int(v * 0.94) for v in trouser_base), width=1)  # type: ignore[arg-type]
        thd.line([0, y, sz, y], fill=170, width=1)
    trouser_set = _save_pbr_set(sk_dir / "trousers.png", tr_a, tr_r, tr_h, normal_strength=1.0)

    hair_base = (30, 26, 24)
    hr_a = Image.new("RGB", (sz, sz), hair_base)
    hr_r = Image.new("L", (sz, sz), 155)
    hr_h = Image.new("L", (sz, sz), 180)
    had = ImageDraw.Draw(hr_a)
    hhd = ImageDraw.Draw(hr_h)
    for x in range(0, sz, 2):
        had.line([x, 0, x, sz], fill=tuple(int(v * rng.uniform(0.85, 1.15)) for v in hair_base), width=1)  # type: ignore[arg-type]
        hhd.line([x, 0, x, sz], fill=rng.randint(155, 205), width=1)
    hair_set = _save_pbr_set(sk_dir / "hair.png", hr_a, hr_r, hr_h, normal_strength=1.4)

    shoe_a = Image.new("RGB", (128, 128), (38, 32, 28))
    shoe_r = Image.new("L", (128, 128), 96)
    shoe_h = Image.new("L", (128, 128), 180)
    shoe_set = _save_pbr_set(sk_dir / "shoes.png", shoe_a, shoe_r, shoe_h, normal_strength=0.6)

    eye_a = Image.new("RGB", (256, 256), (222, 216, 210))
    ed = ImageDraw.Draw(eye_a)
    ed.ellipse([70, 70, 186, 186], fill=(56, 38, 28), outline=(36, 24, 18), width=4)
    ed.ellipse([100, 100, 156, 156], fill=(16, 14, 14))
    ed.ellipse([112, 108, 126, 122], fill=(238, 238, 238))
    eye_path = sk_dir / "eye.png"
    eye_a.save(eye_path, format="PNG", optimize=True)

    return {
        "skin": skin_set,
        "lips": lip_set,
        "shirt": shirt_set,
        "trousers": trouser_set,
        "hair": hair_set,
        "shoes": shoe_set,
        "eye": {"albedo": str(eye_path)},
    }


def _point_to_obb_distance_2d(px: float, pz: float, col: dict) -> float:
    """Compute signed-like clearance distance from 2D point (px, pz) to an oriented box collider."""
    dx = px - col["centerX"]
    dz = pz - col["centerZ"]
    c = math.cos(col["rotationYRad"])
    s = math.sin(col["rotationYRad"])
    lx = dx * c - dz * s
    lz = dx * s + dz * c
    qx = max(0.0, abs(lx) - col["halfW"])
    qz = max(0.0, abs(lz) - col["halfD"])
    return math.hypot(qx, qz)


def _format_product_title(category: str, shape: str) -> str:
    cat_clean = (category or "").replace("_", " ").strip().title()
    shape_titles = {
        "bottle": "Cooking Oil & Beverage Bottles",
        "jerrycan": "5L Cooking Oil Jerrycan",
        "shampoo_bottle": "Personal Care & Shampoo Bottles",
        "dal_pouch": "Dal & Pulses Pouch",
        "pouch": "Packaged Snacks & Chips",
        "packet_stack": "Biscuit & Grocery Packets",
        "jar": "Spice & Grocery Jars",
        "sack": "Rice / Wheat Flour Bag",
        "can": "Canned Beverages",
        "box": "Packaged Grocery Box",
        "crate": "Fresh Produce Crate",
    }
    if cat_clean and cat_clean.lower() not in ("other", "misc", "grocery boxes"):
        return cat_clean
    return shape_titles.get(shape, "Grocery Product")


def _encode_thumbnail_data_url(image_path: str, size: int = 64) -> str | None:
    try:
        with Image.open(image_path) as im:
            thumb = im.convert("RGB").resize((size, size), Image.Resampling.BILINEAR)
            buf = BytesIO()
            thumb.save(buf, format="PNG", optimize=True)
            encoded = base64.b64encode(buf.getvalue()).decode("ascii")
            return f"data:image/png;base64,{encoded}"
    except Exception:
        return None


def _compute_shop_metadata(
    scene: dict,
    textures: dict,
    shop_id: str,
    job_id: str,
) -> tuple[dict, dict]:
    """Compute shopkeeper placement, 3D-aligned colliders, entrance spawn, and interactive hotspots."""
    room = scene["room"]
    half_w = float(room["width_m"]) * 0.5
    half_d = float(room["depth_m"]) * 0.5
    height_m = float(room["height_m"])

    # 1. Determine shopkeeper position behind billing_counter (or conservative front-right fallback)
    counters = [o for o in scene.get("objects", []) if o.get("category") == "billing_counter"]
    if counters:
        counter = counters[0]
        cx = float(counter["x_m"])
        cy = float(counter["y_m"])
        cw = float(counter["width_m"])
        cd = float(counter["depth_m"])
        rot_deg = float(counter.get("rotation_z_deg") or 0.0) % 360.0
        rad = math.radians(rot_deg)
        front_x = math.sin(rad)
        front_y = -math.cos(rad)

        # Ensure wall-side or back-side billing counters face inward into the store rather than into a wall
        if abs(cx) > half_w * 0.35 and abs(front_x) > 0.7 and (front_x * cx > 0.0):
            rot_deg = (rot_deg + 180.0) % 360.0
            counter["rotation_z_deg"] = rot_deg
            rad = math.radians(rot_deg)
        elif cy > half_d * 0.35 and front_y > 0.7:
            rot_deg = (rot_deg + 180.0) % 360.0
            counter["rotation_z_deg"] = rot_deg
            rad = math.radians(rot_deg)

        # Operator stands on counter's local +Y side
        op_offset = cd * 0.5 + 0.36
        sk_x = cx - math.sin(rad) * op_offset
        sk_y = cy + math.cos(rad) * op_offset

        # If operator side was placed too tight against a room wall, nudge counter slightly into room
        margin = 0.34
        if sk_x < -half_w + margin:
            shift = (-half_w + margin) - sk_x
            if cx + shift + cd * 0.5 <= half_w - 0.5:
                counter["x_m"] = round(cx + shift, 3)
                sk_x += shift
        elif sk_x > half_w - margin:
            shift = sk_x - (half_w - margin)
            if cx - shift - cd * 0.5 >= -half_w + 0.5:
                counter["x_m"] = round(cx - shift, 3)
                sk_x -= shift
        if sk_y < -half_d + margin:
            shift = (-half_d + margin) - sk_y
            if cy + shift + cd * 0.5 <= half_d - 0.5:
                counter["y_m"] = round(cy + shift, 3)
                sk_y += shift
        elif sk_y > half_d - margin:
            shift = sk_y - (half_d - margin)
            if cy - shift - cd * 0.5 >= -half_d + 0.5:
                counter["y_m"] = round(cy - shift, 3)
                sk_y -= shift

        sk_x = max(-half_w + margin, min(half_w - margin, sk_x))
        sk_y = max(-half_d + margin, min(half_d - margin, sk_y))
        sk_yaw_deg = rot_deg % 360.0
        counter_id = counter["id"]
    else:
        sk_x = max(-half_w + 0.55, half_w - 0.65)
        sk_y = max(-half_d + 0.9, -half_d + 1.4)
        sk_yaw_deg = 315.0
        counter_id = None

    shopkeeper_placement = {
        "x_m": round(sk_x, 3),
        "y_m": round(sk_y, 3),
        "z_m": 0.0,
        "facing_yaw_deg": round(sk_yaw_deg, 2),
        "counter_id": counter_id,
    }

    # 2. Build Three.js Y-up oriented box colliders
    colliders: list[dict] = [
        {
            "id": "wall_back",
            "label": "Back Wall",
            "category": "wall",
            "centerX": 0.0,
            "centerZ": round(-(half_d + 0.09), 3),
            "halfW": round(half_w + 0.18, 3),
            "halfD": 0.09,
            "rotationYRad": 0.0,
            "minY": 0.0,
            "maxY": height_m,
        },
        {
            "id": "wall_left",
            "label": "Left Wall",
            "category": "wall",
            "centerX": round(-(half_w + 0.09), 3),
            "centerZ": 0.0,
            "halfW": 0.09,
            "halfD": round(half_d + 0.18, 3),
            "rotationYRad": 0.0,
            "minY": 0.0,
            "maxY": height_m,
        },
        {
            "id": "wall_right",
            "label": "Right Wall",
            "category": "wall",
            "centerX": round(half_w + 0.09, 3),
            "centerZ": 0.0,
            "halfW": 0.09,
            "halfD": round(half_d + 0.18, 3),
            "rotationYRad": 0.0,
            "minY": 0.0,
            "maxY": height_m,
        },
        {
            "id": "wall_front",
            "label": "Storefront Entrance Boundary",
            "category": "wall",
            "centerX": 0.0,
            "centerZ": round(half_d + 0.09, 3),
            "halfW": round(half_w + 0.18, 3),
            "halfD": 0.09,
            "rotationYRad": 0.0,
            "minY": 0.0,
            "maxY": height_m,
        },
    ]

    for obj in scene.get("objects", []):
        cat = obj.get("category", "")
        if cat in _FLOOR_CATEGORIES:
            colliders.append(
                {
                    "id": obj["id"],
                    "label": obj.get("name") or obj["id"],
                    "category": cat,
                    "centerX": round(float(obj["x_m"]), 3),
                    "centerZ": round(-float(obj["y_m"]), 3),
                    "halfW": round(float(obj["width_m"]) * 0.5, 3),
                    "halfD": round(float(obj["depth_m"]) * 0.5, 3),
                    "rotationYRad": round(math.radians(float(obj.get("rotation_z_deg") or 0.0)), 4),
                    "minY": 0.0,
                    "maxY": round(float(obj["height_m"]), 3),
                }
            )

    # Shopkeeper personal-space collider
    colliders.append(
        {
            "id": "shopkeeper",
            "label": "Shopkeeper",
            "category": "shopkeeper",
            "centerX": round(sk_x, 3),
            "centerZ": round(-sk_y, 3),
            "halfW": 0.28,
            "halfD": 0.24,
            "rotationYRad": round(math.radians(sk_yaw_deg), 4),
            "minY": 0.0,
            "maxY": 1.75,
        }
    )

    # 3. Find guaranteed collision-free FPP spawn inside front entrance
    front_wall = next((w for w in room.get("walls", []) if w.get("side") == "front"), {})
    ent_x = float(front_wall.get("entrance_offset_x_m") or 0.0)
    spawn_x, spawn_z = 0.0, half_d - 0.85
    candidates_x = [ent_x, 0.0, -0.5, 0.5, -1.0, 1.0]
    candidates_z = [half_d - 0.75, half_d - 1.25, half_d - 1.85, half_d - 2.5, 0.0]
    found_spawn = False
    for cz in candidates_z:
        for cx in candidates_x:
            if abs(cx) > half_w - 0.45:
                continue
            min_dist = min(_point_to_obb_distance_2d(cx, cz, c) for c in colliders)
            if min_dist >= 0.36:
                spawn_x, spawn_z = cx, cz
                found_spawn = True
                break
        if found_spawn:
            break

    # 4. Build interactive product hotspots catalog from scene.json + generated packaging thumbnails
    prod_tex_map = textures.get("products", {})
    product_entries: list[dict] = []
    seen_keys: set[tuple[str, str]] = set()
    detected_categories: list[str] = []

    for obj in scene.get("objects", []):
        oid = obj["id"]
        cat = obj.get("category", "")
        if cat not in ("wall_shelf", "central_rack", "refrigerator", "freezer", "display_stand", "crate_stack", "billing_counter"):
            continue

        prefix = {
            "wall_shelf": f"S_{oid}",
            "central_rack": f"R_{oid}",
            "refrigerator": f"Fridge_{oid}",
            "freezer": f"FreezerItems_{oid}",
            "display_stand": f"Stand_{oid}",
            "crate_stack": f"CrateTop_{oid}",
            "billing_counter": f"CounterBottle_{oid}",
        }.get(cat, oid)

        obj_prods = obj.get("products") or []
        for prod in obj_prods:
            shape = prod.get("shape", "box")
            p_cat = prod.get("category", "grocery")
            if (oid, shape) in seen_keys:
                continue
            seen_keys.add((oid, shape))

            title = _format_product_title(p_cat, shape)
            if title not in detected_categories:
                detected_categories.append(title)

            colors = prod.get("colors_hex") or []
            thumb_url = None
            for k, spec in prod_tex_map.items():
                if k.startswith(f"{shape}:") and (not colors or colors[0] in k):
                    albedo_p = spec["albedo"] if isinstance(spec, dict) else str(spec)
                    thumb_url = _encode_thumbnail_data_url(albedo_p)
                    break
            if thumb_url is None:
                for k, spec in prod_tex_map.items():
                    if k.startswith(f"{shape}:"):
                        albedo_p = spec["albedo"] if isinstance(spec, dict) else str(spec)
                        thumb_url = _encode_thumbnail_data_url(albedo_p)
                        break

            product_entries.append(
                {
                    "id": f"{oid}__{shape}",
                    "fixtureId": oid,
                    "fixtureName": obj.get("name") or oid,
                    "meshPrefix": prefix,
                    "shape": shape,
                    "name": title,
                    "category": p_cat.replace("_", " ").title(),
                    "description": f"{title} spotted on {obj.get('name') or oid}. {obj.get('description', '')}".strip(),
                    "price": None,
                    "priceNote": "Price not listed in store photos — ask the shopkeeper at the counter.",
                    "thumbnailDataUrl": thumb_url,
                }
            )

    shop_name = scene.get("shop_name_or_type") or "Indian Grocery Store"
    categories_text = ", ".join(detected_categories[:6]) if detected_categories else "daily groceries, snacks, oils, and beverages"
    has_cooler = any(o.get("category") in ("refrigerator", "freezer") for o in scene.get("objects", []))

    shop_metadata = {
        "shopId": shop_id,
        "jobId": job_id,
        "shopName": shop_name,
        "shopSummary": scene.get("shop_summary") or "",
        "roomBounds": {
            "minX": round(-half_w, 3),
            "maxX": round(half_w, 3),
            "minZ": round(-half_d, 3),
            "maxZ": round(half_d, 3),
            "floorY": 0.0,
            "ceilingY": round(height_m, 3),
        },
        "entranceSpawn": {
            "x": round(spawn_x, 3),
            "y": 1.65,
            "z": round(spawn_z, 3),
            "yawDeg": 0.0,
        },
        "colliders": colliders,
        "shopkeeper": {
            "name": "Shopkeeper",
            "role": "Store Attendant",
            "position": {
                "x": round(sk_x, 3),
                "y": 0.0,
                "z": round(-sk_y, 3),
            },
            "facingYawDeg": round(sk_yaw_deg, 2),
            "interactionRadiusM": 2.4,
            "greeting": f"Namaste! Welcome to {shop_name}. Feel free to walk around and inspect our shelves or ask me where anything is kept.",
            "qaTopics": [
                {
                    "id": "available_items",
                    "question": "What items are stocked in this shop?",
                    "answer": f"Based on your store view, we carry {categories_text}. Walk down the aisles and click any item on the shelves to inspect it.",
                },
                {
                    "id": "staples_oils",
                    "question": "Where can I find cooking oil, dal, and rice?",
                    "answer": "Staples like cooking oil bottles, dal pouches, spice jars, and 25 kg grain bags are arranged along the main wall shelving bays.",
                },
                {
                    "id": "beverages",
                    "question": "Do you have chilled drinks or dairy?",
                    "answer": (
                        "Yes! Check our glass-door display refrigerator inside the shop for chilled beverages and dairy."
                        if has_cooler
                        else "Packaged drinks and grocery staples are stocked along the main shelving bays."
                    ),
                },
                {
                    "id": "pricing_checkout",
                    "question": "How do prices and billing work?",
                    "answer": "Prices are not automatically extracted from the store photos. Bring items to this billing counter with our digital scale and POS register to check exact MRP and pay via cash or UPI QR.",
                },
            ],
        },
        "products": product_entries,
    }
    return shopkeeper_placement, shop_metadata


def build_glb_from_scene(
    scene_json: dict,
    output_dir: Path,
    analysis_dir: Path | None = None,
    shop_id: str | None = None,
    job_id: str | None = None,
    progress_cb: Callable[[str, int, str], None] | None = None,
    timeout_seconds: int = 300,
) -> tuple[Path, dict, dict]:
    """Normalize scene.json, generate PBR textures, invoke Blender, and write shop-metadata.json."""
    output_dir.mkdir(parents=True, exist_ok=True)
    work_dir = (analysis_dir or output_dir)
    work_dir.mkdir(parents=True, exist_ok=True)

    blender_exe = find_blender_executable()
    script_path = Path(__file__).resolve().parent.parent / "blender" / "generate_shop.py"
    if not script_path.is_file():
        raise SceneBuildError(f"Blender script not found: {script_path}")

    if progress_cb:
        progress_cb("BuildingScene", 42, "Normalizing layout, shopkeeper placement, and PBR textures...")

    normalized_scene = normalize_scene_for_blender(scene_json)
    textures = generate_textures(normalized_scene, work_dir)
    shopkeeper_placement, shop_metadata = _compute_shop_metadata(
        normalized_scene,
        textures,
        shop_id=shop_id or "shop-default",
        job_id=job_id or "gen-default",
    )

    manifest = {
        "scene": normalized_scene,
        "textures": textures,
        "shopkeeper": shopkeeper_placement,
    }
    manifest_path = work_dir / "render_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    metadata_path = output_dir / "shop-metadata.json"
    metadata_path.write_text(json.dumps(shop_metadata, indent=2), encoding="utf-8")

    glb_filename = "shop.glb" if shop_id else "model.glb"
    output_glb = output_dir / glb_filename
    if output_glb.exists():
        output_glb.unlink()

    cmd = [
        str(blender_exe),
        "--background",
        "--factory-startup",
        "--python",
        str(script_path),
        "--",
        "--manifest",
        str(manifest_path),
        "--output",
        str(output_glb),
    ]

    logger.info("Running Blender headless: %s", cmd)
    if progress_cb:
        progress_cb("BuildingScene", 50, "Constructing realistic 3D shop, counter equipment, and rigged shopkeeper...")

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )

    log_lines: list[str] = []
    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            stripped = line.rstrip()
            log_lines.append(stripped)
            if "STAGE:BuildingScene" in stripped and progress_cb:
                progress_cb("BuildingScene", 58, "Assembling shelves, products, POS/scale, and animated shopkeeper...")
            elif "STAGE:Exporting" in stripped and progress_cb:
                progress_cb("Exporting", 76, "Packing PBR textures, animations, and exporting GLB file...")

        return_code = proc.wait(timeout=timeout_seconds)
    except subprocess.TimeoutExpired as exc:
        proc.kill()
        raise SceneBuildError(
            f"Blender timed out after {timeout_seconds} seconds while generating 3D shop model."
        ) from exc

    blender_log_path = work_dir / "blender_build.log"
    blender_log_path.write_text("\n".join(log_lines), encoding="utf-8")

    if return_code != 0:
        tail = "\n".join(log_lines[-20:])
        raise SceneBuildError(f"Blender exited with code {return_code}:\n{tail}")

    if not output_glb.is_file():
        raise SceneBuildError(f"Blender finished without producing {glb_filename}.")

    return output_glb, normalized_scene, shop_metadata
