"""
Build a genuine volumetric, anatomically proportioned, rigged 3D Indian male
shopkeeper in Blender 5.3 and export as output/shopkeeper.glb.

Facing -Y in Blender (automatically converted to +Z forward in glTF / Three.js).
Feet rest strictly at Z = 0.0. Height = 1.74 m.

Run with:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python reconstruct/build_shopkeeper.py
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Tuple

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "output" / "textures"
OUT_GLB = ROOT / "output" / "shopkeeper.glb"
PREV_DIR = ROOT / "output" / "previews"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat_tex(name: str, filename: str, roughness: float = 0.65, metallic: float = 0.0, repeat: Tuple[float, float] = (1.0, 1.0)) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(TEX_DIR / filename), check_existing=True)
    if repeat != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (repeat[0], repeat[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_mat_color(name: str, rgba: Tuple[float, float, float, float], roughness: float = 0.55, metallic: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def create_loft_mesh(
    name: str,
    rings: List[Tuple[float, float, float, float, float]],  # (cx, cy, cz, rx, ry)
    segs: int,
    mat: bpy.types.Material,
    cap_bottom: bool = True,
    cap_top: bool = True,
    uv_scale_v: float = 1.0,
) -> bpy.types.Object:
    """Create a smooth organic lofted ellipsoid tube with clean cylindrical UVs."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    vert_rings = []
    for cx, cy, cz, rx, ry in rings:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            v = bm.verts.new((cx + rx * math.cos(a), cy + ry * math.sin(a), cz))
            ring.append(v)
        vert_rings.append(ring)

    n_r = len(vert_rings)
    for i in range(n_r - 1):
        v0 = (i / (n_r - 1)) * uv_scale_v
        v1 = ((i + 1) / (n_r - 1)) * uv_scale_v
        for s in range(segs):
            sn = (s + 1) % segs
            u0 = s / segs
            u1 = (s + 1) / segs
            f = bm.faces.new((vert_rings[i][s], vert_rings[i][sn], vert_rings[i + 1][sn], vert_rings[i + 1][s]))
            f.smooth = True
            for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_layer].uv = uv

    if cap_bottom:
        f = bm.faces.new(list(reversed(vert_rings[0])))
        f.smooth = True
    if cap_top:
        f = bm.faces.new(vert_rings[-1])
        f.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_sphere(name: str, loc: Tuple[float, float, float], scale: Tuple[float, float, float], mat: bpy.types.Material, segs: int = 16, rings: int = 12, rot_x: float = 0.0) -> bpy.types.Object:
    bm = bmesh.new()
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot_x, 4, "X") @ Matrix.Diagonal((*scale, 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=m)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            v = lp.vert.co
            lp[uv_layer].uv = (v.x * 2.0 + 0.5, v.z * 2.0 + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_cylinder_between(
    name: str,
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    r0: float,
    r1: float,
    mat: bpy.types.Material,
    segs: int = 16,
    cap: bool = True,
) -> bpy.types.Object:
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    mid = (v0 + v1) * 0.5
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            co = lp.vert.co
            ang = math.atan2(co.y, co.x) / math.tau + 0.5
            lp[uv_layer].uv = (ang, (co.z / max(length, 0.001)) + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = mid
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    # Apply transform so vertices sit cleanly in world space for armature skinning
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def assign_single_bone(obj: bpy.types.Object, rig: bpy.types.Object, bone_name: str) -> None:
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    obj.parent = rig


def assign_blended_bones(obj: bpy.types.Object, rig: bpy.types.Object, bone_z_pairs: List[Tuple[str, float]], power: float = 2.6) -> None:
    """Smoothly blend vertex weights between consecutive bones along world Z for organic bends."""
    groups = {bn: obj.vertex_groups.new(name=bn) for bn, _ in bone_z_pairs}
    for v in obj.data.vertices:
        wz = (obj.matrix_world @ v.co).z
        dists = [abs(wz - bz) + 0.015 for _, bz in bone_z_pairs]
        raw = [1.0 / (d ** power) for d in dists]
        # Keep top 2 weights
        order = sorted(range(len(raw)), key=lambda i: raw[i], reverse=True)[:2]
        tot = sum(raw[i] for i in order)
        for i in order:
            groups[bone_z_pairs[i][0]].add([v.index], raw[i] / tot, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    obj.parent = rig


def render_preview(name: str, pos: Tuple[float, float, float], target: Tuple[float, float, float], lens: float = 50.0) -> None:
    cam_data = bpy.data.cameras.new(f"Cam_{name}")
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new(f"Cam_{name}", cam_data)
    cam_obj.location = pos
    cam_obj.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj
    bpy.context.scene.render.filepath = str(PREV_DIR / f"{name}.png")
    bpy.ops.render.render(write_still=True)


def main() -> None:
    PREV_DIR.mkdir(parents=True, exist_ok=True)
    clear_scene()

    # ── MATERIALS ───────────────────────────────────────────────────────────
    m_skin = make_mat_tex("SK_Skin", "sk_skin.png", roughness=0.58)
    m_shirt = make_mat_tex("SK_PlaidShirt", "sk_plaid_shirt.png", roughness=0.78, repeat=(2.5, 2.5))
    m_trousers = make_mat_tex("SK_Trousers", "sk_trousers.png", roughness=0.82, repeat=(2.0, 2.5))
    m_leather = make_mat_tex("SK_Leather", "sk_leather.png", roughness=0.38)
    m_hair = make_mat_color("SK_Hair", (0.025, 0.02, 0.018, 1.0), roughness=0.46)
    m_beard = make_mat_color("SK_Beard", (0.04, 0.032, 0.026, 1.0), roughness=0.72)
    m_sclera = make_mat_color("SK_Sclera", (0.94, 0.93, 0.91, 1.0), roughness=0.14)
    m_iris = make_mat_color("SK_Iris", (0.06, 0.035, 0.02, 1.0), roughness=0.12)
    m_lips = make_mat_color("SK_Lips", (0.48, 0.24, 0.20, 1.0), roughness=0.45)
    m_teeth = make_mat_color("SK_Teeth", (0.92, 0.90, 0.85, 1.0), roughness=0.25)
    m_tilak = make_mat_color("SK_Tilak", (0.76, 0.08, 0.05, 1.0), roughness=0.65)
    m_kalava = make_mat_color("SK_Kalava", (0.82, 0.22, 0.04, 1.0), roughness=0.75)
    m_belt = make_mat_color("SK_Belt", (0.09, 0.05, 0.03, 1.0), roughness=0.36)
    m_buckle = make_mat_color("SK_Buckle", (0.75, 0.76, 0.78, 1.0), roughness=0.22, metallic=0.92)
    m_button = make_mat_color("SK_Button", (0.90, 0.86, 0.78, 1.0), roughness=0.35)
    m_sole = make_mat_color("SK_Sole", (0.04, 0.035, 0.03, 1.0), roughness=0.85)

    # ── ARMATURE (ShopkeeperRig) ────────────────────────────────────────────
    arm_data = bpy.data.armatures.new("ShopkeeperRigData")
    rig = bpy.data.objects.new("ShopkeeperRig", arm_data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def make_bone(name: str, head: Tuple[float, float, float], tail: Tuple[float, float, float], parent: str | None = None) -> None:
        b = eb.new(name)
        b.head = head
        b.tail = tail
        if parent:
            b.parent = eb[parent]

    # Core spine
    make_bone("Hips", (0.0, 0.0, 0.90), (0.0, 0.0, 1.02))
    make_bone("Spine", (0.0, 0.0, 1.02), (0.0, 0.0, 1.22), "Hips")
    make_bone("Chest", (0.0, 0.0, 1.22), (0.0, 0.0, 1.44), "Spine")
    make_bone("Neck", (0.0, 0.0, 1.44), (0.0, 0.0, 1.52), "Chest")
    make_bone("Head", (0.0, 0.0, 1.52), (0.0, 0.0, 1.74), "Neck")

    # Arms (slight natural hang)
    for side, s in (("L", 1.0), ("R", -1.0)):
        # Blender +X is character's LEFT when facing -Y!
        # Double-check: facing -Y -> forward=(0,-1,0), up=(0,0,1), right = forward x up = (-1,0,0)!
        # So Character's RIGHT is -X, Character's LEFT is +X!
        make_bone(f"Shoulder_{side}", (s * 0.06, 0.0, 1.39), (s * 0.205, 0.0, 1.38), "Chest")
        make_bone(f"UpperArm_{side}", (s * 0.205, 0.0, 1.38), (s * 0.245, 0.01, 1.11), f"Shoulder_{side}")
        make_bone(f"Forearm_{side}", (s * 0.245, 0.01, 1.11), (s * 0.265, -0.02, 0.86), f"UpperArm_{side}")
        make_bone(f"Hand_{side}", (s * 0.265, -0.02, 0.86), (s * 0.270, -0.03, 0.74), f"Forearm_{side}")

    # Legs
    for side, s in (("L", 1.0), ("R", -1.0)):
        make_bone(f"Thigh_{side}", (s * 0.105, 0.0, 0.90), (s * 0.105, 0.0, 0.48), "Hips")
        make_bone(f"Shin_{side}", (s * 0.105, 0.0, 0.48), (s * 0.105, 0.01, 0.09), f"Thigh_{side}")
        make_bone(f"Foot_{side}", (s * 0.105, 0.01, 0.09), (s * 0.105, -0.14, 0.04), f"Shin_{side}")

    bpy.ops.object.mode_set(mode="OBJECT")

    # ── TORSO (Plaid Button-Down Shirt) ─────────────────────────────────────
    torso = create_loft_mesh(
        "SK_Torso",
        [
            (0.0, 0.0, 0.91, 0.175, 0.125),  # tucked hem
            (0.0, 0.0, 1.00, 0.168, 0.118),  # waist
            (0.0, -0.005, 1.14, 0.184, 0.128),  # lower ribs
            (0.0, -0.008, 1.28, 0.212, 0.138),  # chest
            (0.0, -0.004, 1.39, 0.228, 0.122),  # broad shoulders
            (0.0, 0.0, 1.445, 0.130, 0.095),    # collar base
        ],
        segs=28,
        mat=m_shirt,
        uv_scale_v=1.6,
    )
    assign_blended_bones(torso, rig, [("Hips", 0.93), ("Spine", 1.10), ("Chest", 1.34)])

    # Shirt collar, buttons & chest pocket
    collar = create_loft_mesh(
        "SK_Collar",
        [
            (0.0, 0.0, 1.435, 0.088, 0.082),
            (0.0, 0.005, 1.482, 0.078, 0.076),
        ],
        segs=22,
        mat=m_shirt,
        cap_bottom=False,
        cap_top=False,
    )
    assign_single_bone(collar, rig, "Chest")

    for bz in [1.06, 1.15, 1.24, 1.33, 1.40]:
        btn = add_sphere(f"SK_Btn_{bz:.2f}", (0.0, -0.136 if bz < 1.35 else -0.120, bz), (0.009, 0.006, 0.009), m_button, segs=10, rings=8)
        assign_blended_bones(btn, rig, [("Spine", 1.10), ("Chest", 1.32)])

    # Left chest pocket (character's left = +X)
    pocket = add_sphere("SK_Pocket", (0.088, -0.124, 1.27), (0.048, 0.012, 0.056), m_shirt, segs=12, rings=8)
    assign_single_bone(pocket, rig, "Chest")

    # Pelvis & Belt
    pelvis = create_loft_mesh(
        "SK_Pelvis",
        [
            (0.0, 0.0, 0.79, 0.168, 0.120),
            (0.0, 0.0, 0.89, 0.180, 0.128),
            (0.0, 0.0, 0.96, 0.172, 0.122),
        ],
        segs=24,
        mat=m_trousers,
    )
    assign_single_bone(pelvis, rig, "Hips")

    belt = create_loft_mesh(
        "SK_Belt",
        [
            (0.0, 0.0, 0.915, 0.179, 0.129),
            (0.0, 0.0, 0.955, 0.179, 0.129),
        ],
        segs=24,
        mat=m_belt,
        cap_bottom=False,
        cap_top=False,
    )
    assign_single_bone(belt, rig, "Hips")
    buckle = add_sphere("SK_Buckle", (0.0, -0.130, 0.935), (0.028, 0.010, 0.020), m_buckle, segs=10, rings=8)
    assign_single_bone(buckle, rig, "Hips")

    # ── NECK & SCULPTED HEAD ────────────────────────────────────────────────
    neck = create_loft_mesh(
        "SK_Neck",
        [
            (0.0, 0.005, 1.43, 0.064, 0.062),
            (0.0, 0.002, 1.50, 0.056, 0.055),
            (0.0, 0.0, 1.54, 0.062, 0.062),
        ],
        segs=20,
        mat=m_skin,
    )
    assign_single_bone(neck, rig, "Neck")

    head = create_loft_mesh(
        "SK_Head",
        [
            (0.0, -0.018, 1.505, 0.048, 0.056),  # chin
            (0.0, -0.010, 1.540, 0.072, 0.084),  # jawline
            (0.0, -0.005, 1.585, 0.084, 0.098),  # cheeks
            (0.0, -0.002, 1.635, 0.088, 0.104),  # temples/brow
            (0.0, 0.004, 1.685, 0.084, 0.100),   # forehead
            (0.0, 0.006, 1.725, 0.066, 0.078),   # crown
            (0.0, 0.008, 1.744, 0.032, 0.038),   # top
        ],
        segs=28,
        mat=m_skin,
    )
    assign_single_bone(head, rig, "Head")

    # Ears
    for side, s in (("L", 1.0), ("R", -1.0)):
        ear = add_sphere(f"SK_Ear_{side}", (s * 0.087, 0.005, 1.605), (0.015, 0.022, 0.032), m_skin, segs=12, rings=10)
        assign_single_bone(ear, rig, "Head")

    # Nose (bridge + rounded tip)
    nose_bridge = add_cylinder_between("SK_NoseBridge", (0.0, -0.096, 1.628), (0.0, -0.118, 1.592), 0.012, 0.016, m_skin, segs=12)
    assign_single_bone(nose_bridge, rig, "Head")
    nose_tip = add_sphere("SK_NoseTip", (0.0, -0.118, 1.590), (0.018, 0.016, 0.014), m_skin, segs=12, rings=10)
    assign_single_bone(nose_tip, rig, "Head")

    # Eyes (sclera + iris) & eyebrows
    for side, s in (("L", 1.0), ("R", -1.0)):
        ex = s * 0.031
        scl = add_sphere(f"SK_Eye_{side}", (ex, -0.092, 1.622), (0.014, 0.011, 0.010), m_sclera, segs=14, rings=10)
        iris = add_sphere(f"SK_Iris_{side}", (ex, -0.101, 1.622), (0.0075, 0.005, 0.0075), m_iris, segs=12, rings=8)
        brow = add_sphere(f"SK_Brow_{side}", (ex, -0.098, 1.641), (0.022, 0.008, 0.006), m_hair, segs=12, rings=6)
        assign_single_bone(scl, rig, "Head")
        assign_single_bone(iris, rig, "Head")
        assign_single_bone(brow, rig, "Head")

    # Friendly smile lips + subtle teeth
    lips = add_sphere("SK_Lips", (0.0, -0.096, 1.558), (0.026, 0.010, 0.009), m_lips, segs=14, rings=8)
    teeth = add_sphere("SK_Teeth", (0.0, -0.101, 1.558), (0.018, 0.004, 0.0045), m_teeth, segs=10, rings=6)
    assign_single_bone(lips, rig, "Head")
    assign_single_bone(teeth, rig, "Head")

    # Groomed mustache & trimmed beard jawline contour (snug, natural)
    mustache = add_sphere("SK_Mustache", (0.0, -0.097, 1.572), (0.030, 0.008, 0.007), m_beard, segs=16, rings=8)
    beard_chin = add_sphere("SK_BeardChin", (0.0, -0.044, 1.530), (0.062, 0.056, 0.022), m_beard, segs=20, rings=10)
    assign_single_bone(mustache, rig, "Head")
    assign_single_bone(beard_chin, rig, "Head")

    # Crimson Tilak on forehead (authentic detail from checkout photo!)
    tilak = add_sphere("SK_Tilak", (0.0, -0.103, 1.658), (0.0045, 0.004, 0.013), m_tilak, segs=10, rings=8)
    assign_single_bone(tilak, rig, "Head")

    # Continuous volumetric black hair covering crown, sides & back seamlessly
    hair_top = add_sphere("SK_HairTop", (0.0, 0.012, 1.690), (0.092, 0.110, 0.072), m_hair, segs=24, rings=14)
    hair_front = add_sphere("SK_HairFront", (0.006, -0.040, 1.714), (0.084, 0.064, 0.038), m_hair, segs=18, rings=12, rot_x=0.20)
    hair_back = add_sphere("SK_HairBack", (0.0, 0.036, 1.640), (0.091, 0.082, 0.086), m_hair, segs=20, rings=12)
    hair_sl = add_sphere("SK_HairSide_L", (0.078, 0.016, 1.655), (0.022, 0.072, 0.052), m_hair, segs=14, rings=10)
    hair_sr = add_sphere("SK_HairSide_R", (-0.078, 0.016, 1.655), (0.022, 0.072, 0.052), m_hair, segs=14, rings=10)
    for hobj in (hair_top, hair_front, hair_back, hair_sl, hair_sr):
        assign_single_bone(hobj, rig, "Head")

    # ── ARMS, ROLLED SLEEVES, ARTICULATED 5-FINGER HANDS & KALAVA ───────────
    for side, s in (("L", 1.0), ("R", -1.0)):
        sh = (s * 0.200, 0.0, 1.365)
        sl_end = (s * 0.230, 0.006, 1.20)
        el = (s * 0.245, 0.01, 1.11)
        wr = (s * 0.265, -0.02, 0.86)

        sh_cap = add_sphere(f"SK_ShoulderCap_{side}", (s * 0.190, 0.0, 1.355), (0.062, 0.066, 0.056), m_shirt, segs=16, rings=12)
        assign_single_bone(sh_cap, rig, f"UpperArm_{side}")

        sleeve = add_cylinder_between(f"SK_Sleeve_{side}", sh, sl_end, 0.064, 0.056, m_shirt, segs=18)
        assign_single_bone(sleeve, rig, f"UpperArm_{side}")
        cuff = add_cylinder_between(f"SK_Cuff_{side}", (s * 0.228, 0.005, 1.225), sl_end, 0.059, 0.059, m_shirt, segs=18)
        assign_single_bone(cuff, rig, f"UpperArm_{side}")

        bicep = add_cylinder_between(f"SK_Bicep_{side}", sl_end, el, 0.046, 0.042, m_skin, segs=16)
        assign_single_bone(bicep, rig, f"UpperArm_{side}")

        elbow = add_sphere(f"SK_Elbow_{side}", el, (0.041, 0.040, 0.041), m_skin, segs=12, rings=10)
        assign_single_bone(elbow, rig, f"Forearm_{side}")

        forearm = add_cylinder_between(f"SK_Forearm_{side}", el, wr, 0.043, 0.032, m_skin, segs=16)
        assign_single_bone(forearm, rig, f"Forearm_{side}")

        # Red/orange Kalava wrist thread on right wrist (authentic!)
        if side == "R":
            kal = add_cylinder_between("SK_Kalava", (s * 0.262, -0.017, 0.895), (s * 0.264, -0.019, 0.875), 0.035, 0.034, m_kalava, segs=16)
            assign_single_bone(kal, rig, "Forearm_R")

        # Palm + 4 fingers + thumb
        palm = add_sphere(f"SK_Palm_{side}", (wr[0] + s * 0.004, wr[1] - 0.006, wr[2] - 0.045), (0.022, 0.038, 0.048), m_skin, segs=14, rings=10)
        assign_single_bone(palm, rig, f"Hand_{side}")
        for fi, fy in enumerate([-0.026, -0.009, 0.008, 0.024]):
            f_len = 0.056 if fi in (1, 2) else 0.048
            f_top = (wr[0] + s * 0.004, wr[1] + fy - 0.006, wr[2] - 0.082)
            f_bot = (wr[0] + s * 0.001, wr[1] + fy - 0.010, wr[2] - 0.082 - f_len)
            fg = add_cylinder_between(f"SK_Finger_{side}_{fi}", f_top, f_bot, 0.0085, 0.007, m_skin, segs=8)
            assign_single_bone(fg, rig, f"Hand_{side}")
        thumb = add_cylinder_between(f"SK_Thumb_{side}", (wr[0] - s * 0.006, wr[1] - 0.034, wr[2] - 0.032), (wr[0] - s * 0.010, wr[1] - 0.058, wr[2] - 0.072), 0.010, 0.008, m_skin, segs=8)
        assign_single_bone(thumb, rig, f"Hand_{side}")

    # ── LEGS, TROUSERS & LEATHER SHOES (SOLES STRICTLY AT Z = 0.0!) ─────────
    for side, s in (("L", 1.0), ("R", -1.0)):
        lx = s * 0.105
        thigh = create_loft_mesh(
            f"SK_Thigh_{side}",
            [
                (lx, 0.004, 0.48, 0.068, 0.070),  # knee
                (lx, 0.002, 0.68, 0.082, 0.085),
                (lx, 0.0, 0.88, 0.092, 0.095),    # hip
            ],
            segs=20,
            mat=m_trousers,
            uv_scale_v=1.2,
        )
        assign_single_bone(thigh, rig, f"Thigh_{side}")

        shin = create_loft_mesh(
            f"SK_Shin_{side}",
            [
                (lx, 0.008, 0.095, 0.049, 0.052),  # ankle hem
                (lx, 0.010, 0.28, 0.060, 0.064),   # calf
                (lx, 0.004, 0.485, 0.067, 0.069),  # knee
            ],
            segs=20,
            mat=m_trousers,
            uv_scale_v=1.2,
        )
        assign_single_bone(shin, rig, f"Shin_{side}")

        # Shoe upper + dark rubber sole flush at Z = 0.0
        shoe_main = add_sphere(f"SK_Shoe_{side}", (lx, -0.042, 0.055), (0.054, 0.118, 0.044), m_leather, segs=18, rings=10)
        shoe_heel = add_cylinder_between(f"SK_ShoeCollar_{side}", (lx, 0.008, 0.060), (lx, 0.008, 0.102), 0.046, 0.045, m_leather, segs=16)
        sole = create_loft_mesh(
            f"SK_Sole_{side}",
            [
                (lx, -0.042, 0.000, 0.056, 0.122),
                (lx, -0.042, 0.022, 0.056, 0.122),
            ],
            segs=18,
            mat=m_sole,
        )
        for sh_obj in (shoe_main, shoe_heel, sole):
            assign_single_bone(sh_obj, rig, f"Foot_{side}")

    # ── EXPORT RIGGED SHOPKEEPER GLB ────────────────────────────────────────
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"[SHOPKEEPER] Exported {OUT_GLB} ({OUT_GLB.stat().st_size:,} bytes)")

    # ── RENDER FRONT / SIDE / BACK PREVIEWS FOR VISUAL CHECK ────────────────
    world = bpy.data.worlds.new("SKWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.80, 0.82, 0.85, 1.0)

    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 3.0
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(52), math.radians(18), math.radians(-35))
    bpy.context.scene.collection.objects.link(so)

    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 640
    sc.render.resolution_y = 760
    sc.render.image_settings.file_format = "PNG"

    render_preview("shopkeeper_front", (0.0, -3.1, 1.05), (0.0, 0.0, 0.90), lens=50.0)
    render_preview("shopkeeper_side", (-3.1, -0.1, 1.05), (0.0, 0.0, 0.90), lens=50.0)
    render_preview("shopkeeper_back", (0.0, 3.1, 1.05), (0.0, 0.0, 0.90), lens=50.0)
    print("[SHOPKEEPER] Rendered front/side/back previews.")


if __name__ == "__main__":
    main()
