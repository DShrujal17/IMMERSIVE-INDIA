"""
Immersive India — Blender 5.3 Photorealistic Shop Builder.
Run with:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python reconstruct/build_blender_scene.py

Builds the complete Shree Ganesh Kirana Store in Blender using the
perspective-rectified real photographic textures from output/textures/,
including the real shopkeeper cutout behind the billing counter!

Outputs:
  - output/shree_ganesh_kirana_store.blend  (editable native Blender file)
  - output/shree_ganesh_kirana_store.glb    (single self-contained glTF 2.0 model)
  - output/previews/storefront.png
  - output/previews/interior.png
  - output/previews/backwall.png
  - output/previews/checkout.png
"""
from __future__ import annotations

import math
import os
import random
import sys
from pathlib import Path
from typing import List, Optional, Tuple

import bpy
import bmesh
from mathutils import Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
TEX_DIR = PROJECT_ROOT / "output" / "textures"
OUT_DIR = PROJECT_ROOT / "output"
PREVIEW_DIR = OUT_DIR / "previews"
BLEND_PATH = OUT_DIR / "shree_ganesh_kirana_store.blend"
GLB_PATH = OUT_DIR / "shree_ganesh_kirana_store.glb"

# Metric dimensions (Blender Z-up: X=width, Y=depth [-5 front -> +5 back], Z=height)
SHOP_W = 6.0
SHOP_L = 10.0
SHOP_H = 3.2
WALL_T = 0.22
EXT_Z = -0.32
DOOR_HALF_W = 2.05
DOOR_H = 2.75


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_collection(name: str) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_obj(obj: bpy.types.Object, col_name: str) -> bpy.types.Object:
    col = get_collection(col_name)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def load_img(filename: str) -> bpy.types.Image:
    p = TEX_DIR / filename
    if not p.exists():
        raise FileNotFoundError(f"Missing texture: {p}")
    return bpy.data.images.load(str(p), check_existing=True)


def make_mat_color(
    name: str,
    rgba: Tuple[float, float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.6,
    emission_rgb: Optional[Tuple[float, float, float]] = None,
    emission_strength: float = 1.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
    if emission_rgb is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_mat_tex(
    name: str,
    tex_file: str,
    roughness: float = 0.55,
    metallic: float = 0.0,
    use_alpha: bool = False,
    emission_strength: float = 0.0,
    bump_strength: float = 0.0,
    repeat: Tuple[float, float] = (1.0, 1.0),
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = load_img(tex_file)
    tex.extension = "REPEAT" if repeat != (1.0, 1.0) else "EXTEND"

    if repeat != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (repeat[0], repeat[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if use_alpha:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.use_backface_culling = False

    if emission_strength > 0.0:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if bump_strength > 0.0:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.01
        nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def add_box(
    name: str,
    loc: Tuple[float, float, float],
    size: Tuple[float, float, float],
    mat: bpy.types.Material,
    col_name: str,
    bevel: float = 0.0,
    rot_z: float = 0.0,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    # Simple box-projected UVs
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if abs(n.z) > 0.7:
                u, w = v.x / max(size[0], 0.001) + 0.5, v.y / max(size[1], 0.001) + 0.5
            elif abs(n.x) > 0.7:
                u, w = v.y / max(size[1], 0.001) + 0.5, v.z / max(size[2], 0.001) + 0.5
            else:
                u, w = v.x / max(size[0], 0.001) + 0.5, v.z / max(size[2], 0.001) + 0.5
            uv_layer.data[li].uv = (u, w)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = (0.0, 0.0, rot_z)
    obj.data.materials.append(mat)
    return link_obj(obj, col_name)


def add_quad_uv(
    name: str,
    p_bl: Tuple[float, float, float],
    p_br: Tuple[float, float, float],
    p_tr: Tuple[float, float, float],
    p_tl: Tuple[float, float, float],
    mat: bpy.types.Material,
    col_name: str,
    u_max: float = 1.0,
    v_max: float = 1.0,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    verts = [p_bl, p_br, p_tr, p_tl]
    faces = [(0, 1, 2, 3)]
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uvs = [(0.0, 0.0), (u_max, 0.0), (u_max, v_max), (0.0, v_max)]
    for li, uv in zip(mesh.polygons[0].loop_indices, uvs):
        uv_layer.data[li].uv = uv
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    return link_obj(obj, col_name)


def add_cylinder(
    name: str,
    loc: Tuple[float, float, float],
    r_bot: float,
    r_top: float,
    height: float,
    mat: bpy.types.Material,
    col_name: str,
    segs: int = 20,
    cap_ends: bool = True,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segs,
        radius1=r_bot,
        radius2=r_top,
        depth=height,
    )
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (loc[0], loc[1], loc[2] + height * 0.5)
    obj.data.materials.append(mat)
    return link_obj(obj, col_name)


def add_potted_plant(
    prefix: str,
    x: float,
    y: float,
    z: float,
    pot_mat: bpy.types.Material,
    soil_mat: bpy.types.Material,
    stem_mat: bpy.types.Material,
    leaf_dark: bpy.types.Material,
    leaf_light: bpy.types.Material,
    col_name: str,
    scale: float = 1.0,
    seed: int = 1,
) -> None:
    rng = random.Random(seed)
    pot_h = 0.42 * scale
    add_cylinder(f"{prefix}_Pot", (x, y, z), 0.14 * scale, 0.21 * scale, pot_h, pot_mat, col_name, segs=20)
    add_cylinder(f"{prefix}_Rim", (x, y, z + pot_h - 0.045 * scale), 0.205 * scale, 0.225 * scale, 0.05 * scale, pot_mat, col_name, segs=20)
    add_cylinder(f"{prefix}_Soil", (x, y, z + pot_h - 0.015 * scale), 0.185 * scale, 0.185 * scale, 0.02 * scale, soil_mat, col_name, segs=16)

    bm_d = bmesh.new()
    bm_l = bmesh.new()
    for i in range(9):
        ang = (i / 9.0) * math.tau + rng.uniform(-0.2, 0.2)
        sr = rng.uniform(0.02, 0.09) * scale
        sx, sy = x + math.cos(ang) * sr, y + math.sin(ang) * sr
        sh = rng.uniform(0.32, 0.72) * scale
        add_cylinder(f"{prefix}_Stem{i}", (sx, sy, z + pot_h), 0.011 * scale, 0.005 * scale, sh, stem_mat, col_name, segs=6)
        for j in range(rng.randint(6, 9)):
            lz = z + pot_h + (0.25 + 0.75 * j / 9.0) * sh
            la = ang + rng.uniform(-1.35, 1.35)
            ld = rng.uniform(0.05, 0.16) * scale
            lx, ly = sx + math.cos(la) * ld, sy + math.sin(la) * ld
            target_bm = bm_l if j % 2 == 0 else bm_d
            mat_x = Matrix.Translation((lx, ly, lz)) @ Matrix.Diagonal((
                rng.uniform(0.055, 0.095) * scale,
                rng.uniform(0.042, 0.075) * scale,
                rng.uniform(0.018, 0.036) * scale,
                1.0,
            ))
            bmesh.ops.create_uvsphere(target_bm, u_segments=7, v_segments=5, radius=1.0, matrix=mat_x)

    for suffix, bm, mat in [("LeavesDark", bm_d, leaf_dark), ("LeavesLight", bm_l, leaf_light)]:
        for f in bm.faces:
            f.smooth = True
        mesh = bpy.data.meshes.new(f"{prefix}_{suffix}")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"{prefix}_{suffix}", mesh)
        obj.data.materials.append(mat)
        link_obj(obj, col_name)


def add_burlap_sack(
    prefix: str,
    x: float,
    y: float,
    z: float,
    burlap_mat: bpy.types.Material,
    content_mat: bpy.types.Material,
    col_name: str,
    radius: float = 0.20,
    height: float = 0.42,
    item_r: float = 0.044,
    seed: int = 10,
) -> None:
    rng = random.Random(seed)
    bm = bmesh.new()
    segs = 18
    profile = [
        (radius * 0.65, 0.0),
        (radius * 0.96, height * 0.20),
        (radius * 1.04, height * 0.48),
        (radius * 0.94, height * 0.74),
        (radius * 0.88, height * 0.90),
        (radius * 0.96, height * 0.98),
        (radius * 0.80, height * 1.0),
    ]
    rings = []
    for r, h in profile:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ring.append(bm.verts.new((x + r * math.cos(a), y + r * math.sin(a), z + h)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            f.smooth = True
    mesh = bpy.data.meshes.new(f"{prefix}_Sack")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"{prefix}_Sack", mesh)
    obj.data.materials.append(burlap_mat)
    link_obj(obj, col_name)

    bm_c = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm_c, u_segments=10, v_segments=6, radius=1.0,
        matrix=Matrix.Translation((x, y, z + height * 0.88)) @ Matrix.Diagonal((radius * 0.78, radius * 0.78, radius * 0.34, 1.0)),
    )
    for _ in range(18):
        a = rng.uniform(0, math.tau)
        rr = rng.uniform(0.0, radius * 0.65)
        ix, iy = x + math.cos(a) * rr, y + math.sin(a) * rr
        iz = z + height * 0.96 + (1.0 - rr / (radius * 0.75)) * radius * 0.24 + rng.uniform(-0.015, 0.022)
        bmesh.ops.create_uvsphere(
            bm_c, u_segments=7, v_segments=5, radius=1.0,
            matrix=Matrix.Translation((ix, iy, iz)) @ Matrix.Diagonal((item_r, item_r * 0.95, item_r * 0.85, 1.0)),
        )
    for f in bm_c.faces:
        f.smooth = True
    mc = bpy.data.meshes.new(f"{prefix}_Contents")
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new(f"{prefix}_Contents", mc)
    oc.data.materials.append(content_mat)
    link_obj(oc, col_name)


def add_photo_shelving_bay(
    prefix: str,
    cx: float,
    cy: float,
    width: float,
    depth: float,
    height: float,
    shelf_zs: List[float],
    facing: str,  # "-Y" (front), "+Y" (back), "+X" (right), "-X" (left)
    steel_mat: bpy.types.Material,
    oak_mat: bpy.types.Material,
    photo_mat: bpy.types.Material,
    col_name: str,
    double_sided: bool = False,
) -> None:
    post_t = 0.036
    plank_t = 0.028
    sx, sy = (width, depth) if facing in ("-Y", "+Y") else (depth, width)

    for px in (cx - sx * 0.5 + post_t * 0.5, cx + sx * 0.5 - post_t * 0.5):
        for py in (cy - sy * 0.5 + post_t * 0.5, cy + sy * 0.5 - post_t * 0.5):
            add_box(f"{prefix}_Post", (px, py, height * 0.5), (post_t, post_t, height), steel_mat, col_name, bevel=0.004)

    for i, pz in enumerate(shelf_zs):
        add_box(f"{prefix}_Shelf{i}", (cx, cy, pz + plank_t * 0.5), (sx - 0.012, sy - 0.012, plank_t), oak_mat, col_name, bevel=0.003)

    z_bot = shelf_zs[0] if shelf_zs else 0.14
    z_top = height - 0.03
    inset = 0.075 if not double_sided else (sy * 0.24 if facing in ("-Y", "+Y") else sx * 0.24)

    def place_face(f: str, tag: str) -> None:
        if f == "-Y":
            yp = cy - sy * 0.5 + inset
            add_quad_uv(f"{prefix}_{tag}", (cx - sx * 0.47, yp, z_bot), (cx + sx * 0.47, yp, z_bot), (cx + sx * 0.47, yp, z_top), (cx - sx * 0.47, yp, z_top), photo_mat, col_name)
        elif f == "+Y":
            yp = cy + sy * 0.5 - inset
            add_quad_uv(f"{prefix}_{tag}", (cx + sx * 0.47, yp, z_bot), (cx - sx * 0.47, yp, z_bot), (cx - sx * 0.47, yp, z_top), (cx + sx * 0.47, yp, z_top), photo_mat, col_name)
        elif f == "+X":
            xp = cx + sx * 0.5 - inset
            add_quad_uv(f"{prefix}_{tag}", (xp, cy - sy * 0.47, z_bot), (xp, cy + sy * 0.47, z_bot), (xp, cy + sy * 0.47, z_top), (xp, cy - sy * 0.47, z_top), photo_mat, col_name)
        elif f == "-X":
            xp = cx - sx * 0.5 + inset
            add_quad_uv(f"{prefix}_{tag}", (xp, cy + sy * 0.47, z_bot), (xp, cy - sy * 0.47, z_bot), (xp, cy - sy * 0.47, z_top), (xp, cy + sy * 0.47, z_top), photo_mat, col_name)

    place_face(facing, "ProductsA")
    if double_sided:
        opp = {"-Y": "+Y", "+Y": "-Y", "+X": "-X", "-X": "+X"}[facing]
        place_face(opp, "ProductsB")
    else:
        if facing == "-Y":
            add_box(f"{prefix}_Back", (cx, cy + sy * 0.5 - 0.015, (z_bot + z_top) * 0.5), (sx - 0.03, 0.024, z_top - z_bot), steel_mat, col_name)
        elif facing == "+X":
            add_box(f"{prefix}_Back", (cx - sx * 0.5 + 0.015, cy, (z_bot + z_top) * 0.5), (0.024, sy - 0.03, z_top - z_bot), steel_mat, col_name)
        elif facing == "-X":
            add_box(f"{prefix}_Back", (cx + sx * 0.5 - 0.015, cy, (z_bot + z_top) * 0.5), (0.024, sy - 0.03, z_top - z_bot), steel_mat, col_name)


def add_area_light(name: str, loc: Tuple[float, float, float], energy: float, size: float, color: Tuple[float, float, float], rot: Tuple[float, float, float] = (0.0, 0.0, 0.0)) -> None:
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = loc
    lobj.rotation_euler = rot
    bpy.context.scene.collection.objects.link(lobj)


def render_view(name: str, pos: Tuple[float, float, float], target: Tuple[float, float, float], lens: float = 28.0) -> None:
    cam_data = bpy.data.cameras.new(f"Cam_{name}")
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new(f"Cam_{name}", cam_data)
    cam_obj.location = pos
    direction = Vector(target) - Vector(pos)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj
    bpy.context.scene.render.filepath = str(PREVIEW_DIR / f"{name}.png")
    bpy.ops.render.render(write_still=True)


def main() -> None:
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    clear_scene()

    # ── MATERIALS (Blender Principled BSDF + Rectified Real Photos) ──────────
    m_floor = make_mat_tex("FloorTiles", "floor_tiles.jpg", roughness=0.26, metallic=0.05, bump_strength=0.06, repeat=(5.0, 8.33))
    m_wall = make_mat_color("WallPlaster", (0.76, 0.68, 0.56, 1.0), roughness=0.90)
    m_ext_wall = make_mat_color("ExtPlaster", (0.82, 0.74, 0.62, 1.0), roughness=0.92)
    m_ceiling = make_mat_color("CeilingPlaster", (0.86, 0.82, 0.76, 1.0), roughness=0.95)
    m_step = make_mat_tex("StoneSteps", "stone_steps.jpg", roughness=0.80, bump_strength=0.14)
    m_sidewalk = make_mat_color("Sidewalk", (0.38, 0.36, 0.33, 1.0), roughness=0.92)
    m_steel = make_mat_color("BlackSteel", (0.04, 0.045, 0.055, 1.0), metallic=0.82, roughness=0.30)
    m_trim = make_mat_color("DarkTrim", (0.08, 0.085, 0.095, 1.0), metallic=0.70, roughness=0.36)
    m_gold = make_mat_color("GoldFrame", (0.72, 0.48, 0.14, 1.0), metallic=0.88, roughness=0.24)
    m_dark_wood = make_mat_color("DarkWood", (0.18, 0.09, 0.045, 1.0), roughness=0.34)
    m_counter_wood = make_mat_tex("CounterWood", "counter_wood.jpg", roughness=0.40, bump_strength=0.08)
    m_oak = make_mat_tex("OakShelf", "oak_shelf.jpg", roughness=0.52, bump_strength=0.06)
    m_burlap = make_mat_tex("Burlap", "burlap.jpg", roughness=0.95, bump_strength=0.22)
    m_maroon = make_mat_color("MaroonMetal", (0.32, 0.035, 0.04, 1.0), metallic=0.22, roughness=0.42)
    m_screen = make_mat_color("POSScreen", (0.02, 0.03, 0.045, 1.0), metallic=0.25, roughness=0.20)
    m_white = make_mat_color("WhiteCeramic", (0.86, 0.85, 0.82, 1.0), roughness=0.24)
    m_terracotta = make_mat_color("Terracotta", (0.48, 0.16, 0.08, 1.0), roughness=0.84)
    m_soil = make_mat_color("Soil", (0.12, 0.07, 0.04, 1.0), roughness=0.96)
    m_stem = make_mat_color("Stem", (0.16, 0.11, 0.06, 1.0), roughness=0.92)
    m_leaf_d = make_mat_color("LeafDark", (0.06, 0.24, 0.05, 1.0), roughness=0.62)
    m_leaf_l = make_mat_color("LeafLight", (0.14, 0.42, 0.08, 1.0), roughness=0.58)
    m_onion = make_mat_color("Onion", (0.34, 0.07, 0.15, 1.0), roughness=0.58)
    m_potato = make_mat_color("Potato", (0.48, 0.28, 0.12, 1.0), roughness=0.82)
    m_garlic = make_mat_color("Garlic", (0.88, 0.84, 0.76, 1.0), roughness=0.72)
    m_rice = make_mat_color("Rice", (0.84, 0.79, 0.68, 1.0), roughness=0.90)
    m_dal_y = make_mat_color("DalYellow", (0.76, 0.50, 0.08, 1.0), roughness=0.88)
    m_dal_o = make_mat_color("DalOrange", (0.72, 0.22, 0.04, 1.0), roughness=0.88)
    m_dal_b = make_mat_color("DalBrown", (0.28, 0.14, 0.07, 1.0), roughness=0.88)
    m_lid_r = make_mat_color("LidRed", (0.64, 0.05, 0.05, 1.0), roughness=0.32)
    m_lid_y = make_mat_color("LidYellow", (0.88, 0.62, 0.05, 1.0), roughness=0.32)

    m_led_w = make_mat_color("LEDWhite", (1.0, 0.98, 0.94, 1.0), emission_rgb=(1.0, 0.96, 0.88), emission_strength=4.5)
    m_led_a = make_mat_color("LEDAmber", (1.0, 0.76, 0.30, 1.0), emission_rgb=(1.0, 0.58, 0.12), emission_strength=5.5)
    m_glass = make_mat_color("ClearGlass", (0.82, 0.92, 0.98, 1.0), metallic=0.05, roughness=0.05, alpha=0.18)
    m_jar_glass = make_mat_color("JarGlass", (0.94, 0.97, 0.99, 1.0), metallic=0.04, roughness=0.06, alpha=0.22)

    m_sign = make_mat_tex("Signboard", "signboard.jpg", roughness=0.36)
    m_pl = make_mat_tex("PillarLeft", "pillar_left.jpg", roughness=0.84)
    m_pr = make_mat_tex("PillarRight", "pillar_right.jpg", roughness=0.84)
    m_awning = make_mat_tex("Awning", "awning_stripes.jpg", roughness=0.80, bump_strength=0.08)
    m_ganesha = make_mat_tex("GaneshaPainting", "ganesha_painting.jpg", roughness=0.40)
    m_chalk = make_mat_tex("ChalkboardMenu", "chalkboard_menu.jpg", roughness=0.86)
    m_paytm = make_mat_tex("PaytmQR", "paytm_qr.jpg", roughness=0.34)
    m_cooler_in = make_mat_tex("CoolerInside", "cooler_inside.jpg", roughness=0.42, emission_strength=0.75)

    m_back1 = make_mat_tex("BackBay1", "back_bay1.jpg", roughness=0.55)
    m_back2 = make_mat_tex("BackBay2", "back_bay2.jpg", roughness=0.55)
    m_back3 = make_mat_tex("BackBay3", "back_bay3.jpg", roughness=0.55)
    m_left_bays = [
        make_mat_tex("LeftBayNear", "left_bay_near.jpg", roughness=0.55),
        make_mat_tex("LeftBayMid", "left_bay_mid.jpg", roughness=0.55),
        make_mat_tex("LeftBayFar", "left_bay_far.jpg", roughness=0.55),
        make_mat_tex("LeftBayFront", "left_bay_front.jpg", roughness=0.55),
    ]
    m_right_bays = [
        make_mat_tex("RightBayFar", "right_bay_far.jpg", roughness=0.55),
        make_mat_tex("RightBayMid", "right_bay_mid.jpg", roughness=0.55),
        make_mat_tex("RightBayNear", "right_bay_near.jpg", roughness=0.55),
    ]
    m_gondola_end = make_mat_tex("GondolaEndcap", "gondola_endcap.jpg", roughness=0.58)
    m_gondola_side = make_mat_tex("GondolaSide", "gondola_side.jpg", roughness=0.58)
    m_shopkeeper = make_mat_tex("Shopkeeper", "shopkeeper_cutout.png", roughness=0.68, use_alpha=True)

    # ── FLOOR, CEILING, WALLS ───────────────────────────────────────────────
    add_quad_uv("Floor_Tiles", (-3.0, -5.0, 0.0), (3.0, -5.0, 0.0), (3.0, 5.0, 0.0), (-3.0, 5.0, 0.0), m_floor, "Floor")
    add_quad_uv("Sidewalk_Front", (-14.0, -18.0, EXT_Z), (14.0, -18.0, EXT_Z), (14.0, -5.0, EXT_Z), (-14.0, -5.0, EXT_Z), m_sidewalk, "Floor")
    add_quad_uv("Sidewalk_Left", (-14.0, -5.0, EXT_Z), (-3.2, -5.0, EXT_Z), (-3.2, 10.0, EXT_Z), (-14.0, 10.0, EXT_Z), m_sidewalk, "Floor")
    add_quad_uv("Sidewalk_Right", (3.2, -5.0, EXT_Z), (14.0, -5.0, EXT_Z), (14.0, 10.0, EXT_Z), (3.2, 10.0, EXT_Z), m_sidewalk, "Floor")

    add_quad_uv("Ceiling_Inner", (-3.0, 5.0, SHOP_H), (3.0, 5.0, SHOP_H), (3.0, -5.0, SHOP_H), (-3.0, -5.0, SHOP_H), m_ceiling, "Ceiling")
    add_box("Ceiling_Slab", (0.0, 0.0, SHOP_H + 0.14), (SHOP_W + WALL_T * 2, SHOP_L + WALL_T * 2, 0.28), m_ext_wall, "Ceiling")

    add_quad_uv("Wall_Back", (-3.0, 5.0, 0.0), (3.0, 5.0, 0.0), (3.0, 5.0, SHOP_H), (-3.0, 5.0, SHOP_H), m_wall, "Walls")
    add_box("Wall_BackExt", (0.0, 5.0 + WALL_T * 0.5, SHOP_H * 0.5), (SHOP_W + WALL_T * 2, WALL_T, SHOP_H), m_ext_wall, "Walls")
    add_quad_uv("Wall_Left", (-3.0, -5.0, 0.0), (-3.0, 5.0, 0.0), (-3.0, 5.0, SHOP_H), (-3.0, -5.0, SHOP_H), m_wall, "Walls")
    add_box("Wall_LeftExt", (-3.0 - WALL_T * 0.5, 0.0, SHOP_H * 0.5), (WALL_T, SHOP_L + WALL_T * 2, SHOP_H), m_ext_wall, "Walls")
    add_quad_uv("Wall_Right", (3.0, 5.0, 0.0), (3.0, -5.0, 0.0), (3.0, -5.0, SHOP_H), (3.0, 5.0, SHOP_H), m_wall, "Walls")
    add_box("Wall_RightExt", (3.0 + WALL_T * 0.5, 0.0, SHOP_H * 0.5), (WALL_T, SHOP_L + WALL_T * 2, SHOP_H), m_ext_wall, "Walls")

    pw = (SHOP_W + WALL_T * 2 - DOOR_HALF_W * 2) * 0.5
    add_box("Pillar_LeftWall", (-DOOR_HALF_W - pw * 0.5, -5.0 - WALL_T * 0.5, (SHOP_H + EXT_Z) * 0.5), (pw, WALL_T, SHOP_H - EXT_Z), m_ext_wall, "Storefront", bevel=0.01)
    add_box("Pillar_RightWall", (DOOR_HALF_W + pw * 0.5, -5.0 - WALL_T * 0.5, (SHOP_H + EXT_Z) * 0.5), (pw, WALL_T, SHOP_H - EXT_Z), m_ext_wall, "Storefront", bevel=0.01)
    add_box("Header_Lintel", (0.0, -5.0 - WALL_T * 0.5, DOOR_H + (SHOP_H - DOOR_H) * 0.5), (DOOR_HALF_W * 2, WALL_T, SHOP_H - DOOR_H), m_ext_wall, "Storefront")

    # Dark shutter frame
    add_box("Shutter_L", (-DOOR_HALF_W + 0.03, -5.11, DOOR_H * 0.5), (0.06, 0.20, DOOR_H), m_trim, "Storefront", bevel=0.006)
    add_box("Shutter_R", (DOOR_HALF_W - 0.03, -5.11, DOOR_H * 0.5), (0.06, 0.20, DOOR_H), m_trim, "Storefront", bevel=0.006)
    add_box("Shutter_T", (0.0, -5.11, DOOR_H - 0.04), (DOOR_HALF_W * 2, 0.20, 0.08), m_trim, "Storefront", bevel=0.006)

    # Pillars & Signboard (facing -Y)
    add_quad_uv("Pillar_LeftGraphic", (-3.16, -5.228, 0.22), (-2.12, -5.228, 0.22), (-2.12, -5.228, 2.28), (-3.16, -5.228, 2.28), m_pl, "Storefront")
    add_quad_uv("Pillar_RightGraphic", (2.12, -5.228, 0.22), (3.16, -5.228, 0.22), (3.16, -5.228, 2.28), (2.12, -5.228, 2.28), m_pr, "Storefront")
    add_box("Signboard_Box", (0.0, -5.34, 3.55), (SHOP_W + 0.52, 0.24, 0.94), m_maroon, "Storefront", bevel=0.015)
    add_quad_uv("Signboard_Face", (-3.24, -5.468, 3.09), (3.24, -5.468, 3.09), (3.24, -5.468, 4.01), (-3.24, -5.468, 4.01), m_sign, "Storefront")

    # Curved 3D Striped Awning + Scalloped Drop Valance
    bm_a = bmesh.new()
    uv_a = bm_a.loops.layers.uv.new("UVMap")
    ax0, ax1 = -3.22, 3.22
    ys_a, zs_a, ye_a, ze_a = -5.22, 3.08, -6.18, 2.48
    segs = 10
    for i in range(segs):
        t0, t1 = i / segs, (i + 1) / segs
        y0 = ys_a + (ye_a - ys_a) * t0
        z0 = zs_a + (ze_a - zs_a) * t0 + 0.08 * math.sin(t0 * math.pi)
        y1 = ys_a + (ye_a - ys_a) * t1
        z1 = zs_a + (ze_a - zs_a) * t1 + 0.08 * math.sin(t1 * math.pi)
        v0 = bm_a.verts.new((ax0, y1, z1))
        v1 = bm_a.verts.new((ax1, y1, z1))
        v2 = bm_a.verts.new((ax1, y0, z0))
        v3 = bm_a.verts.new((ax0, y0, z0))
        f = bm_a.faces.new((v0, v1, v2, v3))
        f.smooth = True
        for loop, uv in zip(f.loops, [(0, t1), (1, t1), (1, t0), (0, t0)]):
            loop[uv_a].uv = uv
    for i in range(34):
        u0, u1 = i / 34.0, (i + 1) / 34.0
        fx0, fx1 = ax0 + (ax1 - ax0) * u0, ax0 + (ax1 - ax0) * u1
        d0 = 0.20 + 0.045 * abs(math.sin(u0 * 17 * math.pi))
        d1 = 0.20 + 0.045 * abs(math.sin(u1 * 17 * math.pi))
        f = bm_a.faces.new((
            bm_a.verts.new((fx0, ye_a, ze_a - d0)),
            bm_a.verts.new((fx1, ye_a, ze_a - d1)),
            bm_a.verts.new((fx1, ye_a, ze_a)),
            bm_a.verts.new((fx0, ye_a, ze_a)),
        ))
        for loop, uv in zip(f.loops, [(u0, 0.0), (u1, 0.0), (u1, 0.25), (u0, 0.25)]):
            loop[uv_a].uv = uv
    mesh_a = bpy.data.meshes.new("Awning")
    bm_a.to_mesh(mesh_a)
    bm_a.free()
    obj_a = bpy.data.objects.new("Awning", mesh_a)
    obj_a.data.materials.append(m_awning)
    link_obj(obj_a, "Storefront")

    # Stone Steps
    add_box("Step_Upper", (0.0, -5.42, -0.08), (DOOR_HALF_W * 2 + 0.16, 0.44, 0.16), m_step, "Storefront", bevel=0.01)
    add_box("Step_Lower", (0.0, -5.66, -0.24), (DOOR_HALF_W * 2 + 0.22, 0.90, 0.16), m_step, "Storefront", bevel=0.01)

    # Potted Plants & Grain Sacks at Entrance
    add_potted_plant("Plant_ExtL", -2.62, -5.68, EXT_Z, m_terracotta, m_soil, m_stem, m_leaf_d, m_leaf_l, "ExteriorProps", scale=1.08, seed=101)
    add_potted_plant("Plant_ExtR", 2.62, -5.68, EXT_Z, m_terracotta, m_soil, m_stem, m_leaf_d, m_leaf_l, "ExteriorProps", scale=1.08, seed=102)
    add_burlap_sack("Sack_Entry1", -1.62, -4.35, 0.0, m_burlap, m_rice, "ProduceSacks", radius=0.22, height=0.56, item_r=0.036, seed=201)
    add_burlap_sack("Sack_Entry2", -1.24, -4.48, 0.0, m_burlap, m_dal_y, "ProduceSacks", radius=0.20, height=0.50, item_r=0.036, seed=202)
    add_burlap_sack("Sack_Entry3", -1.58, -3.88, 0.0, m_burlap, m_dal_o, "ProduceSacks", radius=0.19, height=0.46, item_r=0.036, seed=203)

    # ── CEILING LIGHTS & FAN ────────────────────────────────────────────────
    for lx in (-1.95, 0.0, 1.95):
        for ly in (-3.8, -1.9, 0.0, 1.9, 3.8):
            add_cylinder(f"DownlightRing_{lx}_{ly}", (lx, ly, SHOP_H - 0.02), 0.13, 0.13, 0.02, m_white, "Lighting", segs=18)
            add_cylinder(f"DownlightLED_{lx}_{ly}", (lx, ly, SHOP_H - 0.028), 0.105, 0.105, 0.015, m_led_w, "Lighting", segs=18)

    add_cylinder("Fan_Canopy", (0.0, -0.25, SHOP_H - 0.06), 0.08, 0.06, 0.06, m_steel, "CeilingFan_Mount", segs=16)
    add_cylinder("Fan_Rod", (0.0, -0.25, SHOP_H - 0.42), 0.018, 0.018, 0.36, m_steel, "CeilingFan_Mount", segs=10)
    fan_hub = add_cylinder("CeilingFan_Blades", (0.0, -0.25, SHOP_H - 0.46), 0.12, 0.12, 0.08, m_steel, "CeilingFan_Blades", segs=18)
    for b in range(3):
        ang = (b / 3.0) * math.tau
        bl = add_box(f"FanBlade_{b}", (math.cos(ang) * 0.42, math.sin(ang) * 0.42, 0.0), (0.68, 0.14, 0.014), m_steel, "CeilingFan_Blades", bevel=0.004, rot_z=ang)
        bl.parent = fan_hub

    # ── BACK-LEFT BEVERAGE COOLER ───────────────────────────────────────────
    cl_x0, cl_x1, cl_y0, cl_y1, cl_h = -2.94, -1.66, 4.18, 4.96, 2.24
    cl_cx, cl_cy, cl_w, cl_d = (cl_x0 + cl_x1) * 0.5, (cl_y0 + cl_y1) * 0.5, cl_x1 - cl_x0, cl_y1 - cl_y0
    add_box("Cooler_L", (cl_x0 + 0.04, cl_cy, cl_h * 0.5), (0.08, cl_d, cl_h), m_steel, "Cooler", bevel=0.006)
    add_box("Cooler_R", (cl_x1 - 0.04, cl_cy, cl_h * 0.5), (0.08, cl_d, cl_h), m_steel, "Cooler", bevel=0.006)
    add_box("Cooler_Back", (cl_cx, cl_y1 - 0.04, cl_h * 0.5), (cl_w, 0.08, cl_h), m_steel, "Cooler")
    add_box("Cooler_Top", (cl_cx, cl_cy, cl_h - 0.08), (cl_w, cl_d, 0.16), m_steel, "Cooler", bevel=0.008)
    add_box("Cooler_Base", (cl_cx, cl_cy, 0.12), (cl_w, cl_d, 0.24), m_steel, "Cooler", bevel=0.008)
    add_quad_uv("Cooler_BacklitDrinks", (cl_x0 + 0.08, cl_y1 - 0.24, 0.25), (cl_x1 - 0.08, cl_y1 - 0.24, 0.25), (cl_x1 - 0.08, cl_y1 - 0.24, cl_h - 0.17), (cl_x0 + 0.08, cl_y1 - 0.24, cl_h - 0.17), m_cooler_in, "Cooler")
    for side in (-1, 1):
        dcx = cl_cx + side * (cl_w * 0.245)
        dw = cl_w * 0.47
        add_quad_uv(f"Cooler_Glass_{side}", (dcx - dw * 0.46, cl_y0 + 0.02, 0.26), (dcx + dw * 0.46, cl_y0 + 0.02, 0.26), (dcx + dw * 0.46, cl_y0 + 0.02, cl_h - 0.18), (dcx - dw * 0.46, cl_y0 + 0.02, cl_h - 0.18), m_glass, "Cooler")
        add_box(f"Cooler_Handle_{side}", (dcx - side * (dw * 0.36), cl_y0 - 0.04, 1.15), (0.024, 0.05, 0.38), m_steel, "Cooler", bevel=0.005)

    # ── SHELVING BAYS (REAL RECTIFIED PHOTOS IN 3D FRAMES) ──────────────────
    add_photo_shelving_bay("BackBay1", -0.82, 4.68, 1.44, 0.52, 2.24, [0.16, 0.68, 1.10, 1.50, 1.90], "-Y", m_steel, m_oak, m_back1, "BackWallShelves")
    add_photo_shelving_bay("BackBay2", 0.68, 4.68, 1.44, 0.52, 2.24, [0.16, 0.68, 1.10, 1.50, 1.90], "-Y", m_steel, m_oak, m_back2, "BackWallShelves")
    add_photo_shelving_bay("BackBay3", 2.16, 4.68, 1.42, 0.52, 2.24, [0.56, 1.00, 1.44, 1.88], "-Y", m_steel, m_oak, m_back3, "BackWallShelves")

    add_burlap_sack("Sack_Onion", 1.70, 4.42, 0.0, m_burlap, m_onion, "ProduceSacks", radius=0.19, height=0.40, item_r=0.044, seed=301)
    add_burlap_sack("Sack_Potato", 2.16, 4.42, 0.0, m_burlap, m_potato, "ProduceSacks", radius=0.19, height=0.42, item_r=0.048, seed=302)
    add_burlap_sack("Sack_Garlic", 2.62, 4.42, 0.0, m_burlap, m_garlic, "ProduceSacks", radius=0.19, height=0.40, item_r=0.036, seed=303)

    for i, cy in enumerate([2.85, 0.87, -1.11, -3.09]):
        add_photo_shelving_bay(f"LeftBay{i}", -2.72, cy, 1.92, 0.48, 2.24, [0.16, 0.62, 1.04, 1.46, 1.88], "+X", m_steel, m_oak, m_left_bays[i], "LeftWallShelves")
    for i, cy in enumerate([3.15, 1.17, -0.81]):
        add_photo_shelving_bay(f"RightBay{i}", 2.72, cy, 1.92, 0.48, 2.24, [0.16, 0.62, 1.04, 1.46, 1.88], "-X", m_steel, m_oak, m_right_bays[i], "RightWallShelves")

    for tag, gx in [("CentralRackLeft", -1.02), ("CentralRackRight", 0.92)]:
        add_photo_shelving_bay(tag, gx, 0.70, 3.70, 0.78, 1.66, [0.16, 0.56, 0.94, 1.32], "+X", m_steel, m_oak, m_gondola_side, tag, double_sided=True)
        add_quad_uv(f"{tag}_EndFront", (gx - 0.35, -1.17, 0.16), (gx + 0.35, -1.17, 0.16), (gx + 0.35, -1.17, 1.62), (gx - 0.35, -1.17, 1.62), m_gondola_end, tag)
        add_quad_uv(f"{tag}_EndBack", (gx + 0.35, 2.57, 0.16), (gx - 0.35, 2.57, 0.16), (gx - 0.35, 2.57, 1.62), (gx + 0.35, 2.57, 1.62), m_gondola_end, tag)

    # ── BILLING COUNTER + SHOPKEEPER + POS ──────────────────────────────────
    add_box("Counter_Base", (1.90, -3.44, 0.45), (2.08, 0.96, 0.90), m_counter_wood, "BillingCounter", bevel=0.01)
    add_box("Counter_Top", (1.87, -3.47, 0.93), (2.18, 1.06, 0.06), m_dark_wood, "BillingCounter", bevel=0.008)
    add_box("Counter_LED_F", (1.87, -3.96, 0.885), (2.14, 0.024, 0.024), m_led_a, "BillingCounter")
    add_box("Counter_LED_L", (0.82, -3.47, 0.885), (0.024, 1.02, 0.024), m_led_a, "BillingCounter")

    # REAL SHOPKEEPER AT THE BILLING COUNTER (facing shoppers coming from entrance -Y)
    sk_x, sk_y, sk_w, sk_h = 1.72, -2.92, 0.76, 0.86
    add_quad_uv(
        "Shopkeeper_Figure",
        (sk_x - sk_w * 0.5, sk_y, 0.93),
        (sk_x + sk_w * 0.5, sk_y, 0.93),
        (sk_x + sk_w * 0.5, sk_y, 0.93 + sk_h),
        (sk_x - sk_w * 0.5, sk_y, 0.93 + sk_h),
        m_shopkeeper,
        "BillingCounter",
    )

    # Office Chair behind Shopkeeper
    add_cylinder("Chair_Post", (1.62, -2.42, 0.02), 0.03, 0.03, 0.42, m_steel, "BillingCounter", segs=10)
    add_box("Chair_Seat", (1.62, -2.42, 0.46), (0.46, 0.44, 0.06), m_steel, "BillingCounter", bevel=0.015)
    add_box("Chair_Back", (1.62, -2.22, 0.72), (0.44, 0.06, 0.50), m_steel, "BillingCounter", bevel=0.015)

    # POS Monitor, Printer, Scanner, Paytm QR, Jars, Plant
    add_box("POS_Base", (2.18, -3.36, 0.98), (0.22, 0.18, 0.03), m_steel, "BillingCounter", bevel=0.004)
    add_box("POS_Neck", (2.18, -3.32, 1.12), (0.06, 0.06, 0.26), m_steel, "BillingCounter")
    add_box("POS_ScreenBody", (2.18, -3.37, 1.24), (0.44, 0.032, 0.30), m_steel, "BillingCounter", bevel=0.006)
    add_quad_uv("POS_Glass", (2.38, -3.352, 1.11), (1.98, -3.352, 1.11), (1.98, -3.352, 1.37), (2.38, -3.352, 1.37), m_screen, "BillingCounter")
    add_box("Receipt_Printer", (1.92, -3.22, 1.02), (0.14, 0.18, 0.12), m_steel, "BillingCounter", bevel=0.008)
    add_box("Barcode_Scanner", (1.74, -3.32, 1.04), (0.06, 0.08, 0.16), m_steel, "BillingCounter", bevel=0.008)

    add_box("Paytm_StandBase", (2.46, -3.55, 0.97), (0.16, 0.10, 0.02), m_white, "BillingCounter")
    add_box("Paytm_StandBack", (2.46, -3.55, 1.10), (0.16, 0.012, 0.24), m_white, "BillingCounter")
    add_quad_uv("Paytm_QRCard", (2.38, -3.562, 0.985), (2.54, -3.562, 0.985), (2.54, -3.562, 1.215), (2.38, -3.562, 1.215), m_paytm, "BillingCounter")

    add_potted_plant("Plant_Counter", 2.74, -3.60, 0.96, m_white, m_soil, m_stem, m_leaf_d, m_leaf_l, "BillingCounter", scale=0.62, seed=401)
    for jx, jy, jm, lm, jh in [(1.06, -3.55, m_dal_y, m_lid_r, 0.22), (1.22, -3.62, m_dal_b, m_lid_r, 0.20), (1.38, -3.52, m_dal_o, m_lid_y, 0.21)]:
        add_cylinder(f"JarFill_{jx}", (jx, jy, 0.968), 0.064, 0.064, jh * 0.82, jm, "BillingCounter", segs=16)
        add_cylinder(f"JarLid_{jx}", (jx, jy, 0.96 + jh * 0.90), 0.066, 0.066, 0.025, lm, "BillingCounter", segs=16)
        add_cylinder(f"JarGlass_{jx}", (jx, jy, 0.96), 0.072, 0.072, jh * 0.92, m_jar_glass, "BillingCounter", segs=16, cap_ends=False)

    # ── RIGHT WALL DECOR (RECTIFIED GANESHA + CHALKBOARD + CCTV) ────────────
    add_box("Ganesha_FrameOuter", (2.98, -2.55, 2.02), (0.04, 0.64, 0.86), m_dark_wood, "WallDecor", bevel=0.008)
    add_box("Ganesha_FrameGold", (2.965, -2.55, 2.02), (0.025, 0.56, 0.78), m_gold, "WallDecor", bevel=0.004)
    add_quad_uv("Ganesha_Art", (2.948, -2.30, 1.66), (2.948, -2.80, 1.66), (2.948, -2.80, 2.38), (2.948, -2.30, 2.38), m_ganesha, "WallDecor")

    add_box("Chalkboard_Frame", (2.98, -3.45, 2.02), (0.04, 0.68, 0.96), m_oak, "WallDecor", bevel=0.008)
    add_quad_uv("Chalkboard_Face", (2.956, -3.15, 1.58), (2.956, -3.75, 1.58), (2.956, -3.75, 2.46), (2.956, -3.15, 2.46), m_chalk, "WallDecor")

    add_cylinder("CCTV_Mount", (2.74, 4.74, 2.94), 0.09, 0.09, 0.05, m_white, "WallDecor", segs=16)

    # ── LIGHTING & WORLD SKY ────────────────────────────────────────────────
    world = bpy.data.worlds.new("ShopWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.72, 0.80, 0.88, 1.0)
    bg.inputs["Strength"].default_value = 1.1

    sun_d = bpy.data.lights.new("Sun", type="SUN")
    sun_d.energy = 3.2
    sun_d.color = (1.0, 0.95, 0.86)
    sun_o = bpy.data.objects.new("Sun", sun_d)
    sun_o.rotation_euler = (math.radians(48), math.radians(15), math.radians(-30))
    bpy.context.scene.collection.objects.link(sun_o)

    for lx, ly in [(-1.3, 3.0), (1.3, 3.0), (0.0, 0.2), (-1.3, -2.5), (1.5, -2.8)]:
        add_area_light(f"CeilingLED_{lx}_{ly}", (lx, ly, 2.96), 85.0, 1.2, (1.0, 0.94, 0.84))
    add_area_light("CounterAmberGlow", (1.85, -4.02, 0.84), 24.0, 1.4, (1.0, 0.62, 0.16), rot=(math.radians(-65), 0.0, 0.0))
    add_area_light("CoolerGlow", (-2.30, 3.85, 1.25), 28.0, 1.1, (0.78, 0.90, 1.0), rot=(math.radians(90), 0.0, 0.0))

    # ── SAVE .BLEND & EXPORT SINGLE .GLB ────────────────────────────────────
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_PATH),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_image_format="AUTO",
    )
    print(f"[BLENDER] Saved {BLEND_PATH}")
    print(f"[BLENDER] Exported {GLB_PATH} ({GLB_PATH.stat().st_size:,} bytes)")

    # ── RENDER REAL PREVIEW IMAGES FROM BLENDER ─────────────────────────────
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 960
    sc.render.resolution_y = 540
    sc.render.image_settings.file_format = "PNG"

    render_view("storefront", (0.0, -13.6, 2.15), (0.0, -3.2, 1.72), lens=30.0)
    render_view("interior", (0.0, -4.35, 1.62), (0.0, 2.5, 1.38), lens=24.0)
    render_view("backwall", (0.0, 0.65, 1.52), (0.0, 4.8, 1.25), lens=24.0)
    render_view("checkout", (-0.45, -4.65, 1.55), (1.90, -3.10, 1.28), lens=28.0)
    print("[BLENDER] Rendered 4 preview PNGs in output/previews/")


if __name__ == "__main__":
    main()
