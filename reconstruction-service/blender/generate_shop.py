"""Headless Blender 5.3.1 photorealistic procedural 3D Indian grocery shop generator.

Reads ``render_manifest.json`` (produced by ``scene_builder.py``) and builds
detailed architectural geometry, open slotted wall shelving, realistic furniture,
PBR materials with albedo/roughness/normal maps, and instanced 3D grocery items.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import mathutils


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Generate realistic procedural 3D shop GLB in Blender.")
    parser.add_argument("--manifest", required=True, help="Path to render_manifest.json")
    parser.add_argument("--output", required=True, help="Path to output model.glb")
    return parser.parse_args(argv)


def _ensure_collection(name: str) -> bpy.types.Collection:
    coll = bpy.data.collections.get(name)
    if coll is None:
        coll = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(coll)
    return coll


def _link_object(obj: bpy.types.Object, collection: bpy.types.Collection) -> None:
    if obj.name not in collection.objects:
        collection.objects.link(obj)


def _apply_box_uvs(
    bm: bmesh.types.BMesh,
    scale_x: float = 1.0,
    scale_y: float = 1.0,
    normalize_01: bool = False,
) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    bm.normal_update()

    if normalize_01 and bm.verts:
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        min_z, max_z = min(zs), max(zs)
        rx = max(1e-4, max_x - min_x)
        ry = max(1e-4, max_y - min_y)
        rz = max(1e-4, max_z - min_z)

        for face in bm.faces:
            nx, ny, nz = abs(face.normal.x), abs(face.normal.y), abs(face.normal.z)
            for loop in face.loops:
                co = loop.vert.co
                if nz >= nx and nz >= ny:
                    u = (co.x - min_x) / rx
                    v = (co.y - min_y) / ry
                elif nx >= ny:
                    u = (co.y - min_y) / ry
                    v = (co.z - min_z) / rz
                else:
                    u = (co.x - min_x) / rx
                    v = (co.z - min_z) / rz
                loop[uv_layer].uv = (u, v)
        return

    for face in bm.faces:
        nx, ny, nz = abs(face.normal.x), abs(face.normal.y), abs(face.normal.z)
        for loop in face.loops:
            co = loop.vert.co
            if nz >= nx and nz >= ny:
                u, v = co.x * scale_x, co.y * scale_y
            elif nx >= ny:
                u, v = co.y * scale_x, co.z * scale_y
            else:
                u, v = co.x * scale_x, co.z * scale_y
            loop[uv_layer].uv = (u, v)


def _tag_new_faces(bm: bmesh.types.BMesh, old_faces: set, mat_index: int, smooth: bool = False) -> None:
    for face in bm.faces:
        if face not in old_faces:
            face.material_index = mat_index
            face.smooth = smooth


def _add_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat_index: int = 0,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    sx, sy, sz = size
    old_faces = set(bm.faces)
    scale_mat = mathutils.Matrix.Diagonal((sx, sy, sz, 1.0))
    rot_mat = mathutils.Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    trans_mat = mathutils.Matrix.Translation(center)
    bmesh.ops.create_cube(bm, size=1.0, matrix=trans_mat @ rot_mat @ scale_mat, calc_uvs=False)
    _tag_new_faces(bm, old_faces, mat_index, smooth=False)


def _add_beveled_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel: float = 0.004,
    segments: int = 2,
    mat_index: int = 0,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    sx, sy, sz = size
    safe_bevel = min(bevel, min(sx, sy, sz) * 0.22)
    if safe_bevel < 0.001:
        _add_box(bm, center, size, mat_index=mat_index, rot_euler=rot_euler)
        return

    tmp = bmesh.new()
    scale_mat = mathutils.Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(tmp, size=1.0, matrix=scale_mat, calc_uvs=False)
    bmesh.ops.bevel(
        tmp,
        geom=list(tmp.edges),
        offset=safe_bevel,
        segments=segments,
        affect="EDGES",
        clamp_overlap=True,
    )
    rot_mat = mathutils.Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    trans_mat = mathutils.Matrix.Translation(center)
    bmesh.ops.transform(tmp, matrix=trans_mat @ rot_mat, verts=list(tmp.verts))

    # Merge tmp into bm cleanly
    old_faces = set(bm.faces)
    vert_map: dict[bmesh.types.BMVert, bmesh.types.BMVert] = {}
    for v in tmp.verts:
        vert_map[v] = bm.verts.new(v.co)
    for f in tmp.faces:
        try:
            nf = bm.faces.new([vert_map[v] for v in f.verts])
            nf.material_index = mat_index
            nf.smooth = len(f.verts) != 4 or f.calc_area() < (sx * sy * 0.15)
        except ValueError:
            pass
    tmp.free()
    _tag_new_faces(bm, old_faces, mat_index, smooth=False)


def _add_cylinder(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    radius1: float,
    radius2: float,
    height: float,
    segments: int = 16,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
    mat_index: int = 0,
    smooth: bool = True,
) -> None:
    old_faces = set(bm.faces)
    rot_mat = mathutils.Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    trans_mat = mathutils.Matrix.Translation(center)
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius1,
        radius2=radius2,
        depth=height,
        matrix=trans_mat @ rot_mat,
        calc_uvs=False,
    )
    _tag_new_faces(bm, old_faces, mat_index, smooth=smooth)


def _add_lathe_profile(
    bm: bmesh.types.BMesh,
    profile: list[tuple[float, float]],
    segments: int = 16,
    scale_xy: tuple[float, float] = (1.0, 1.0),
    mat_index: int = 0,
    smooth: bool = True,
) -> None:
    """Create a revolved mesh from [(radius, z), ...] ordered bottom-to-top."""
    sx, sy = scale_xy
    rings: list[list[bmesh.types.BMVert]] = []
    for r, z in profile:
        ring: list[bmesh.types.BMVert] = []
        for i in range(segments):
            ang = (2.0 * math.pi * i) / segments
            vx = r * math.cos(ang) * sx
            vy = r * math.sin(ang) * sy
            ring.append(bm.verts.new((vx, vy, z)))
        rings.append(ring)

    # Bottom cap
    bottom_center = bm.verts.new((0.0, 0.0, profile[0][1]))
    for i in range(segments):
        nxt = (i + 1) % segments
        f = bm.faces.new((bottom_center, rings[0][nxt], rings[0][i]))
        f.material_index = mat_index
        f.smooth = False

    # Side rings
    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((r0[i], r0[nxt], r1[nxt], r1[i]))
            f.material_index = mat_index
            f.smooth = smooth

    # Top cap
    top_center = bm.verts.new((0.0, 0.0, profile[-1][1]))
    for i in range(segments):
        nxt = (i + 1) % segments
        f = bm.faces.new((top_center, rings[-1][i], rings[-1][nxt]))
        f.material_index = mat_index
        f.smooth = False


def _add_pillow_pouch(
    bm: bmesh.types.BMesh,
    width: float,
    depth: float,
    height: float,
    tilt_deg: float = 6.0,
    mat_index: int = 0,
) -> None:
    """Create a realistic curved pillow-pouch mesh with pinched top/bottom crimped seams."""
    rows = 7
    cols = 5
    grid: list[list[bmesh.types.BMVert]] = []
    # Profile bulge along Z (0 at bottom crimp -> 1 in middle -> 0 at top crimp)
    z_profiles = [0.0, 0.07, 0.24, 0.50, 0.76, 0.93, 1.0]
    y_bulges = [0.10, 0.35, 0.88, 1.0, 0.88, 0.35, 0.10]
    x_scales = [0.98, 0.96, 1.0, 1.0, 1.0, 0.96, 0.98]

    tmp = bmesh.new()
    for r_idx in range(rows):
        zt = z_profiles[r_idx]
        yb = y_bulges[r_idx]
        xs = x_scales[r_idx]
        z_val = zt * height
        ring_front: list[bmesh.types.BMVert] = []
        ring_back: list[bmesh.types.BMVert] = []
        for c_idx in range(cols):
            xt = (c_idx / (cols - 1)) - 0.5  # -0.5 .. +0.5
            edge_pinch = math.sqrt(max(0.05, 1.0 - (2.0 * xt) ** 2 * 0.72))
            vx = xt * width * xs
            vy = depth * 0.5 * yb * edge_pinch
            ring_front.append(tmp.verts.new((vx, -vy, z_val)))
            ring_back.append(tmp.verts.new((vx, vy, z_val)))
        grid.append(ring_front + list(reversed(ring_back)))

    n_ring = len(grid[0])
    for r_idx in range(rows - 1):
        for i in range(n_ring):
            nxt = (i + 1) % n_ring
            f = tmp.faces.new((grid[r_idx][i], grid[r_idx][nxt], grid[r_idx + 1][nxt], grid[r_idx + 1][i]))
            f.material_index = mat_index
            f.smooth = 1 <= r_idx <= rows - 3

    # Cap top and bottom crimps
    for ring_row, reverse in ((0, True), (rows - 1, False)):
        ring = grid[ring_row]
        for i in range(cols - 1):
            a, b = ring[i], ring[i + 1]
            c, d = ring[n_ring - 2 - i], ring[n_ring - 1 - i]
            verts = (d, c, b, a) if reverse else (a, b, c, d)
            try:
                f = tmp.faces.new(verts)
                f.material_index = mat_index
            except ValueError:
                pass

    bmesh.ops.remove_doubles(tmp, verts=list(tmp.verts), dist=1e-5)
    if tilt_deg:
        rot_mat = mathutils.Euler((math.radians(tilt_deg), 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(tmp, matrix=rot_mat, verts=list(tmp.verts))

    vert_map = {v: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            nf = bm.faces.new([vert_map[v] for v in f.verts])
            nf.material_index = mat_index
            nf.smooth = f.smooth
        except ValueError:
            pass
    tmp.free()


def _add_cantilever_bracket(
    bm: bmesh.types.BMesh,
    x: float,
    y_wall_face: float,
    y_dir: float,
    z_shelf_bottom: float,
    shelf_depth: float,
    mat_index: int = 1,
) -> None:
    """Create a realistic triangular powder-coated steel cantilever bracket under a shelf."""
    arm_len = max(0.14, shelf_depth * 0.86)
    drop_h = min(0.14, shelf_depth * 0.36)
    thick = 0.016
    # Horizontal top arm + vertical wall mount plate + angled strut
    _add_box(bm, (x, y_wall_face + y_dir * (arm_len * 0.5), z_shelf_bottom - 0.008), (thick, arm_len, 0.016), mat_index=mat_index)
    _add_box(bm, (x, y_wall_face + y_dir * 0.010, z_shelf_bottom - drop_h * 0.5), (thick, 0.018, drop_h), mat_index=mat_index)
    strut_len = math.hypot(arm_len * 0.78, drop_h * 0.82)
    angle = math.atan2(drop_h * 0.82, arm_len * 0.78) * (-y_dir)
    _add_box(
        bm,
        (x, y_wall_face + y_dir * (arm_len * 0.42), z_shelf_bottom - drop_h * 0.46),
        (thick * 0.85, strut_len, 0.012),
        mat_index=mat_index,
        rot_euler=(angle, 0.0, 0.0),
    )


class MaterialLibrary:
    """Caches Blender PBR materials with packed Albedo, Roughness, and Normal maps."""

    def __init__(self) -> None:
        self._cache: dict[tuple, bpy.types.Material] = {}
        self._images: dict[tuple[str, str], bpy.types.Image] = {}

    def _load_packed_image(self, image_path: str, colorspace: str = "sRGB") -> bpy.types.Image:
        cache_key = (image_path, colorspace)
        if cache_key in self._images:
            return self._images[cache_key]
        img = bpy.data.images.load(image_path, check_existing=True)
        try:
            img.colorspace_settings.name = colorspace
        except Exception:
            pass
        if not img.packed_file:
            img.pack()
        self._images[cache_key] = img
        return img

    def get(
        self,
        name: str,
        tex_spec: dict[str, str] | str,
        roughness: float = 0.55,
        metallic: float = 0.0,
        alpha: float = 1.0,
        emission_strength: float = 0.0,
        normal_strength: float = 0.55,
        coat_weight: float = 0.0,
        ior: float = 1.48,
    ) -> bpy.types.Material:
        if isinstance(tex_spec, str):
            albedo_path = tex_spec
            rough_path = None
            normal_path = None
        else:
            albedo_path = tex_spec["albedo"]
            rough_path = tex_spec.get("roughness")
            normal_path = tex_spec.get("normal")

        key = (
            name,
            albedo_path,
            rough_path,
            normal_path,
            round(roughness, 2),
            round(metallic, 2),
            round(alpha, 2),
            round(emission_strength, 2),
            round(normal_strength, 2),
            round(coat_weight, 2),
        )
        if key in self._cache:
            return self._cache[key]

        mat = bpy.data.materials.new(name=name)
        if mat.node_tree is None:
            mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()

        output = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

        tex_albedo = nt.nodes.new("ShaderNodeTexImage")
        tex_albedo.image = self._load_packed_image(albedo_path, "sRGB")
        nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

        if rough_path:
            tex_rough = nt.nodes.new("ShaderNodeTexImage")
            tex_rough.image = self._load_packed_image(rough_path, "Non-Color")
            nt.links.new(tex_rough.outputs["Color"], bsdf.inputs["Roughness"])
        else:
            bsdf.inputs["Roughness"].default_value = roughness

        if normal_path and normal_strength > 0.0:
            tex_norm = nt.nodes.new("ShaderNodeTexImage")
            tex_norm.image = self._load_packed_image(normal_path, "Non-Color")
            norm_node = nt.nodes.new("ShaderNodeNormalMap")
            norm_node.inputs["Strength"].default_value = normal_strength
            nt.links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
            nt.links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Alpha"].default_value = alpha
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = ior
        if "Coat Weight" in bsdf.inputs and coat_weight > 0.0:
            bsdf.inputs["Coat Weight"].default_value = coat_weight
            bsdf.inputs["Coat Roughness"].default_value = 0.08

        if alpha < 0.99 and hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

        if emission_strength > 0.0:
            nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emission_strength

        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
        self._cache[key] = mat
        return mat


def _create_mesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    materials: list[bpy.types.Material],
    collection: bpy.types.Collection,
    uv_scale_x: float = 1.0,
    uv_scale_y: float = 1.0,
    normalize_uv_01: bool = False,
) -> bpy.types.Object:
    _apply_box_uvs(bm, scale_x=uv_scale_x, scale_y=uv_scale_y, normalize_01=normalize_uv_01)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for mat in materials:
        mesh.materials.append(mat)

    obj = bpy.data.objects.new(name, mesh)
    _link_object(obj, collection)
    return obj


def _material_props(material_name: str) -> tuple[float, float, float]:
    """Return (roughness, metallic, coat_weight) for a material keyword."""
    m = (material_name or "").lower()
    if "stainless" in m or "steel" in m or "chrome" in m:
        return (0.28, 0.85, 0.1)
    if "metal" in m:
        return (0.42, 0.45, 0.05)
    if "stone" in m or "granite" in m:
        return (0.26, 0.02, 0.35)
    if "wood" in m or "laminate" in m:
        return (0.44, 0.0, 0.08)
    if "acrylic" in m or "plastic" in m:
        return (0.34, 0.0, 0.15)
    return (0.72, 0.0, 0.0)


# ---------------------------------------------------------------------------
# Detailed Reusable 3D Product Mesh Library
# ---------------------------------------------------------------------------


class ProductAssetLibrary:
    """Creates reusable contoured 3D Indian grocery product meshes shared via instancing."""

    def __init__(self, mat_lib: MaterialLibrary, prod_textures: dict, coll: bpy.types.Collection) -> None:
        self.mat_lib = mat_lib
        self.prod_textures = prod_textures
        self.coll = coll
        self._mesh_cache: dict[tuple, bpy.types.Mesh] = {}
        self._fallback_tex = next(iter(prod_textures.values()))

    def _resolve_texture(self, shape: str, primary_hex: str, secondary_hex: str):
        key = f"{shape}:{primary_hex}:{secondary_hex}"
        if key in self.prod_textures:
            return self.prod_textures[key]
        for k, spec in self.prod_textures.items():
            if k.startswith(f"{shape}:{primary_hex}:"):
                return spec
        for k, spec in self.prod_textures.items():
            if k.startswith(f"{shape}:"):
                return spec
        return self._fallback_tex

    def get_product_mesh(
        self,
        shape: str,
        primary_hex: str,
        secondary_hex: str,
        scale_w: float,
        scale_d: float,
        scale_h: float,
    ) -> bpy.types.Mesh:
        tex_spec = self._resolve_texture(shape, primary_hex, secondary_hex)
        albedo_key = tex_spec["albedo"] if isinstance(tex_spec, dict) else str(tex_spec)
        cache_key = (shape, albedo_key, round(scale_w, 3), round(scale_d, 3), round(scale_h, 3))
        if cache_key in self._mesh_cache:
            return self._mesh_cache[cache_key]

        digest = hashlib.md5(f"{shape}:{albedo_key}:{scale_w:.3f}:{scale_h:.3f}".encode()).hexdigest()[:10]
        bm = bmesh.new()
        w, d, h = scale_w, scale_d, scale_h

        if shape == "bottle":
            # Realistic 1L cooking oil / beverage PET bottle profile
            r = min(w, d) * 0.48
            profile = [
                (r * 0.85, 0.0),
                (r * 0.98, h * 0.04),
                (r * 0.98, h * 0.38),
                (r * 0.90, h * 0.46),
                (r * 0.97, h * 0.56),
                (r * 0.95, h * 0.68),
                (r * 0.56, h * 0.81),
                (r * 0.34, h * 0.87),
                (r * 0.34, h * 0.92),
                (r * 0.38, h * 0.93),
                (r * 0.38, h * 1.00),
            ]
            _add_lathe_profile(bm, profile, segments=16, mat_index=0, smooth=True)
        elif shape == "jerrycan":
            # 5L oil jerrycan with top neck + side handle cutout impression
            _add_beveled_box(bm, (0.0, 0.0, h * 0.43), (w, d, h * 0.86), bevel=0.014, segments=2, mat_index=0)
            _add_cylinder(bm, (w * 0.18, 0.0, h * 0.92), w * 0.15, w * 0.14, h * 0.14, segments=12, mat_index=0)
        elif shape == "shampoo_bottle":
            # Flattened oval personal-care bottle with pump/flip neck
            r = w * 0.48
            profile = [
                (r * 0.82, 0.0),
                (r * 0.98, h * 0.10),
                (r * 0.95, h * 0.72),
                (r * 0.46, h * 0.84),
                (r * 0.24, h * 0.88),
                (r * 0.24, h * 0.96),
                (r * 0.28, h * 1.00),
            ]
            _add_lathe_profile(bm, profile, segments=14, scale_xy=(1.0, min(0.75, d / max(1e-4, w))), mat_index=0, smooth=True)
        elif shape == "can":
            r = min(w, d) * 0.47
            profile = [
                (r * 0.86, 0.0),
                (r * 1.0, h * 0.06),
                (r * 1.0, h * 0.88),
                (r * 0.88, h * 0.96),
                (r * 0.90, h * 1.00),
            ]
            _add_lathe_profile(bm, profile, segments=16, mat_index=0, smooth=True)
        elif shape == "jar":
            r = min(w, d) * 0.48
            profile = [
                (r * 0.88, 0.0),
                (r * 0.98, h * 0.05),
                (r * 0.98, h * 0.76),
                (r * 0.84, h * 0.84),
                (r * 0.88, h * 0.86),
                (r * 0.88, h * 1.00),
            ]
            _add_lathe_profile(bm, profile, segments=16, mat_index=0, smooth=True)
        elif shape in ("pouch", "dal_pouch"):
            _add_pillow_pouch(bm, w, d, h, tilt_deg=7.0 if shape == "pouch" else 4.0, mat_index=0)
        elif shape == "packet_stack":
            # Stack of 2-3 flat biscuit/noodle packets
            pack_h = h / 3.0
            for lv in range(3):
                off_x = (lv % 2 - 0.5) * 0.005
                _add_beveled_box(
                    bm,
                    (off_x, 0.0, lv * pack_h + pack_h * 0.48),
                    (w, d, pack_h * 0.92),
                    bevel=0.005,
                    segments=2,
                    mat_index=0,
                )
        elif shape == "sack":
            # Rounded organic 25kg rice/flour sack with top stitch lip
            r = w * 0.46
            scale_y = min(0.68, d / max(1e-4, w))
            profile = [
                (r * 0.82, 0.0),
                (r * 1.02, h * 0.14),
                (r * 1.04, h * 0.45),
                (r * 0.96, h * 0.75),
                (r * 0.84, h * 0.92),
                (r * 0.88, h * 1.00),
            ]
            _add_lathe_profile(bm, profile, segments=14, scale_xy=(1.0, scale_y), mat_index=0, smooth=True)
        elif shape == "crate":
            _add_beveled_box(bm, (0.0, 0.0, h * 0.38), (w, d, h * 0.76), bevel=0.006, segments=1, mat_index=0)
            for px in (-w * 0.22, 0.0, w * 0.22):
                for py in (-d * 0.18, d * 0.18):
                    _add_cylinder(bm, (px, py, h * 0.78), w * 0.14, w * 0.12, h * 0.14, segments=10, mat_index=0)
        else:  # beveled retail carton box
            _add_beveled_box(bm, (0.0, 0.0, h * 0.5), (w, d, h), bevel=0.004, segments=2, mat_index=0)

        _apply_box_uvs(bm, normalize_01=True)
        mesh = bpy.data.meshes.new(f"Product_{shape}_{digest}")
        bm.to_mesh(mesh)
        bm.free()

        is_glass_pet = shape in ("bottle", "jar", "dal_pouch")
        alpha = 0.84 if shape in ("bottle", "jar") else (0.90 if shape == "dal_pouch" else 1.0)
        rough = 0.14 if is_glass_pet else (0.28 if shape in ("can", "pouch") else 0.52)
        metal = 0.35 if shape == "can" else 0.0
        coat = 0.45 if is_glass_pet or shape == "pouch" else 0.0

        mat = self.mat_lib.get(
            f"ProdMat_{shape}_{digest}",
            tex_spec,
            roughness=rough,
            metallic=metal,
            alpha=alpha,
            normal_strength=0.45,
            coat_weight=coat,
        )
        mesh.materials.append(mat)
        self._mesh_cache[cache_key] = mesh
        return mesh

    def populate_shelf_surface(
        self,
        parent_obj: bpy.types.Object,
        products: list[dict],
        x_span: float,
        y_center: float,
        y_depth: float,
        z_surface: float,
        headroom: float,
        prefix: str,
        seed_offset: int = 0,
        allow_sparse_gaps: bool = True,
    ) -> None:
        """Place realistic clustered grocery items with natural retail spacing."""
        if x_span < 0.25 or headroom < 0.12:
            return

        default_groups = [
            {"shape": "bottle", "colors_hex": ["#D69E2E", "#B9382C"], "density": "medium"},
            {"shape": "pouch", "colors_hex": ["#B91C1C", "#D97706"], "density": "medium"},
            {"shape": "dal_pouch", "colors_hex": ["#D49B35", "#2B5B3C"], "density": "medium"},
            {"shape": "packet_stack", "colors_hex": ["#C2410C", "#E5C158"], "density": "medium"},
            {"shape": "jar", "colors_hex": ["#9A3412", "#D9A441"], "density": "medium"},
            {"shape": "box", "colors_hex": ["#2563EB", "#D97706"], "density": "medium"},
        ]

        # Combine scene products with natural complementary Indian staples if very few groups provided
        groups = list(products or default_groups)
        if len(groups) <= 2 and allow_sparse_gaps:
            groups = groups + [
                {"shape": "dal_pouch", "colors_hex": ["#D49B35", "#2B5B3C"], "density": groups[0].get("density", "medium")},
                {"shape": "jar", "colors_hex": ["#9A3412", "#D9A441"], "density": groups[0].get("density", "medium")},
                {"shape": "packet_stack", "colors_hex": ["#C2410C", "#E5C158"], "density": groups[0].get("density", "medium")},
            ]

        rng = random.Random(hashlib.md5(f"{prefix}:{seed_offset}".encode()).hexdigest())
        usable_w = x_span - 0.12
        cursor_x = -usable_w * 0.5 + (rng.uniform(0.02, 0.10) if allow_sparse_gaps else 0.0)
        end_x = usable_w * 0.5 - 0.04
        idx = 0

        # Real Indian shop shelves arrange items in clusters of 2-4 identical items separated by small gaps
        while cursor_x < end_x - 0.08:
            grp = groups[(idx + seed_offset) % len(groups)]
            shape = grp.get("shape", "box")
            if shape == "sack":
                # 25kg sacks belong on floors or wide bottom bays, swap to dal_pouch on upper shelves
                if z_surface > 0.45:
                    shape = "dal_pouch"

            colors = grp.get("colors_hex") or ["#B9382C", "#D49B35"]
            c_idx = (idx + seed_offset) % len(colors)
            c1 = colors[c_idx]
            c2 = colors[(c_idx + 1) % len(colors)] if len(colors) > 1 else "#E5DFD3"

            if shape == "bottle":
                pw, pd = 0.074, 0.074
                ph = min(headroom * 0.78, 0.25)
                cluster_len = rng.randint(2, 4)
            elif shape == "jerrycan":
                pw, pd = 0.17, 0.13
                ph = min(headroom * 0.84, 0.29)
                cluster_len = rng.randint(1, 2)
            elif shape == "shampoo_bottle":
                pw, pd = 0.068, 0.048
                ph = min(headroom * 0.74, 0.22)
                cluster_len = rng.randint(2, 3)
            elif shape == "can":
                pw, pd = 0.066, 0.066
                ph = min(headroom * 0.65, 0.13)
                cluster_len = rng.randint(2, 4)
            elif shape == "jar":
                pw, pd = 0.088, 0.088
                ph = min(headroom * 0.68, 0.16)
                cluster_len = rng.randint(2, 3)
            elif shape in ("pouch", "dal_pouch"):
                pw, pd = 0.135, 0.068
                ph = min(headroom * 0.78, 0.21)
                cluster_len = rng.randint(2, 4)
            elif shape == "packet_stack":
                pw, pd = 0.16, 0.11
                ph = min(headroom * 0.62, 0.13)
                cluster_len = rng.randint(2, 3)
            elif shape in ("sack", "crate"):
                pw, pd = min(0.36, usable_w * 0.3), min(0.24, y_depth * 0.82)
                ph = min(headroom * 0.84, 0.42)
                cluster_len = rng.randint(1, 2)
            else:  # box
                pw, pd = 0.13, 0.075
                ph = min(headroom * 0.76, 0.20)
                cluster_len = rng.randint(2, 3)

            mesh = self.get_product_mesh(shape, c1, c2, pw, pd, ph)
            depth_rows = 2 if (y_depth >= 0.30 and shape in ("bottle", "can", "jar", "box", "shampoo_bottle")) else 1

            for item_i in range(cluster_len):
                if cursor_x + pw > end_x:
                    break
                for r_i in range(depth_rows):
                    row_y = y_center if depth_rows == 1 else y_center + (-0.045 if r_i == 0 else 0.055)
                    if abs(row_y - y_center) + pd * 0.5 > y_depth * 0.49:
                        continue
                    inst = bpy.data.objects.new(f"{prefix}_P_{idx}_{item_i}_{r_i}", mesh)
                    inst.parent = parent_obj
                    jitter_x = rng.uniform(-0.003, 0.003)
                    jitter_y = rng.uniform(-0.008, 0.008)
                    inst.location = (cursor_x + pw * 0.5 + jitter_x, row_y + jitter_y, z_surface)
                    inst.rotation_euler = (0.0, 0.0, math.radians(rng.uniform(-4.5, 4.5)))
                    _link_object(inst, self.coll)
                cursor_x += pw + 0.010

            density = grp.get("density", "medium")
            if allow_sparse_gaps:
                if density == "sparse":
                    cluster_gap = rng.uniform(0.14, 0.34)
                elif density == "dense":
                    cluster_gap = rng.uniform(0.03, 0.09)
                else:
                    cluster_gap = rng.uniform(0.07, 0.20)
            else:
                cluster_gap = 0.025
            cursor_x += cluster_gap
            idx += 1


# ---------------------------------------------------------------------------
# Architectural & Fixture Builders
# ---------------------------------------------------------------------------


def build_room_shell(scene: dict, textures: dict, mat_lib: MaterialLibrary, coll: bpy.types.Collection) -> None:
    room = scene["room"]
    w = float(room["width_m"])
    d = float(room["depth_m"])
    h = float(room["height_m"])
    hw, hd = w * 0.5, d * 0.5
    wall_t = 0.18

    # Polished ceramic tile floor with realistic tile-vs-grout roughness & normal maps
    floor_spec = room["floor"]
    tile_sz = max(0.35, float(floor_spec.get("tile_size_m") or 0.6))
    floor_mat = mat_lib.get(
        "Floor_Mat",
        textures["floor"],
        roughness=0.22,
        metallic=0.02,
        normal_strength=0.45,
        coat_weight=0.35,
    )
    bm_floor = bmesh.new()
    _add_box(bm_floor, (0.0, 0.0, -0.04), (w + wall_t * 2, d + wall_t * 2, 0.08), mat_index=0)
    # 1 repeat of floor.png contains 2x2 tiles -> scale UV by 1 / (tile_sz * 2)
    _create_mesh_object("Floor", bm_floor, [floor_mat], coll, uv_scale_x=0.5 / tile_sz, uv_scale_y=0.5 / tile_sz)

    # Matte painted plaster ceiling + subtle perimeter shadow reveal
    ceil_mat = mat_lib.get("Ceiling_Mat", textures["ceiling"], roughness=0.84, normal_strength=0.25)
    bm_ceil = bmesh.new()
    _add_box(bm_ceil, (0.0, 0.0, h + 0.05), (w + wall_t * 2, d + wall_t * 2, 0.10), mat_index=0)
    _create_mesh_object("Ceiling", bm_ceil, [ceil_mat], coll, uv_scale_x=0.45, uv_scale_y=0.45)

    frame_mat = mat_lib.get("StorefrontFrame_Mat", textures["anodized_frame"], roughness=0.34, metallic=0.72, normal_strength=0.25)
    chrome_mat = mat_lib.get("ChromeTrim_Mat", textures["chrome_trim"], roughness=0.25, metallic=0.85, normal_strength=0.2)
    glass_mat = mat_lib.get("StorefrontGlass_Mat", textures["glass_tint"], roughness=0.04, metallic=0.05, alpha=0.14, coat_weight=0.5)
    switch_mat = mat_lib.get("Switchboard_Mat", textures["light_emissive"], roughness=0.35)

    for wall in room["walls"]:
        side = wall["side"]
        w_mat = mat_lib.get(f"Wall_{side}_Mat", textures["walls"][side], roughness=0.82, normal_strength=0.35)
        bm = bmesh.new()

        has_ent = bool(wall.get("has_entrance"))
        has_win = bool(wall.get("has_window"))
        ent_w = float(wall.get("entrance_width_m") or 2.2)
        ent_off = float(wall.get("entrance_offset_x_m") or 0.0)
        door_h = min(2.35, h - 0.32)

        if side in ("back", "front"):
            wy = (hd + wall_t * 0.5) if side == "back" else (-hd - wall_t * 0.5)
            if not has_ent:
                _add_box(bm, (0.0, wy, h * 0.5), (w + wall_t * 2, wall_t, h), mat_index=0)
                # Subtle electrical outlet near back corner
                _add_beveled_box(bm, (hw * 0.45, hd - 0.01, 1.05), (0.14, 0.02, 0.09), bevel=0.003, mat_index=3)
            else:
                left_edge = -hw
                right_edge = hw
                open_left = max(left_edge + 0.25, ent_off - ent_w * 0.5)
                open_right = min(right_edge - 0.25, ent_off + ent_w * 0.5)

                for p_start, p_end in ((left_edge - wall_t, open_left), (open_right, right_edge + wall_t)):
                    pw = p_end - p_start
                    if pw > 0.05:
                        px = 0.5 * (p_start + p_end)
                        if has_win and pw > 0.65:
                            sill_h = 0.62
                            _add_box(bm, (px, wy, sill_h * 0.5), (pw, wall_t, sill_h), mat_index=0)
                            _add_box(bm, (px, wy, door_h + (h - door_h) * 0.5), (pw, wall_t, h - door_h), mat_index=0)
                            # Slim anodized aluminum window mullions & clear glass pane
                            _add_box(bm, (px, wy, sill_h + 0.02), (pw - 0.04, 0.045, 0.04), mat_index=1)
                            _add_box(bm, (px, wy, door_h - 0.02), (pw - 0.04, 0.045, 0.04), mat_index=1)
                            _add_box(bm, (px, wy, sill_h + (door_h - sill_h) * 0.5), (pw - 0.06, 0.012, door_h - sill_h - 0.04), mat_index=2)
                            _add_box(bm, (p_start + 0.025, wy, h * 0.5), (0.045, wall_t * 0.7, h), mat_index=1)
                            _add_box(bm, (p_end - 0.025, wy, h * 0.5), (0.045, wall_t * 0.7, h), mat_index=1)
                        else:
                            _add_box(bm, (px, wy, h * 0.5), (pw, wall_t, h), mat_index=0)

                lintel_h = h - door_h
                if lintel_h > 0.05:
                    _add_box(bm, (0.5 * (open_left + open_right), wy, door_h + lintel_h * 0.5), (open_right - open_left, wall_t, lintel_h), mat_index=0)
                # Slim dark anodized doorway frame
                _add_box(bm, (open_left, wy, door_h * 0.5), (0.045, wall_t + 0.015, door_h), mat_index=1)
                _add_box(bm, (open_right, wy, door_h * 0.5), (0.045, wall_t + 0.015, door_h), mat_index=1)
                _add_box(bm, (0.5 * (open_left + open_right), wy, door_h), (open_right - open_left + 0.05, wall_t + 0.015, 0.05), mat_index=1)
                # Glass door leaf propped slightly open on left side + stainless push handle
                leaf_w = min(0.95, (open_right - open_left) * 0.48)
                _add_box(bm, (open_left + leaf_w * 0.5, wy + 0.02, door_h * 0.5), (leaf_w, 0.014, door_h - 0.05), mat_index=2)
                _add_cylinder(bm, (open_left + leaf_w - 0.08, wy - 0.02, 1.05), 0.012, 0.012, 0.42, segments=10, mat_index=4)

            _create_mesh_object(f"Wall_{side.capitalize()}", bm, [w_mat, frame_mat, glass_mat, switch_mat, chrome_mat], coll, uv_scale_x=0.32, uv_scale_y=1.0 / h)

        else:
            wx = (-hw - wall_t * 0.5) if side == "left" else (hw + wall_t * 0.5)
            inward_sign = 1.0 if side == "left" else -1.0
            _add_box(bm, (wx, 0.0, h * 0.5), (wall_t, d, h), mat_index=0)
            # Structural concrete wall pilaster column(s) along long side walls (like photos 03, 04, 05)
            if d >= 5.2:
                for col_y in (-d * 0.05,) if d < 7.2 else (-d * 0.28, d * 0.16):
                    _add_box(bm, (-hw * inward_sign * -1.0 + inward_sign * 0.045, col_y, h * 0.5), (0.09, 0.26, h), mat_index=0)
            # Wall electrical switchboard plate near front entrance
            _add_beveled_box(bm, ((-hw if side == "left" else hw) + inward_sign * 0.012, -hd + 0.65, 1.32), (0.022, 0.16, 0.11), bevel=0.003, mat_index=1)
            _create_mesh_object(f"Wall_{side.capitalize()}", bm, [w_mat, switch_mat], coll, uv_scale_x=0.32, uv_scale_y=1.0 / h)


def build_wall_shelf(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    prod_lib: ProductAssetLibrary,
    coll: bpy.types.Collection,
) -> None:
    """Build realistic Indian grocery slotted upright + cantilever bracket wall shelving."""
    oid = obj_spec["id"]
    w, d, h = obj_spec["width_m"], obj_spec["depth_m"], obj_spec["height_m"]
    levels = max(3, min(7, int(obj_spec.get("shelf_levels") or 5)))
    shelf_style = (obj_spec.get("shelf_style") or "open_wall_bracket").lower()
    rough, metal, coat = _material_props(obj_spec.get("material", "laminate_wood"))

    m_board = mat_lib.get(
        f"Mat_{oid}_Board",
        tex_entry["primary"],
        roughness=0.44,
        metallic=0.0,
        normal_strength=0.4,
        coat_weight=0.08,
    )
    m_bracket = mat_lib.get(
        f"Mat_{oid}_Metal",
        textures.get("powder_black", tex_entry["secondary"]),
        roughness=0.42,
        metallic=0.55,
        normal_strength=0.35,
    )

    bm = bmesh.new()
    upright_w = 0.036
    upright_d = 0.024
    board_t = 0.024
    is_closed_back = shelf_style == "closed_back_unit"

    # Vertical slotted upright channels along the wall side (+d/2)
    bays = max(2, int(round(w / 1.05)))
    upright_xs = [-w * 0.5 + upright_w * 0.5 + (i / bays) * (w - upright_w) for i in range(bays + 1)]
    wall_y = d * 0.5 - upright_d * 0.5
    base_start_z = 0.32 if not is_closed_back else 0.08

    if is_closed_back:
        _add_box(bm, (0.0, d * 0.5 - 0.015, h * 0.5), (w, 0.028, h), mat_index=1)
        _add_beveled_box(bm, (0.0, 0.0, 0.045), (w, d, 0.09), bevel=0.004, mat_index=1)
        for ux in upright_xs:
            _add_beveled_box(bm, (ux, 0.0, h * 0.5), (upright_w, d * 0.94, h), bevel=0.003, mat_index=1)
    else:
        # Open wall-mounted slotted uprights bolted flush to wall
        for ux in upright_xs:
            _add_beveled_box(
                bm,
                (ux, wall_y, base_start_z - 0.14 + (h - base_start_z + 0.14) * 0.5),
                (upright_w, upright_d, h - base_start_z + 0.14),
                bevel=0.003,
                mat_index=1,
            )

    # Shelf boards & triangular cantilever brackets
    top_z = min(h - 0.08, 2.25)
    step_z = (top_z - base_start_z) / max(1, levels - 1) if levels > 1 else 0.42
    shelf_z_positions: list[float] = []

    for lv in range(levels):
        sz = base_start_z + lv * step_z
        board_y = -upright_d * 0.35
        board_d = d - upright_d * 0.5
        _add_beveled_box(
            bm,
            (0.0, board_y, sz + board_t * 0.5),
            (w, board_d, board_t),
            bevel=0.004,
            segments=2,
            mat_index=0,
        )
        # Subtle anodized/dark front edge trim
        _add_box(bm, (0.0, board_y - board_d * 0.5 + 0.004, sz + board_t * 0.5), (w, 0.008, board_t * 0.85), mat_index=1)

        if not is_closed_back:
            for ux in upright_xs:
                _add_cantilever_bracket(
                    bm,
                    x=ux,
                    y_wall_face=wall_y - upright_d * 0.5,
                    y_dir=-1.0,
                    z_shelf_bottom=sz,
                    shelf_depth=board_d,
                    mat_index=1,
                )

        shelf_z_positions.append(sz + board_t)

    shelf_obj = _create_mesh_object(f"Shelf_{oid}", bm, [m_board, m_bracket], coll, uv_scale_x=0.7, uv_scale_y=0.7)
    shelf_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    shelf_obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    # Populate each shelf level with realistically clustered products
    for lv, z_surf in enumerate(shelf_z_positions):
        headroom = step_z - board_t - 0.025 if lv < levels - 1 else 0.38
        prod_lib.populate_shelf_surface(
            parent_obj=shelf_obj,
            products=obj_spec.get("products") or [],
            x_span=w - 0.08,
            y_center=-upright_d * 0.35,
            y_depth=d - upright_d - 0.03,
            z_surface=z_surf,
            headroom=headroom,
            prefix=f"S_{oid}_L{lv}",
            seed_offset=lv,
            allow_sparse_gaps=True,
        )

    # Place a realistic 25kg rice/flour sack cleanly alongside the end of the shelf (without clipping lower shelf)
    if not is_closed_back and w >= 2.5 and obj_spec.get("rotation_z_deg", 0.0) == 0.0:
        sack_mesh = prod_lib.get_product_mesh("sack", "#D6CEC0", "#2E6F40", 0.34, 0.18, 0.46)
        sack = bpy.data.objects.new(f"FloorSack_{oid}", sack_mesh)
        sack.parent = shelf_obj
        sack.location = (w * 0.5 + 0.24, -0.02, 0.0)
        sack.rotation_euler = (0.0, 0.0, math.radians(-10.0))
        _link_object(sack, coll)


def build_central_rack(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    prod_lib: ProductAssetLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    w, d, h = obj_spec["width_m"], obj_spec["depth_m"], obj_spec["height_m"]
    levels = max(2, min(6, int(obj_spec.get("shelf_levels") or 4)))
    rough, metal, coat = _material_props(obj_spec.get("material", "laminate_wood"))

    m_prim = mat_lib.get(f"Mat_{oid}_P", tex_entry["primary"], roughness=rough, metallic=metal, normal_strength=0.45, coat_weight=coat)
    m_frame = mat_lib.get(f"Mat_{oid}_F", textures.get("powder_black", tex_entry["secondary"]), roughness=0.42, metallic=0.5, normal_strength=0.35)

    bm = bmesh.new()
    plinth_h = 0.08
    spine_t = 0.032
    board_t = 0.024

    _add_beveled_box(bm, (0.0, 0.0, plinth_h * 0.5), (w * 0.98, d * 0.92, plinth_h), bevel=0.004, mat_index=1)
    _add_box(bm, (0.0, 0.0, h * 0.5), (w - 0.04, spine_t, h), mat_index=1)
    for ex in (-w * 0.5 + 0.02, w * 0.5 - 0.02):
        _add_beveled_box(bm, (ex, 0.0, h * 0.5), (0.038, d * 0.65, h), bevel=0.004, mat_index=1)

    usable_h = h - plinth_h - 0.06
    step_z = usable_h / levels
    side_depth = max(0.16, (d - spine_t) * 0.5)
    shelf_surfaces: list[tuple[int, float, float, float]] = []

    for lv in range(levels):
        sz = plinth_h + lv * step_z
        taper = 1.0 - (lv / max(1, levels)) * 0.20
        cur_side_d = side_depth * taper
        for sign in (-1.0, 1.0):
            cy = sign * (spine_t * 0.5 + cur_side_d * 0.5)
            _add_beveled_box(bm, (0.0, cy, sz + board_t * 0.5), (w - 0.05, cur_side_d, board_t), bevel=0.004, mat_index=0)
            lip_y = sign * (spine_t * 0.5 + cur_side_d - 0.006)
            _add_box(bm, (0.0, lip_y, sz + board_t * 0.5), (w - 0.05, 0.012, board_t * 0.9), mat_index=1)
            shelf_surfaces.append((lv, cy, cur_side_d - 0.03, sz + board_t))

    rack_obj = _create_mesh_object(f"Rack_{oid}", bm, [m_prim, m_frame], coll, uv_scale_x=0.7, uv_scale_y=0.7)
    rack_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    rack_obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    for idx, (lv, cy, sd, z_surf) in enumerate(shelf_surfaces):
        prod_lib.populate_shelf_surface(
            parent_obj=rack_obj,
            products=obj_spec.get("products") or [],
            x_span=w - 0.12,
            y_center=cy,
            y_depth=sd,
            z_surface=z_surf,
            headroom=step_z - board_t - 0.02,
            prefix=f"R_{oid}_{idx}",
            seed_offset=lv + idx,
            allow_sparse_gaps=True,
        )


def build_billing_counter(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    prod_lib: ProductAssetLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    w, d, h = obj_spec["width_m"], obj_spec["depth_m"], obj_spec["height_m"]
    has_glass = bool(obj_spec.get("has_glass_front", False))

    m_body = mat_lib.get(f"Mat_{oid}_Body", tex_entry["primary"], roughness=0.58, normal_strength=0.3)
    m_top = mat_lib.get(
        f"Mat_{oid}_Top",
        tex_entry.get("countertop", textures["stone_counter"]),
        roughness=0.25,
        normal_strength=0.45,
        coat_weight=0.35,
    )
    m_dark = mat_lib.get("CounterChair_Mat", textures["powder_black"], roughness=0.48, metallic=0.25, normal_strength=0.4)
    m_tray = mat_lib.get("CounterTray_Mat", tex_entry["secondary"], roughness=0.42, normal_strength=0.3)
    m_glass = mat_lib.get("CounterGlass_Mat", textures["glass_tint"], roughness=0.05, alpha=0.20, coat_weight=0.5)
    m_qr = mat_lib.get("CounterQR_Mat", textures["light_emissive"], roughness=0.25)

    bm = bmesh.new()
    top_t = 0.038
    plinth_h = 0.06
    body_h = h - top_t - plinth_h

    # Recessed toe-kick plinth + beveled cabinet body + overhanging granite countertop
    _add_box(bm, (0.0, 0.02, plinth_h * 0.5), (w * 0.94, d * 0.88, plinth_h), mat_index=2)
    if has_glass and w >= 1.0:
        lower_h = body_h * 0.52
        upper_h = body_h - lower_h
        _add_beveled_box(bm, (0.0, 0.0, plinth_h + lower_h * 0.5), (w, d, lower_h), bevel=0.004, mat_index=0)
        _add_beveled_box(bm, (0.0, d * 0.24, plinth_h + lower_h + upper_h * 0.5), (w, d * 0.52, upper_h), bevel=0.004, mat_index=0)
        _add_box(bm, (0.0, -d * 0.48, plinth_h + lower_h + upper_h * 0.5), (w - 0.08, 0.016, upper_h - 0.04), mat_index=4)
    else:
        _add_beveled_box(bm, (0.0, 0.0, plinth_h + body_h * 0.5), (w, d, body_h), bevel=0.005, mat_index=0)

    # Granite/stone countertop with bullnose overhang
    _add_beveled_box(bm, (0.0, 0.0, h - top_t * 0.5), (w + 0.05, d + 0.05, top_t), bevel=0.007, segments=2, mat_index=1)

    m_steel = mat_lib.get("CounterSteel_Mat", textures["chrome_trim"], roughness=0.22, metallic=0.88)

    def _flat_emissive_mat(name: str, base_rgba: tuple[float, float, float, float], emit_rgba: tuple[float, float, float, float], strength: float) -> bpy.types.Material:
        if name in bpy.data.materials:
            return bpy.data.materials[name]
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = base_rgba
            bsdf.inputs["Roughness"].default_value = 0.16
            bsdf.inputs["Emission Color"].default_value = emit_rgba
            bsdf.inputs["Emission Strength"].default_value = strength
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = 0.45
        return mat

    m_pos_screen = _flat_emissive_mat(
        "CounterPOSScreen_Mat",
        (0.08, 0.22, 0.34, 1.0),
        (0.14, 0.46, 0.72, 1.0),
        0.85,
    )
    m_scale_led = _flat_emissive_mat(
        "CounterScaleLED_Mat",
        (0.03, 0.16, 0.07, 1.0),
        (0.16, 0.85, 0.38, 1.0),
        1.15,
    )

    # Compact organizer tray + small UPI QR standee on left side of countertop
    tray_x = -min(w * 0.31, 0.44) if w >= 1.25 else -min(w * 0.24, 0.30)
    _add_beveled_box(bm, (tray_x, -d * 0.12, h + 0.022), (0.20, 0.16, 0.044), bevel=0.004, mat_index=3)
    qr_x = tray_x + 0.17
    _add_beveled_box(bm, (qr_x, -d * 0.15, h + 0.008), (0.095, 0.06, 0.016), bevel=0.002, mat_index=2)
    _add_beveled_box(bm, (qr_x, -d * 0.15, h + 0.078), (0.090, 0.014, 0.125), bevel=0.002, mat_index=5, rot_euler=(math.radians(-12.0), 0.0, 0.0))

    # POS billing terminal (cash drawer, tilted touchscreen toward shopkeeper, thermal receipt printer)
    pos_x = -0.02 if w >= 1.15 else 0.0
    pos_y = 0.04
    _add_beveled_box(bm, (pos_x, pos_y, h + 0.038), (0.34, 0.30, 0.076), bevel=0.005, mat_index=2)
    _add_beveled_box(bm, (pos_x, pos_y + 0.04, h + 0.155), (0.055, 0.055, 0.16), bevel=0.004, mat_index=2)
    _add_beveled_box(bm, (pos_x, pos_y + 0.01, h + 0.275), (0.30, 0.026, 0.20), bevel=0.004, mat_index=2, rot_euler=(math.radians(18.0), 0.0, 0.0))
    _add_box(bm, (pos_x, pos_y + 0.023, h + 0.279), (0.275, 0.008, 0.175), mat_index=7, rot_euler=(math.radians(18.0), 0.0, 0.0))
    _add_box(bm, (pos_x, pos_y - 0.005, h + 0.235), (0.14, 0.010, 0.055), mat_index=8, rot_euler=(math.radians(18.0), 0.0, 0.0))
    if w >= 1.1:
        # Thermal receipt printer beside cash drawer
        _add_beveled_box(bm, (pos_x - 0.24, pos_y + 0.02, h + 0.046), (0.115, 0.145, 0.092), bevel=0.005, mat_index=2)
        _add_box(bm, (pos_x - 0.24, pos_y + 0.01, h + 0.095), (0.068, 0.012, 0.018), mat_index=5)
        # Handheld barcode scanner resting on countertop
        _add_cylinder(bm, (pos_x + 0.21, pos_y - 0.04, h + 0.028), 0.022, 0.024, 0.13, segments=12, rot_euler=(math.radians(80.0), 0.0, math.radians(-20.0)), mat_index=2)
        _add_beveled_box(bm, (pos_x + 0.22, pos_y - 0.10, h + 0.048), (0.052, 0.068, 0.036), bevel=0.004, mat_index=2)

    # Digital weighing scale with stainless-steel platter and dual LED pole readout
    scale_x = min(w * 0.32, 0.44) if w >= 1.1 else min(w * 0.26, 0.30)
    scale_y = -d * 0.04
    _add_beveled_box(bm, (scale_x, scale_y, h + 0.032), (0.26, 0.28, 0.064), bevel=0.005, mat_index=3)
    _add_beveled_box(bm, (scale_x, scale_y + 0.012, h + 0.072), (0.24, 0.215, 0.014), bevel=0.003, mat_index=6)
    _add_box(bm, (scale_x, scale_y - 0.136, h + 0.038), (0.16, 0.012, 0.032), mat_index=8, rot_euler=(math.radians(-18.0), 0.0, 0.0))
    _add_cylinder(bm, (scale_x + 0.09, scale_y + 0.11, h + 0.19), 0.013, 0.013, 0.29, segments=12, mat_index=6)
    _add_beveled_box(bm, (scale_x + 0.04, scale_y + 0.11, h + 0.34), (0.16, 0.032, 0.072), bevel=0.004, mat_index=2)
    _add_box(bm, (scale_x + 0.04, scale_y + 0.092, h + 0.34), (0.135, 0.008, 0.042), mat_index=8)
    _add_box(bm, (scale_x + 0.04, scale_y + 0.128, h + 0.34), (0.135, 0.008, 0.042), mat_index=8)

    # Ergonomic black office chair offset behind counter end so standing shopkeeper center remains clear
    chair_x = -min(w * 0.33, 0.44) if w >= 1.1 else -min(w * 0.25, 0.30)
    chair_y = d * 0.5 + 0.46
    _add_beveled_box(bm, (chair_x, chair_y, 0.46), (0.44, 0.42, 0.065), bevel=0.018, segments=2, mat_index=2)
    _add_beveled_box(bm, (chair_x, chair_y + 0.19, 0.78), (0.42, 0.06, 0.46), bevel=0.018, segments=2, mat_index=2, rot_euler=(math.radians(6.0), 0.0, 0.0))
    _add_cylinder(bm, (chair_x, chair_y, 0.25), 0.026, 0.026, 0.38, segments=12, mat_index=2)
    for leg in range(5):
        ang = math.radians(leg * 72.0)
        _add_box(bm, (chair_x + math.cos(ang) * 0.15, chair_y + math.sin(ang) * 0.15, 0.055), (0.28, 0.032, 0.028), mat_index=2, rot_euler=(0.0, 0.0, ang))

    counter_obj = _create_mesh_object(f"BillingCounter_{oid}", bm, [m_body, m_top, m_dark, m_tray, m_glass, m_qr, m_steel, m_pos_screen, m_scale_led], coll, uv_scale_x=0.8, uv_scale_y=0.8)
    counter_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    counter_obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    # Small sanitizer/spray bottles inside counter tray
    if w >= 0.9:
        bottle_mesh = prod_lib.get_product_mesh("shampoo_bottle", "#0F766E", "#E5DFD3", 0.055, 0.045, 0.15)
        for idx, bx in enumerate((tray_x - 0.035, tray_x + 0.035)):
            b_obj = bpy.data.objects.new(f"CounterBottle_{oid}_{idx}", bottle_mesh)
            b_obj.parent = counter_obj
            b_obj.location = (bx, -d * 0.12, h + 0.044)
            _link_object(b_obj, coll)


def build_refrigerator(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    prod_lib: ProductAssetLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    w, d, h = obj_spec["width_m"], obj_spec["depth_m"], obj_spec["height_m"]
    doors = max(1, min(3, int(obj_spec.get("door_count") or (2 if w >= 1.1 else 1))))
    levels = max(4, min(6, int(obj_spec.get("shelf_levels") or 5)))

    m_body = mat_lib.get(f"Mat_{oid}_Body", tex_entry["primary"], roughness=0.28, metallic=0.48, normal_strength=0.35, coat_weight=0.2)
    m_frame = mat_lib.get(f"Mat_{oid}_Frame", textures.get("powder_black", tex_entry["secondary"]), roughness=0.36, metallic=0.65, normal_strength=0.3)
    m_chrome = mat_lib.get("FridgeWire_Mat", textures["chrome_trim"], roughness=0.24, metallic=0.85)
    m_interior_lit = mat_lib.get("FridgeInterior_Mat", textures["light_emissive"], roughness=0.45, emission_strength=0.30)
    m_glass = mat_lib.get("FridgeGlass_Mat", textures["glass_tint"], roughness=0.04, alpha=0.17, coat_weight=0.6)
    m_header = mat_lib.get(
        f"Mat_{oid}_Header",
        tex_entry.get("header", tex_entry["primary"]),
        roughness=0.25,
        emission_strength=1.1,
    )

    bm = bmesh.new()
    wall_t = 0.052
    base_h = 0.22
    header_h = min(0.16, h * 0.09)
    interior_h = h - base_h - header_h - 0.03

    # Lower compressor compartment with real horizontal ventilation louver slats
    _add_beveled_box(bm, (0.0, 0.015, base_h * 0.5), (w, d - 0.03, base_h), bevel=0.005, mat_index=0)
    for slat in range(5):
        sz = 0.04 + slat * ((base_h - 0.07) / 4.0)
        _add_box(bm, (0.0, -d * 0.5 + 0.018, sz), (w - 0.08, 0.018, 0.012), mat_index=1)

    # Outer cabinet walls & bright LED-lit interior liner
    _add_beveled_box(bm, (-w * 0.5 + wall_t * 0.5, 0.0, base_h + interior_h * 0.5), (wall_t, d, interior_h), bevel=0.004, mat_index=0)
    _add_beveled_box(bm, (w * 0.5 - wall_t * 0.5, 0.0, base_h + interior_h * 0.5), (wall_t, d, interior_h), bevel=0.004, mat_index=0)
    _add_box(bm, (0.0, d * 0.5 - wall_t * 0.5, base_h + interior_h * 0.5), (w - wall_t * 2, wall_t, interior_h), mat_index=3)
    _add_box(bm, (0.0, 0.0, h - header_h - 0.015), (w, d, 0.03), mat_index=0)
    _add_box(bm, (0.0, 0.0, base_h + 0.012), (w - wall_t * 2, d - wall_t, 0.024), mat_index=3)

    # Top illuminated fascia strip
    _add_beveled_box(bm, (0.0, 0.0, h - header_h * 0.5), (w, d, header_h), bevel=0.004, mat_index=0)
    _add_box(bm, (0.0, -d * 0.5 - 0.004, h - header_h * 0.5), (w - 0.06, 0.012, header_h - 0.035), mat_index=5)

    # Chrome wire rack shelves inside fridge
    inner_w = w - wall_t * 2
    inner_d = d - wall_t - 0.07
    step_z = (interior_h - 0.05) / levels
    shelf_surfaces: list[float] = []
    for lv in range(levels):
        sz = base_h + 0.025 + lv * step_z
        _add_box(bm, (0.0, -inner_d * 0.48, sz), (inner_w - 0.02, 0.014, 0.014), mat_index=2)
        _add_box(bm, (0.0, inner_d * 0.46, sz), (inner_w - 0.02, 0.014, 0.014), mat_index=2)
        for wire_y in (-0.30, -0.10, 0.10, 0.30):
            _add_box(bm, (0.0, wire_y * inner_d, sz), (inner_w - 0.02, 0.008, 0.008), mat_index=2)
        shelf_surfaces.append(sz + 0.008)

    # Framed glass doors + slim handles
    door_w = (w - 0.05) / doors
    for d_idx in range(doors):
        dx = -w * 0.5 + 0.025 + door_w * (d_idx + 0.5)
        dy = -d * 0.5 + 0.014
        dz = base_h + interior_h * 0.5
        _add_box(bm, (dx - door_w * 0.5 + 0.018, dy, dz), (0.032, 0.026, interior_h), mat_index=1)
        _add_box(bm, (dx + door_w * 0.5 - 0.018, dy, dz), (0.032, 0.026, interior_h), mat_index=1)
        _add_box(bm, (dx, dy, dz + interior_h * 0.5 - 0.018), (door_w, 0.026, 0.036), mat_index=1)
        _add_box(bm, (dx, dy, dz - interior_h * 0.5 + 0.018), (door_w, 0.026, 0.036), mat_index=1)
        _add_box(bm, (dx, dy, dz), (door_w - 0.046, 0.010, interior_h - 0.056), mat_index=4)
        handle_x = dx + (door_w * 0.38 if d_idx % 2 == 0 else -door_w * 0.38)
        _add_cylinder(bm, (handle_x, dy - 0.026, dz), 0.009, 0.009, 0.34, segments=10, mat_index=2)

    fridge_obj = _create_mesh_object(f"Refrigerator_{oid}", bm, [m_body, m_frame, m_chrome, m_interior_lit, m_glass, m_header], coll, uv_scale_x=0.8, uv_scale_y=0.8)
    fridge_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    fridge_obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    cold_products = obj_spec.get("products") or [
        {"shape": "bottle", "colors_hex": ["#B91C1C", "#1D4ED8", "#15803D", "#D97706"], "density": "dense"},
        {"shape": "can", "colors_hex": ["#B91C1C", "#0EA5E9"], "density": "dense"},
    ]
    for lv, z_surf in enumerate(shelf_surfaces):
        prod_lib.populate_shelf_surface(
            parent_obj=fridge_obj,
            products=cold_products,
            x_span=inner_w - 0.06,
            y_center=0.0,
            y_depth=inner_d - 0.05,
            z_surface=z_surf,
            headroom=step_z - 0.02,
            prefix=f"Fridge_{oid}_L{lv}",
            seed_offset=lv,
            allow_sparse_gaps=False,
        )


def build_freezer(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    prod_lib: ProductAssetLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    w, d, h = obj_spec["width_m"], obj_spec["depth_m"], obj_spec["height_m"]
    m_body = mat_lib.get(f"Mat_{oid}_Body", tex_entry["primary"], roughness=0.32, metallic=0.15, normal_strength=0.3)
    m_rim = mat_lib.get(f"Mat_{oid}_Rim", textures["chrome_trim"], roughness=0.28, metallic=0.7)
    m_glass = mat_lib.get("FreezerGlass_Mat", textures["glass_tint"], roughness=0.06, alpha=0.20)

    bm = bmesh.new()
    wall_t = 0.06
    _add_beveled_box(bm, (0.0, 0.0, 0.07), (w, d, 0.14), bevel=0.004, mat_index=1)
    _add_beveled_box(bm, (-w * 0.5 + wall_t * 0.5, 0.0, h * 0.5), (wall_t, d, h - 0.04), bevel=0.004, mat_index=0)
    _add_beveled_box(bm, (w * 0.5 - wall_t * 0.5, 0.0, h * 0.5), (wall_t, d, h - 0.04), bevel=0.004, mat_index=0)
    _add_beveled_box(bm, (0.0, -d * 0.5 + wall_t * 0.5, h * 0.5), (w - wall_t * 2, wall_t, h - 0.04), bevel=0.004, mat_index=0)
    _add_beveled_box(bm, (0.0, d * 0.5 - wall_t * 0.5, h * 0.5), (w - wall_t * 2, wall_t, h - 0.04), bevel=0.004, mat_index=0)
    _add_box(bm, (0.0, 0.0, h * 0.36), (w - wall_t * 2, d - wall_t * 2, 0.04), mat_index=0)
    _add_box(bm, (0.0, 0.0, h - 0.025), (w - 0.06, d - 0.06, 0.014), mat_index=2)
    _add_box(bm, (0.0, 0.0, h - 0.02), (w, 0.035, 0.035), mat_index=1)

    freezer_obj = _create_mesh_object(f"Freezer_{oid}", bm, [m_body, m_rim, m_glass], coll, uv_scale_x=0.7, uv_scale_y=0.7)
    freezer_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    freezer_obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    prod_lib.populate_shelf_surface(
        parent_obj=freezer_obj,
        products=obj_spec.get("products") or [{"shape": "box", "colors_hex": ["#0284C7", "#B91C1C"], "density": "medium"}],
        x_span=w - 0.18,
        y_center=0.0,
        y_depth=d - 0.18,
        z_surface=h * 0.39,
        headroom=h * 0.45,
        prefix=f"FreezerItems_{oid}",
        allow_sparse_gaps=False,
    )


def build_ceiling_light(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    w, d = obj_spec["width_m"], obj_spec["depth_m"]
    is_linear_tube = w > d * 2.5
    h = 0.04 if is_linear_tube else 0.022

    m_housing = mat_lib.get(f"Mat_{oid}_H", textures["chrome_trim"], roughness=0.35, metallic=0.4)
    m_glow = mat_lib.get("CeilingLightGlow_Mat", textures["light_emissive"], roughness=0.18, emission_strength=2.6)

    bm = bmesh.new()
    if is_linear_tube:
        _add_beveled_box(bm, (0.0, 0.0, -0.012), (w, 0.055, 0.024), bevel=0.004, mat_index=0)
        _add_cylinder(bm, (0.0, 0.0, -0.032), 0.014, 0.014, w * 0.96, segments=12, rot_euler=(0.0, math.radians(90.0), 0.0), mat_index=1)
    else:
        # Flush recessed square/rectangular ceiling LED panel (photos 03, 04, 05)
        panel_w = max(0.32, min(0.65, w))
        panel_d = max(0.32, min(0.65, d if d > 0.25 else panel_w))
        _add_beveled_box(bm, (0.0, 0.0, -h * 0.35), (panel_w, panel_d, h * 0.7), bevel=0.004, mat_index=0)
        _add_box(bm, (0.0, 0.0, -h * 0.75), (panel_w - 0.04, panel_d - 0.04, h * 0.35), mat_index=1)

    light_obj = _create_mesh_object(f"CeilingLight_{oid}", bm, [m_housing, m_glow], coll)
    light_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    light_obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    # Warm-white physical Area Light for realistic lighting & floor reflections
    light_data = bpy.data.lights.new(name=f"AreaLight_{oid}", type="AREA")
    light_data.energy = 38.0
    light_data.size = min(1.0, max(0.35, w))
    light_data.color = (1.0, 0.96, 0.90)
    lamp = bpy.data.objects.new(f"AreaLight_{oid}", light_data)
    lamp.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"] - h - 0.03)
    _link_object(lamp, coll)


def build_ceiling_fan(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    span = max(0.95, min(1.35, obj_spec["width_m"]))
    drop = 0.34
    m_prim = mat_lib.get(f"Mat_{oid}_P", tex_entry["primary"], roughness=0.32, metallic=0.35, coat_weight=0.2)
    m_sec = mat_lib.get(f"Mat_{oid}_S", textures["chrome_trim"], roughness=0.28, metallic=0.7)

    bm = bmesh.new()
    _add_cylinder(bm, (0.0, 0.0, -0.025), 0.055, 0.07, 0.05, segments=14, mat_index=0)
    _add_cylinder(bm, (0.0, 0.0, -drop * 0.5), 0.013, 0.013, drop, segments=12, mat_index=1)
    _add_cylinder(bm, (0.0, 0.0, -drop), 0.11, 0.11, 0.055, segments=18, mat_index=0)
    _add_cylinder(bm, (0.0, 0.0, -drop - 0.035), 0.05, 0.09, 0.025, segments=16, mat_index=1)

    blade_len = span * 0.44
    for idx in range(3):
        angle = math.radians(idx * 120.0 + 25.0)
        bx = math.cos(angle) * (0.10 + blade_len * 0.5)
        by = math.sin(angle) * (0.10 + blade_len * 0.5)
        # Blade root shank
        _add_box(bm, (math.cos(angle) * 0.11, math.sin(angle) * 0.11, -drop), (0.06, 0.03, 0.014), mat_index=1, rot_euler=(0.0, 0.0, angle))
        # Tapered airfoil blade with 7 deg pitch
        _add_beveled_box(
            bm,
            (bx, by, -drop),
            (blade_len, 0.105, 0.008),
            bevel=0.003,
            mat_index=0,
            rot_euler=(math.radians(7.0), 0.0, angle),
        )

    fan_obj = _create_mesh_object(f"CeilingFan_{oid}", bm, [m_prim, m_sec], coll)
    fan_obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])


def build_ac_or_signboard_or_misc(
    obj_spec: dict,
    tex_entry: dict,
    textures: dict,
    mat_lib: MaterialLibrary,
    prod_lib: ProductAssetLibrary,
    coll: bpy.types.Collection,
) -> None:
    oid = obj_spec["id"]
    cat = obj_spec["category"]
    w, d, h = obj_spec["width_m"], obj_spec["depth_m"], obj_spec["height_m"]

    if cat == "entrance_door":
        # Entrance opening and glass door frame are already built in build_room_shell()
        return

    if cat == "signboard":
        m_sign = mat_lib.get(
            f"Mat_{oid}_Sign",
            tex_entry.get("sign", tex_entry["primary"]),
            roughness=0.35,
            emission_strength=0.25,
        )
        m_frame = mat_lib.get(f"Mat_{oid}_S", textures["anodized_frame"], roughness=0.4, metallic=0.5)
        bm = bmesh.new()
        _add_beveled_box(bm, (0.0, 0.0, h * 0.5), (w, d, h), bevel=0.006, mat_index=1)
        _add_box(bm, (0.0, -d * 0.5 - 0.006, h * 0.5), (w * 0.95, 0.012, h * 0.90), mat_index=0)
        obj = _create_mesh_object(f"Signboard_{oid}", bm, [m_sign, m_frame], coll, normalize_uv_01=True)
        obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
        obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))
        return

    if cat == "ac_unit":
        m_prim = mat_lib.get(f"Mat_{oid}_P", tex_entry["primary"], roughness=0.28, coat_weight=0.25)
        m_dark = mat_lib.get("ACVent_Mat", textures["dark_interior"], roughness=0.45)
        bm = bmesh.new()
        _add_beveled_box(bm, (0.0, 0.0, h * 0.5), (w, d, h), bevel=0.015, segments=2, mat_index=0)
        _add_box(bm, (0.0, -d * 0.5 - 0.004, h * 0.22), (w * 0.86, 0.010, h * 0.16), mat_index=1)
        obj = _create_mesh_object(f"ACUnit_{oid}", bm, [m_prim, m_dark], coll)
        obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
        obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))
        return

    if cat == "crate_stack":
        m_prim = mat_lib.get(f"Mat_{oid}_P", tex_entry["primary"], roughness=0.68, normal_strength=0.4)
        bm = bmesh.new()
        tiers = max(1, min(3, int(round(h / 0.32))))
        tier_h = h / tiers
        for t in range(tiers):
            _add_beveled_box(bm, (0.0, 0.0, t * tier_h + tier_h * 0.5), (w, d, tier_h * 0.92), bevel=0.006, mat_index=0)
        obj = _create_mesh_object(f"CrateStack_{oid}", bm, [m_prim], coll, normalize_uv_01=True)
        obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
        obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))
        prod_lib.populate_shelf_surface(
            parent_obj=obj,
            products=obj_spec.get("products") or [{"shape": "crate", "colors_hex": ["#15803D", "#D97706"], "density": "medium"}],
            x_span=w,
            y_center=0.0,
            y_depth=d,
            z_surface=h,
            headroom=0.30,
            prefix=f"CrateTop_{oid}",
            allow_sparse_gaps=False,
        )
        return

    # Display stand
    m_prim = mat_lib.get(f"Mat_{oid}_P", tex_entry["primary"], roughness=0.48, normal_strength=0.35)
    m_sec = mat_lib.get(f"Mat_{oid}_S", textures.get("powder_black", tex_entry["secondary"]), roughness=0.42, metallic=0.45)
    levels = max(2, min(5, int(obj_spec.get("shelf_levels") or 3)))
    bm = bmesh.new()
    step_z = h / levels
    surfaces: list[float] = []
    for lv in range(levels):
        sz = lv * step_z
        _add_beveled_box(bm, (0.0, 0.0, sz + 0.015), (w, d * (1.0 - lv * 0.12), 0.026), bevel=0.004, mat_index=0)
        surfaces.append(sz + 0.028)
    _add_beveled_box(bm, (-w * 0.45, 0.0, h * 0.5), (0.036, d * 0.78, h), bevel=0.003, mat_index=1)
    _add_beveled_box(bm, (w * 0.45, 0.0, h * 0.5), (0.036, d * 0.78, h), bevel=0.003, mat_index=1)
    obj = _create_mesh_object(f"DisplayStand_{oid}", bm, [m_prim, m_sec], coll)
    obj.location = (obj_spec["x_m"], obj_spec["y_m"], obj_spec["z_m"])
    obj.rotation_euler = (0.0, 0.0, math.radians(obj_spec["rotation_z_deg"]))

    for lv, z_surf in enumerate(surfaces):
        prod_lib.populate_shelf_surface(
            parent_obj=obj,
            products=obj_spec.get("products") or [],
            x_span=w - 0.12,
            y_center=0.0,
            y_depth=d * 0.68,
            z_surface=z_surf,
            headroom=step_z - 0.04,
            prefix=f"Stand_{oid}_L{lv}",
            seed_offset=lv,
            allow_sparse_gaps=True,
        )


def main() -> None:
    args = _parse_args()
    manifest_path = Path(args.manifest)
    output_path = Path(args.output)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    scene = manifest["scene"]
    textures = manifest["textures"]

    print("STAGE:BuildingScene", flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    shop_coll = _ensure_collection("ShopScene")
    mat_lib = MaterialLibrary()
    prod_lib = ProductAssetLibrary(mat_lib, textures["products"], shop_coll)

    build_room_shell(scene, textures, mat_lib, shop_coll)

    for obj_spec in scene.get("objects", []):
        cat = obj_spec.get("category")
        oid = obj_spec["id"]
        tex_entry = textures["objects"].get(
            oid,
            {"primary": textures["chrome_trim"], "secondary": textures["powder_black"]},
        )

        if cat == "wall_shelf":
            build_wall_shelf(obj_spec, tex_entry, textures, mat_lib, prod_lib, shop_coll)
        elif cat == "central_rack":
            build_central_rack(obj_spec, tex_entry, textures, mat_lib, prod_lib, shop_coll)
        elif cat == "billing_counter":
            build_billing_counter(obj_spec, tex_entry, textures, mat_lib, prod_lib, shop_coll)
        elif cat == "refrigerator":
            build_refrigerator(obj_spec, tex_entry, textures, mat_lib, prod_lib, shop_coll)
        elif cat == "freezer":
            build_freezer(obj_spec, tex_entry, textures, mat_lib, prod_lib, shop_coll)
        elif cat == "ceiling_light":
            build_ceiling_light(obj_spec, tex_entry, textures, mat_lib, shop_coll)
        elif cat == "ceiling_fan":
            build_ceiling_fan(obj_spec, tex_entry, textures, mat_lib, shop_coll)
        else:
            build_ac_or_signboard_or_misc(obj_spec, tex_entry, textures, mat_lib, prod_lib, shop_coll)

    # Add single rigged idle-animated shopkeeper behind billing counter
    shopkeeper_spec = manifest.get("shopkeeper")
    sk_textures = textures.get("shopkeeper")
    if shopkeeper_spec and sk_textures:
        script_dir = str(Path(__file__).resolve().parent)
        if script_dir not in sys.path:
            sys.path.insert(0, script_dir)
        from shopkeeper_builder import build_shopkeeper_behind_counter

        build_shopkeeper_behind_counter(
            position=(
                float(shopkeeper_spec["x_m"]),
                float(shopkeeper_spec["y_m"]),
                float(shopkeeper_spec.get("z_m", 0.0)),
            ),
            facing_yaw_deg=float(shopkeeper_spec.get("facing_yaw_deg", 0.0)),
            tex_sets=sk_textures,
            mat_lib=mat_lib,
            collection=shop_coll,
            apply_uv_fn=_apply_box_uvs,
        )

    print("STAGE:Exporting", flush=True)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        export_format="GLB",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_lights=True,
        export_animations=True,
        export_skins=True,
        export_yup=True,
        export_apply=True,
    )
    print(f"EXPORT_DONE:{output_path}", flush=True)


if __name__ == "__main__":
    main()
