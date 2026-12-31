"""Headless Blender script to build a 3D retail shop GLB with predefined shelf placeholders."""

import json
import sys
from pathlib import Path

import bpy


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _make_material(name: str, rgba: tuple[float, float, float, float], roughness: float = 0.6) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def _add_box(
    name: str,
    location: tuple[float, float, float],
    scale: tuple[float, float, float],
    material: bpy.types.Material,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(material)
    return obj


def build_shop_glb(config_path: Path, output_glb: Path) -> None:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    _clear_scene()

    wall_rgb = tuple(config.get("wallColor", [0.94, 0.91, 0.85])) + (1.0,)
    accent_rgb = tuple(config.get("accentColor", [0.55, 0.35, 0.20])) + (1.0,)
    floor_rgb = tuple(config.get("floorColor", [0.82, 0.78, 0.72])) + (1.0,)

    mat_floor = _make_material("FloorMat", floor_rgb, 0.45)
    mat_wall = _make_material("WallMat", wall_rgb, 0.8)
    mat_shelf = _make_material("ShelfMat", accent_rgb, 0.55)
    mat_counter = _make_material("CounterMat", (0.28, 0.19, 0.14, 1.0), 0.4)
    mat_placeholder = _make_material("PlaceholderMat", (0.78, 0.58, 0.36, 1.0), 0.5)

    # Floor (10m x 8m, y=0 in Three.js -> z=0 in Blender)
    _add_box("ShopFloor", (0.0, 0.0, -0.05), (10.0, 8.0, 0.1), mat_floor)

    # Back, Left, Right walls
    _add_box("BackWall", (0.0, 3.9, 1.6), (10.0, 0.2, 3.2), mat_wall)
    _add_box("LeftWall", (-4.9, 0.0, 1.6), (0.2, 8.0, 3.2), mat_wall)
    _add_box("RightWall", (4.9, 0.0, 1.6), (0.2, 8.0, 3.2), mat_wall)

    # Billing Counter near front-left
    _add_box("BillingCounter", (-2.6, -2.2, 0.5), (2.2, 0.8, 1.0), mat_counter)

    # Wall Shelves (back + left + right)
    shelves = [
        ("BackShelf_1", (-2.2, 3.4, 1.1), (3.2, 0.6, 2.2)),
        ("BackShelf_2", (2.2, 3.4, 1.1), (3.2, 0.6, 2.2)),
        ("RightShelf_1", (4.3, 1.2, 1.1), (0.6, 3.0, 2.2)),
        ("CenterRack_1", (1.2, 0.3, 0.85), (2.4, 0.8, 1.7)),
    ]
    for name, loc, scl in shelves:
        _add_box(name, loc, scl, mat_shelf)

    # Predefined placeholder boxes on shelves (matches metadata slots)
    for slot in config.get("placeholders", []):
        pos = slot["position"]  # Three.js [x, y, z] -> Blender [x, -z, y]
        scl = slot["scale"]
        _add_box(
            f"Placeholder_{slot['slotId']}",
            (pos[0], -pos[2], pos[1]),
            (scl[0], scl[2], scl[1]),
            mat_placeholder,
        )

    output_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(output_glb), export_format="GLB")


if __name__ == "__main__":
    cfg = Path(sys.argv[sys.argv.index("--") + 1])
    out = Path(sys.argv[sys.argv.index("--") + 2])
    build_shop_glb(cfg, out)
