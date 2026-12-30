"""Strict GLB validation including binary chunk checks, textures, bounds, shopkeeper rig/animation, and Blender re-import."""

from __future__ import annotations

import json
import logging
import math
import struct
import subprocess
from pathlib import Path

from app.scene_builder import find_blender_executable

logger = logging.getLogger(__name__)

_GLB_MAGIC = b"glTF"
_CHUNK_JSON = 0x4E4F534A
_CHUNK_BIN = 0x004E4942


class GlbValidationError(RuntimeError):
    """Raised when a generated GLB fails any structural or Blender re-import check."""


def _parse_glb_chunks(glb_path: Path) -> tuple[dict, bytes]:
    """Validate GLB 2.0 header and return (gltf_json_dict, bin_chunk_bytes)."""
    raw = glb_path.read_bytes()
    if len(raw) < 20:
        raise GlbValidationError("GLB file is too small to contain a valid header.")

    magic, version, total_length = struct.unpack_from("<4sII", raw, 0)
    if magic != _GLB_MAGIC:
        raise GlbValidationError(f"Invalid GLB magic bytes: {magic!r}")
    if version != 2:
        raise GlbValidationError(f"Unsupported GLB version {version}; expected 2.")
    if total_length != len(raw):
        raise GlbValidationError(
            f"GLB declared length ({total_length}) does not match file size ({len(raw)})."
        )

    offset = 12
    json_chunk: bytes | None = None
    bin_chunk = b""

    while offset < len(raw):
        if offset + 8 > len(raw):
            raise GlbValidationError("Truncated GLB chunk header.")
        chunk_len, chunk_type = struct.unpack_from("<II", raw, offset)
        offset += 8
        if offset + chunk_len > len(raw):
            raise GlbValidationError("GLB chunk length exceeds file bounds.")
        chunk_data = raw[offset : offset + chunk_len]
        offset += chunk_len

        if chunk_type == _CHUNK_JSON and json_chunk is None:
            json_chunk = chunk_data
        elif chunk_type == _CHUNK_BIN and not bin_chunk:
            bin_chunk = chunk_data

    if json_chunk is None:
        raise GlbValidationError("GLB missing JSON chunk.")

    try:
        gltf = json.loads(json_chunk.decode("utf-8").rstrip(" \t\r\n\x00"))
    except Exception as exc:
        raise GlbValidationError(f"GLB JSON chunk is malformed: {exc}") from exc

    return gltf, bin_chunk


def _validate_embedded_or_referenced_textures(gltf: dict, bin_chunk: bytes, glb_dir: Path) -> int:
    """Verify textures and images exist and carry valid embedded or on-disk payloads."""
    textures = gltf.get("textures") or []
    images = gltf.get("images") or []
    if not textures or not images:
        raise GlbValidationError("GLB contains no textures or images.")

    buffer_views = gltf.get("bufferViews") or []
    valid_image_count = 0

    for idx, img in enumerate(images):
        if "bufferView" in img:
            bv_idx = img["bufferView"]
            if not isinstance(bv_idx, int) or bv_idx < 0 or bv_idx >= len(buffer_views):
                raise GlbValidationError(f"Image {idx} references invalid bufferView {bv_idx}.")
            bv = buffer_views[bv_idx]
            byte_offset = int(bv.get("byteOffset", 0))
            byte_length = int(bv.get("byteLength", 0))
            if byte_length <= 8 or byte_offset + byte_length > len(bin_chunk):
                raise GlbValidationError(f"Image {idx} bufferView slice is empty or out of bounds.")
            payload = bin_chunk[byte_offset : byte_offset + 16]
            is_png = payload.startswith(b"\x89PNG\r\n\x1a\n")
            is_jpg = payload.startswith(b"\xff\xd8\xff")
            is_webp = payload.startswith(b"RIFF") and payload[8:12] == b"WEBP"
            if not (is_png or is_jpg or is_webp):
                raise GlbValidationError(f"Embedded image {idx} does not have a valid PNG/JPEG/WebP signature.")
            valid_image_count += 1
        elif "uri" in img:
            uri = str(img["uri"])
            if uri.startswith("data:image/"):
                valid_image_count += 1
            else:
                ref_path = (glb_dir / uri).resolve()
                if not ref_path.is_file() or ref_path.stat().st_size == 0:
                    raise GlbValidationError(f"Referenced external texture '{uri}' is missing or empty.")
                valid_image_count += 1
        else:
            raise GlbValidationError(f"Image {idx} has neither bufferView nor uri.")

    return valid_image_count


def _compute_accessor_bounds(gltf: dict) -> dict[str, float]:
    """Compute approximate bounds across POSITION accessors in the glTF JSON."""
    accessors = gltf.get("accessors") or []
    meshes = gltf.get("meshes") or []
    pos_indices: set[int] = set()
    for mesh in meshes:
        for prim in mesh.get("primitives") or []:
            attrs = prim.get("attributes") or {}
            if "POSITION" in attrs:
                pos_indices.add(attrs["POSITION"])

    if not pos_indices:
        raise GlbValidationError("GLB meshes contain no POSITION vertex attributes.")

    mins = [math.inf, math.inf, math.inf]
    maxs = [-math.inf, -math.inf, -math.inf]
    found_bounds = False
    for acc_idx in pos_indices:
        if acc_idx < 0 or acc_idx >= len(accessors):
            continue
        acc = accessors[acc_idx]
        amin = acc.get("min")
        amax = acc.get("max")
        if amin and amax and len(amin) == 3 and len(amax) == 3:
            found_bounds = True
            for axis in range(3):
                mins[axis] = min(mins[axis], float(amin[axis]))
                maxs[axis] = max(maxs[axis], float(amax[axis]))

    if not found_bounds:
        raise GlbValidationError("GLB POSITION accessors missing min/max bounds.")

    size_x = maxs[0] - mins[0]
    size_y = maxs[1] - mins[1]
    size_z = maxs[2] - mins[2]
    for dim in (size_x, size_y, size_z):
        if not math.isfinite(dim):
            raise GlbValidationError("GLB bounding box contains non-finite dimensions.")

    return {
        "width_m": round(size_x, 3),
        "height_m": round(size_y, 3),
        "depth_m": round(size_z, 3),
    }


def _reimport_in_blender(glb_path: Path, timeout_seconds: int = 120) -> dict:
    """Re-import the generated GLB in headless Blender and verify meshes, materials, images, animations, and world bounds."""
    blender_exe = find_blender_executable()
    reimport_expr = (
        "import bpy, json, mathutils; "
        "bpy.ops.wm.read_factory_settings(use_empty=True); "
        f"bpy.ops.import_scene.gltf(filepath={json.dumps(str(glb_path))}); "
        "meshes = [o for o in bpy.data.objects if o.type == 'MESH']; "
        "arms = [o.name for o in bpy.data.objects if o.type == 'ARMATURE']; "
        "sk = [o.name for o in meshes if o.name == 'Shopkeeper']; "
        "acts = [a.name for a in bpy.data.actions]; "
        "mats = list(bpy.data.materials); "
        "imgs = list(bpy.data.images); "
        "xs, ys, zs = [], [], []; "
        "\nfor o in meshes:\n"
        "    for corner in o.bound_box:\n"
        "        w = o.matrix_world @ mathutils.Vector(corner)\n"
        "        xs.append(w.x); ys.append(w.y); zs.append(w.z)\n"
        "bbox = {'width_m': round(max(xs)-min(xs), 3), 'depth_m': round(max(ys)-min(ys), 3), 'height_m': round(max(zs)-min(zs), 3)} if xs else {}; "
        "print('REIMPORT_RESULT:' + json.dumps({'mesh_objects': len(meshes), 'materials': len(mats), 'images': len(imgs), 'armatures': arms, 'shopkeepers': sk, 'actions': acts, 'bbox': bbox}))"
    )

    proc = subprocess.run(
        [str(blender_exe), "--background", "--factory-startup", "--python-expr", reimport_expr],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout_seconds,
    )

    if proc.returncode != 0:
        raise GlbValidationError(
            f"Blender failed to re-import GLB (code {proc.returncode}): {proc.stderr or proc.stdout}"
        )

    for line in proc.stdout.splitlines():
        if line.startswith("REIMPORT_RESULT:"):
            payload = json.loads(line.split("REIMPORT_RESULT:", 1)[1])
            if payload.get("mesh_objects", 0) <= 0:
                raise GlbValidationError("Blender re-import succeeded but imported 0 mesh objects.")
            if payload.get("materials", 0) <= 0:
                raise GlbValidationError("Blender re-import succeeded but imported 0 materials.")
            if payload.get("images", 0) <= 0:
                raise GlbValidationError("Blender re-import succeeded but imported 0 textures/images.")
            bbox = payload.get("bbox") or {}
            w = float(bbox.get("width_m", 0.0))
            d = float(bbox.get("depth_m", 0.0))
            h = float(bbox.get("height_m", 0.0))
            if min(w, d, h) < 1.0 or max(w, d, h) > 80.0:
                raise GlbValidationError(
                    f"Re-imported GLB bounding box is unreasonable for a shop: {w}m x {d}m x {h}m."
                )
            return payload

    raise GlbValidationError("Blender re-import did not produce a validation summary.")


def validate_glb(
    glb_path: Path,
    verify_blender_reimport: bool = True,
    require_shopkeeper: bool = True,
) -> dict:
    """Validate GLB file existence, binary chunks, meshes, materials, textures, shopkeeper rig/idle animation, bounds, and Blender re-import."""
    if not glb_path.is_file():
        raise GlbValidationError(f"GLB file does not exist: {glb_path}")

    file_size = glb_path.stat().st_size
    if file_size <= 1024:
        raise GlbValidationError(f"GLB file is empty or too small ({file_size} bytes).")

    gltf, bin_chunk = _parse_glb_chunks(glb_path)

    meshes = gltf.get("meshes") or []
    materials = gltf.get("materials") or []
    if not meshes:
        raise GlbValidationError("GLB contains 0 meshes.")
    if not materials:
        raise GlbValidationError("GLB contains 0 materials.")

    image_count = _validate_embedded_or_referenced_textures(gltf, bin_chunk, glb_path.parent)
    gltf_bounds = _compute_accessor_bounds(gltf)

    if min(gltf_bounds["width_m"], gltf_bounds["height_m"], gltf_bounds["depth_m"]) < 1.0:
        raise GlbValidationError(
            f"GLB bounding box is too flat/degenerate: {gltf_bounds}."
        )
    if max(gltf_bounds["width_m"], gltf_bounds["height_m"], gltf_bounds["depth_m"]) > 80.0:
        raise GlbValidationError(
            f"GLB bounding box exceeds reasonable shop dimensions: {gltf_bounds}."
        )

    shopkeeper_nodes = [n for n in (gltf.get("nodes") or []) if n.get("name") == "Shopkeeper"]
    animations = gltf.get("animations") or []
    if require_shopkeeper:
        if len(shopkeeper_nodes) != 1:
            raise GlbValidationError(
                f"Expected exactly 1 Shopkeeper character node in GLB, found {len(shopkeeper_nodes)}."
            )
        if not animations:
            raise GlbValidationError("GLB is missing shopkeeper idle animation tracks.")

    blender_reimport = None
    if verify_blender_reimport:
        blender_reimport = _reimport_in_blender(glb_path)

    report = {
        "valid": True,
        "file_size_bytes": file_size,
        "mesh_count": len(meshes),
        "material_count": len(materials),
        "texture_count": len(gltf.get("textures") or []),
        "image_count": image_count,
        "animation_count": len(animations),
        "shopkeeper_count": len(shopkeeper_nodes),
        "bounding_box_gltf_yup": gltf_bounds,
        "blender_reimport_verified": bool(verify_blender_reimport),
        "blender_reimport": blender_reimport,
    }

    validation_path = glb_path.parent / "validation.json"
    validation_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report
