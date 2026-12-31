"""Generate a textured 3D box/pack GLB from front, back, and side product images."""

from __future__ import annotations

import base64
from io import BytesIO

import numpy as np
import trimesh
from PIL import Image


def _load_rgb(raw: bytes, size: tuple[int, int] = (256, 256)) -> Image.Image:
    with Image.open(BytesIO(raw)) as img:
        return img.convert("RGB").resize(size, Image.Resampling.LANCZOS)


def _build_atlas(front: Image.Image, back: Image.Image, side: Image.Image) -> Image.Image:
    """Create a 2x2 texture atlas: [front, back; side, edge_color]."""
    tile = 256
    atlas = Image.new("RGB", (tile * 2, tile * 2))
    atlas.paste(front, (0, 0))
    atlas.paste(back, (tile, 0))
    atlas.paste(side, (0, tile))

    # Sample average edge color for top/bottom caps
    arr = np.asarray(front, dtype=np.float32)
    avg = tuple(int(x) for x in arr.mean(axis=(0, 1)))
    cap = Image.new("RGB", (tile, tile), avg)
    atlas.paste(cap, (tile, tile))
    return atlas


def build_product_glb(
    front_bytes: bytes,
    back_bytes: bytes | None = None,
    side_bytes: bytes | None = None,
    width: float = 0.26,
    height: float = 0.34,
    depth: float = 0.14,
) -> bytes:
    """Build a UV-mapped 3D box GLB with front, back, and side textures."""
    front_img = _load_rgb(front_bytes)
    back_img = _load_rgb(back_bytes) if back_bytes else front_img
    side_img = _load_rgb(side_bytes) if side_bytes else front_img
    atlas = _build_atlas(front_img, back_img, side_img)

    hw, hh, hd = width / 2.0, height / 2.0, depth / 2.0

    # 24 vertices (4 per face) so each face has independent UVs in the 2x2 atlas.
    # Centered at y = hh so the product sits cleanly on a shelf at y = 0.
    y0, y1 = 0.0, height
    positions = np.array([
        # Front (+Z) -> top-left quadrant: u [0, 0.5], v [0.5, 1.0]
        [-hw, y0,  hd], [ hw, y0,  hd], [ hw, y1,  hd], [-hw, y1,  hd],
        # Back (-Z) -> top-right quadrant: u [0.5, 1.0], v [0.5, 1.0]
        [ hw, y0, -hd], [-hw, y0, -hd], [-hw, y1, -hd], [ hw, y1, -hd],
        # Right (+X) -> bottom-left quadrant: u [0, 0.5], v [0, 0.5]
        [ hw, y0,  hd], [ hw, y0, -hd], [ hw, y1, -hd], [ hw, y1,  hd],
        # Left (-X) -> bottom-left quadrant: u [0, 0.5], v [0, 0.5]
        [-hw, y0, -hd], [-hw, y0,  hd], [-hw, y1,  hd], [-hw, y1, -hd],
        # Top (+Y) -> bottom-right quadrant: u [0.5, 1.0], v [0, 0.5]
        [-hw, y1,  hd], [ hw, y1,  hd], [ hw, y1, -hd], [-hw, y1, -hd],
        # Bottom (-Y) -> bottom-right quadrant
        [-hw, y0, -hd], [ hw, y0, -hd], [ hw, y0,  hd], [-hw, y0,  hd],
    ], dtype=np.float32)

    faces = np.array([
        [0, 1, 2], [0, 2, 3],       # Front
        [4, 5, 6], [4, 6, 7],       # Back
        [8, 9, 10], [8, 10, 11],    # Right
        [12, 13, 14], [12, 14, 15], # Left
        [16, 17, 18], [16, 18, 19], # Top
        [20, 21, 22], [20, 22, 23], # Bottom
    ], dtype=np.int64)

    uvs = np.array([
        # Front
        [0.01, 0.51], [0.49, 0.51], [0.49, 0.99], [0.01, 0.99],
        # Back
        [0.51, 0.51], [0.99, 0.51], [0.99, 0.99], [0.51, 0.99],
        # Right
        [0.01, 0.01], [0.49, 0.01], [0.49, 0.49], [0.01, 0.49],
        # Left
        [0.01, 0.01], [0.49, 0.01], [0.49, 0.49], [0.01, 0.49],
        # Top
        [0.55, 0.05], [0.95, 0.05], [0.95, 0.45], [0.55, 0.45],
        # Bottom
        [0.55, 0.05], [0.95, 0.05], [0.95, 0.45], [0.55, 0.45],
    ], dtype=np.float32)

    material = trimesh.visual.material.PBRMaterial(
        baseColorTexture=atlas,
        metallicFactor=0.05,
        roughnessFactor=0.65,
    )
    visual = trimesh.visual.TextureVisuals(uv=uvs, material=material)
    mesh = trimesh.Trimesh(vertices=positions, faces=faces, visual=visual, process=False)

    scene = trimesh.Scene()
    scene.add_geometry(mesh, node_name="ProductPack")
    return scene.export(file_type="glb")


def encode_product_glb_response(
    front_bytes: bytes,
    back_bytes: bytes | None = None,
    side_bytes: bytes | None = None,
) -> dict:
    glb_bytes = build_product_glb(front_bytes, back_bytes, side_bytes)
    return {
        "engine": "trimesh-textured-box",
        "glbBase64": base64.b64encode(glb_bytes).decode("ascii"),
        "sizeBytes": len(glb_bytes),
    }
