"""Rigged, idle-animated Indian shopkeeper character builder for Blender 5.3.1."""

from __future__ import annotations

import math

import bmesh
import bpy
import mathutils


def _loft_rings(
    bm: bmesh.types.BMesh,
    sections: list[tuple[float, float, float, float, float]],
    segments: int = 24,
    mat_index: int = 0,
    cap_bottom: bool = True,
    cap_top: bool = True,
    smooth: bool = True,
) -> None:
    """Loft elliptical cross-sections [(z, cx, cy, rx, ry), ...] into smooth anatomical geometry."""
    rings: list[list[bmesh.types.BMVert]] = []
    for z, cx, cy, rx, ry in sections:
        ring: list[bmesh.types.BMVert] = []
        for i in range(segments):
            ang = (2.0 * math.pi * i) / segments
            ring.append(bm.verts.new((cx + rx * math.cos(ang), cy + ry * math.sin(ang), z)))
        rings.append(ring)

    if cap_bottom:
        z0, cx0, cy0, _, _ = sections[0]
        bc = bm.verts.new((cx0, cy0, z0))
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((bc, rings[0][nxt], rings[0][i]))
            f.material_index = mat_index
            f.smooth = smooth

    for idx in range(len(rings) - 1):
        r0 = rings[idx]
        r1 = rings[idx + 1]
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((r0[i], r0[nxt], r1[nxt], r1[i]))
            f.material_index = mat_index
            f.smooth = smooth

    if cap_top:
        zt, cxt, cyt, _, _ = sections[-1]
        tc = bm.verts.new((cxt, cyt, zt))
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((tc, rings[-1][i], rings[-1][nxt]))
            f.material_index = mat_index
            f.smooth = smooth


def _loft_limb(
    bm: bmesh.types.BMesh,
    path_points: list[tuple[tuple[float, float, float], float, float]],
    segments: int = 16,
    mat_index: int = 0,
    cap_start: bool = True,
    cap_end: bool = True,
) -> None:
    """Loft a tube along 3D path points [((x, y, z), rx, ry), ...]."""
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(path_points)
    for idx, (pt, rx, ry) in enumerate(path_points):
        p = mathutils.Vector(pt)
        if idx == 0:
            tangent = (mathutils.Vector(path_points[1][0]) - p).normalized()
        elif idx == n - 1:
            tangent = (p - mathutils.Vector(path_points[-2][0])).normalized()
        else:
            tangent = (mathutils.Vector(path_points[idx + 1][0]) - mathutils.Vector(path_points[idx - 1][0])).normalized()

        ref = mathutils.Vector((0.0, 1.0, 0.0)) if abs(tangent.y) < 0.9 else mathutils.Vector((1.0, 0.0, 0.0))
        side_x = tangent.cross(ref).normalized()
        side_y = side_x.cross(tangent).normalized()

        ring: list[bmesh.types.BMVert] = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            offset = side_x * (rx * math.cos(ang)) + side_y * (ry * math.sin(ang))
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    if cap_start:
        bc = bm.verts.new(path_points[0][0])
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((bc, rings[0][nxt], rings[0][i]))
            f.material_index = mat_index
            f.smooth = True

    for idx in range(len(rings) - 1):
        r0, r1 = rings[idx], rings[idx + 1]
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((r0[i], r0[nxt], r1[nxt], r1[i]))
            f.material_index = mat_index
            f.smooth = True

    if cap_end:
        tc = bm.verts.new(path_points[-1][0])
        for i in range(segments):
            nxt = (i + 1) % segments
            f = bm.faces.new((tc, rings[-1][i], rings[-1][nxt]))
            f.material_index = mat_index
            f.smooth = True


def _add_uv_sphere(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    radii: tuple[float, float, float],
    mat_index: int,
    u_seg: int = 16,
    v_seg: int = 12,
) -> None:
    old_faces = set(bm.faces)
    scale = mathutils.Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    trans = mathutils.Matrix.Translation(center)
    bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0, matrix=trans @ scale, calc_uvs=False)
    for f in bm.faces:
        if f not in old_faces:
            f.material_index = mat_index
            f.smooth = True


def _add_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat_index: int,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    old_faces = set(bm.faces)
    scale = mathutils.Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    rot = mathutils.Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    trans = mathutils.Matrix.Translation(center)
    bmesh.ops.create_cube(bm, size=1.0, matrix=trans @ rot @ scale, calc_uvs=False)
    for f in bm.faces:
        if f not in old_faces:
            f.material_index = mat_index
            f.smooth = True


def _assign_vertex_weights(obj: bpy.types.Object, bone_names: list[str]) -> None:
    """Assign smooth linear-blend anatomical weights to vertices based on bone zones."""
    mesh = obj.data
    groups = {name: obj.vertex_groups.new(name=name) for name in bone_names}

    for v in mesh.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        w_map: dict[str, float] = {}

        if z < 0.88 and abs(x) >= 0.015:
            side = "L" if x < 0 else "R"
            if z < 0.10:
                w_map[f"Foot_{side}"] = 1.0
            elif z < 0.48:
                t = max(0.0, min(1.0, (z - 0.10) / 0.38))
                w_map[f"Foot_{side}"] = 0.2 * (1.0 - t)
                w_map[f"Shin_{side}"] = 0.8 + 0.2 * t
            else:
                t = max(0.0, min(1.0, (z - 0.48) / 0.40))
                w_map[f"Shin_{side}"] = 0.3 * (1.0 - t)
                w_map[f"Thigh_{side}"] = 0.7 + 0.3 * (1.0 - t * 0.3)
                w_map["Hips"] = 0.3 * t
        elif abs(x) > 0.185 and 0.82 <= z <= 1.46:
            side = "L" if x < 0 else "R"
            if y < -0.22:
                w_map[f"Hand_{side}"] = 0.85
                w_map[f"Forearm_{side}"] = 0.15
            elif y < -0.07 or z < 1.18:
                w_map[f"Forearm_{side}"] = 0.8
                w_map[f"UpperArm_{side}"] = 0.2
            else:
                t = max(0.0, min(1.0, (abs(x) - 0.185) / 0.08))
                w_map[f"Shoulder_{side}"] = 1.0 - t * 0.65
                w_map[f"UpperArm_{side}"] = t * 0.65
        elif z >= 1.44:
            if z < 1.51:
                t = (z - 1.44) / 0.07
                w_map["Chest"] = (1.0 - t) * 0.4
                w_map["Neck"] = 0.6
                w_map["Head"] = t * 0.4
            else:
                t = min(1.0, (z - 1.51) / 0.05)
                w_map["Neck"] = (1.0 - t) * 0.3
                w_map["Head"] = 0.7 + 0.3 * t
        elif z < 1.03:
            t = max(0.0, min(1.0, (z - 0.86) / 0.17))
            w_map["Hips"] = 1.0 - t * 0.55
            w_map["Spine"] = t * 0.55
        elif z < 1.22:
            t = (z - 1.03) / 0.19
            w_map["Spine"] = 1.0 - t * 0.55
            w_map["Chest"] = t * 0.55
        else:
            t = max(0.0, min(1.0, (z - 1.22) / 0.22))
            w_map["Spine"] = (1.0 - t) * 0.3
            w_map["Chest"] = 0.7 + 0.3 * t

        total = sum(w_map.values()) or 1.0
        for bname, weight in w_map.items():
            if bname in groups and weight > 0.001:
                groups[bname].add([v.index], weight / total, "REPLACE")


def _apply_eyelid_weights(obj: bpy.types.Object, bone_name: str) -> None:
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")


def _build_armature() -> tuple[bpy.types.Object, list[str]]:
    arm_data = bpy.data.armatures.new("ShopkeeperArmature")
    arm_obj = bpy.data.objects.new("ShopkeeperRig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    def add_bone(name: str, head: tuple[float, float, float], tail: tuple[float, float, float], parent_name: str | None = None):
        b = arm_data.edit_bones.new(name)
        b.head = head
        b.tail = tail
        if parent_name:
            b.parent = arm_data.edit_bones[parent_name]
        return b

    add_bone("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.2))
    add_bone("Hips", (0.0, 0.0, 0.92), (0.0, 0.0, 1.03), "Root")
    add_bone("Spine", (0.0, 0.0, 1.03), (0.0, 0.0, 1.22), "Hips")
    add_bone("Chest", (0.0, 0.0, 1.22), (0.0, 0.0, 1.44), "Spine")
    add_bone("Neck", (0.0, -0.005, 1.44), (0.0, -0.01, 1.53), "Chest")
    add_bone("Head", (0.0, -0.01, 1.53), (0.0, -0.01, 1.72), "Neck")

    add_bone("EyeLid_L", (-0.030, -0.070, 1.622), (-0.030, -0.102, 1.622), "Head")
    add_bone("EyeLid_R", (0.030, -0.070, 1.622), (0.030, -0.102, 1.622), "Head")

    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        add_bone(f"Shoulder_{side}", (sgn * 0.06, 0.0, 1.38), (sgn * 0.19, 0.0, 1.37), "Chest")
        add_bone(f"UpperArm_{side}", (sgn * 0.19, 0.0, 1.37), (sgn * 0.23, -0.05, 1.13), f"Shoulder_{side}")
        add_bone(f"Forearm_{side}", (sgn * 0.23, -0.05, 1.13), (sgn * 0.20, -0.25, 0.99), f"UpperArm_{side}")
        add_bone(f"Hand_{side}", (sgn * 0.20, -0.25, 0.99), (sgn * 0.18, -0.35, 0.97), f"Forearm_{side}")

        add_bone(f"Thigh_{side}", (sgn * 0.092, 0.0, 0.92), (sgn * 0.098, -0.01, 0.49), "Hips")
        add_bone(f"Shin_{side}", (sgn * 0.098, -0.01, 0.49), (sgn * 0.098, 0.01, 0.08), f"Thigh_{side}")
        add_bone(f"Foot_{side}", (sgn * 0.098, 0.01, 0.08), (sgn * 0.098, -0.12, 0.02), f"Shin_{side}")

    bone_names = [b.name for b in arm_data.edit_bones]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj, bone_names


def _add_idle_animation(arm_obj: bpy.types.Object) -> None:
    """Create smooth 180-frame (6s @ 30fps) looping idle animation with breathing, head turn, blink, and hand motion."""
    bpy.context.scene.render.fps = 30
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 180

    action = bpy.data.actions.new(name="Idle")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    pose = arm_obj.pose
    for pb in pose.bones:
        pb.rotation_mode = "XYZ"

    def key_rot(bone_name: str, frame: int, rx_deg: float, ry_deg: float, rz_deg: float) -> None:
        pb = pose.bones[bone_name]
        pb.rotation_euler = (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg))
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)

    def key_loc(bone_name: str, frame: int, dx: float, dy: float, dz: float) -> None:
        pb = pose.bones[bone_name]
        pb.location = (dx, dy, dz)
        pb.keyframe_insert(data_path="location", frame=frame)

    for f in (1, 30, 60, 90, 120, 150, 180):
        t = (f - 1) / 179.0
        breath = math.sin(t * 4.0 * math.pi)
        sway = math.sin(t * 2.0 * math.pi)

        key_rot("Hips", f, 0.0, sway * 1.1, sway * 0.8)
        key_loc("Hips", f, sway * 0.005, 0.0, abs(breath) * 0.002)
        key_rot("Spine", f, breath * 0.8, -sway * 0.7, 0.0)
        key_rot("Chest", f, breath * 1.6, -sway * 0.5, 0.0)
        key_rot("Shoulder_L", f, 0.0, -breath * 0.9, 0.0)
        key_rot("Shoulder_R", f, 0.0, breath * 0.9, 0.0)

    head_keys = [
        (1, 0.0, 0.0, 0.0),
        (36, 1.5, 0.5, -5.5),
        (75, -1.0, -0.5, 2.0),
        (115, 1.8, 0.6, 6.0),
        (150, -0.8, 0.0, -2.5),
        (180, 0.0, 0.0, 0.0),
    ]
    for f, rx, ry, rz in head_keys:
        key_rot("Neck", f, rx * 0.4, ry * 0.4, rz * 0.35)
        key_rot("Head", f, rx * 0.7, ry * 0.7, rz * 0.75)

    for f, dl, dr in ((1, 0.0, 0.0), (45, 2.8, -1.5), (90, -1.2, 3.2), (135, 2.0, -2.2), (180, 0.0, 0.0)):
        key_rot("Forearm_L", f, dl, 0.0, dl * 0.5)
        key_rot("Hand_L", f, dl * 1.4, dl * 0.6, 0.0)
        key_rot("Forearm_R", f, dr, 0.0, -dr * 0.5)
        key_rot("Hand_R", f, dr * 1.5, -dr * 0.5, 0.0)

    blink_frames = [
        (1, 0.0),
        (46, 0.0), (50, 32.0), (55, 0.0),
        (128, 0.0), (132, 32.0), (137, 0.0),
        (180, 0.0),
    ]
    for f, deg in blink_frames:
        key_rot("EyeLid_L", f, deg, 0.0, 0.0)
        key_rot("EyeLid_R", f, deg, 0.0, 0.0)


def build_shopkeeper_behind_counter(
    position: tuple[float, float, float],
    facing_yaw_deg: float,
    tex_sets: dict[str, dict[str, str]],
    mat_lib,
    collection: bpy.types.Collection,
    apply_uv_fn,
) -> bpy.types.Object:
    """Build one realistic, rigged, idle-animated Indian shopkeeper standing behind the billing counter."""
    m_skin = mat_lib.get("Shopkeeper_Skin_Mat", tex_sets["skin"], roughness=0.72, normal_strength=0.25, coat_weight=0.0)
    m_shirt = mat_lib.get("Shopkeeper_Shirt_Mat", tex_sets["shirt"], roughness=0.82, normal_strength=0.45)
    m_trousers = mat_lib.get("Shopkeeper_Trousers_Mat", tex_sets["trousers"], roughness=0.84, normal_strength=0.4)
    m_hair = mat_lib.get("Shopkeeper_Hair_Mat", tex_sets["hair"], roughness=0.68, normal_strength=0.45)
    m_shoes = mat_lib.get("Shopkeeper_Shoes_Mat", tex_sets["shoes"], roughness=0.38, normal_strength=0.25)
    m_eye = mat_lib.get("Shopkeeper_Eye_Mat", tex_sets["eye"], roughness=0.08, coat_weight=0.65)
    m_lips = mat_lib.get("Shopkeeper_Lips_Mat", tex_sets.get("lips", tex_sets["skin"]), roughness=0.68, normal_strength=0.15)

    bm = bmesh.new()

    # 1. Trousers, Belt & Shoes (mat_index = 2, 4)
    _loft_rings(
        bm,
        [
            (0.86, 0.0, 0.0, 0.145, 0.098),
            (0.92, 0.0, 0.0, 0.156, 0.106),
            (0.95, 0.0, 0.0, 0.152, 0.102),
        ],
        segments=24,
        mat_index=2,
    )
    # Leather belt
    _loft_rings(
        bm,
        [
            (0.915, 0.0, -0.002, 0.160, 0.110),
            (0.945, 0.0, -0.002, 0.160, 0.110),
        ],
        segments=24,
        mat_index=4,
    )
    for sgn in (-1.0, 1.0):
        _loft_limb(
            bm,
            [
                ((sgn * 0.090, 0.0, 0.90), 0.084, 0.082),
                ((sgn * 0.095, -0.004, 0.68), 0.074, 0.074),
                ((sgn * 0.097, -0.007, 0.48), 0.062, 0.064),
                ((sgn * 0.098, 0.004, 0.28), 0.060, 0.062),
                ((sgn * 0.098, 0.010, 0.08), 0.055, 0.056),
            ],
            segments=16,
            mat_index=2,
        )
        _loft_limb(
            bm,
            [
                ((sgn * 0.098, 0.035, 0.042), 0.046, 0.040),
                ((sgn * 0.098, -0.030, 0.036), 0.048, 0.036),
                ((sgn * 0.098, -0.105, 0.026), 0.044, 0.026),
                ((sgn * 0.098, -0.145, 0.018), 0.028, 0.016),
            ],
            segments=14,
            mat_index=4,
        )

    # 2. Tailored Collared Shirt Torso & Integrated Shoulders (mat_index = 1)
    _loft_rings(
        bm,
        [
            (0.92, 0.0, 0.0, 0.158, 0.108),
            (1.04, 0.0, -0.004, 0.156, 0.106),
            (1.19, 0.0, -0.008, 0.180, 0.118),
            (1.32, 0.0, -0.008, 0.200, 0.122),
            (1.39, 0.0, -0.006, 0.214, 0.104),
            (1.435, 0.0, -0.004, 0.125, 0.078),
            (1.465, 0.0, -0.006, 0.076, 0.068),
        ],
        segments=24,
        mat_index=1,
    )
    # Shirt collar stand & left/right collar flaps
    for sgn in (-1.0, 1.0):
        _add_box(bm, (sgn * 0.045, -0.056, 1.448), (0.062, 0.022, 0.038), mat_index=1, rot_euler=(math.radians(24.0), sgn * math.radians(-18.0), sgn * math.radians(28.0)))
    # Front button placket + pocket
    _add_box(bm, (0.0, -0.118, 1.24), (0.028, 0.012, 0.34), mat_index=1)
    _add_box(bm, (0.092, -0.112, 1.29), (0.088, 0.010, 0.10), mat_index=1)

    # Seamless half-sleeves sloping naturally from deltoid shoulder contour
    for sgn in (-1.0, 1.0):
        _loft_limb(
            bm,
            [
                ((sgn * 0.140, -0.005, 1.345), 0.064, 0.062),
                ((sgn * 0.192, -0.015, 1.310), 0.060, 0.058),
                ((sgn * 0.220, -0.030, 1.230), 0.056, 0.054),
                ((sgn * 0.226, -0.038, 1.195), 0.054, 0.052),
            ],
            segments=16,
            mat_index=1,
        )

    # 3. Skin Arms & Articulated Hands resting comfortably at counter level (mat_index = 0)
    for sgn in (-1.0, 1.0):
        _loft_limb(
            bm,
            [
                ((sgn * 0.222, -0.034, 1.215), 0.044, 0.044),
                ((sgn * 0.232, -0.050, 1.130), 0.040, 0.040),
                ((sgn * 0.218, -0.150, 1.040), 0.036, 0.036),
                ((sgn * 0.200, -0.250, 0.990), 0.028, 0.024),
                ((sgn * 0.192, -0.305, 0.980), 0.034, 0.016),
                ((sgn * 0.188, -0.352, 0.968), 0.028, 0.012),
            ],
            segments=14,
            mat_index=0,
        )
        _loft_limb(
            bm,
            [
                ((sgn * 0.172, -0.275, 0.990), 0.011, 0.010),
                ((sgn * 0.158, -0.312, 0.982), 0.009, 0.009),
            ],
            segments=10,
            mat_index=0,
        )

    # 4. Neck & Natural Proportioned Head (mat_index = 0)
    _loft_rings(
        bm,
        [
            (1.43, 0.0, -0.004, 0.058, 0.056),
            (1.50, 0.0, -0.008, 0.052, 0.052),
            (1.53, 0.0, -0.024, 0.048, 0.062),   # jawline / chin
            (1.57, 0.0, -0.012, 0.070, 0.084),   # cheeks
            (1.62, 0.0, -0.008, 0.076, 0.088),   # eye / cheekbones
            (1.67, 0.0, -0.002, 0.077, 0.089),   # forehead
            (1.71, 0.0, 0.006, 0.064, 0.076),    # upper cranium
            (1.735, 0.0, 0.010, 0.030, 0.036),   # crown
        ],
        segments=24,
        mat_index=0,
    )
    # Brow ridge + nose bridge + ears
    _loft_limb(
        bm,
        [
            ((0.0, -0.088, 1.638), 0.009, 0.007),
            ((0.0, -0.098, 1.610), 0.011, 0.010),
            ((0.0, -0.104, 1.592), 0.013, 0.011),
        ],
        segments=10,
        mat_index=0,
    )
    for sgn in (-1.0, 1.0):
        _add_uv_sphere(bm, (sgn * 0.080, 0.002, 1.608), (0.012, 0.016, 0.025), mat_index=0, u_seg=10, v_seg=8)

    # Subtle lips & mouth (mat_index = 6)
    _loft_limb(
        bm,
        [
            ((-0.020, -0.088, 1.560), 0.005, 0.006),
            ((0.0, -0.096, 1.562), 0.006, 0.008),
            ((0.020, -0.088, 1.560), 0.005, 0.006),
        ],
        segments=10,
        mat_index=6,
    )

    # 5. Full Natural Hair Cap, Back Hair, Sideburns, Eyebrows & Mustache (mat_index = 3)
    _loft_rings(
        bm,
        [
            (1.58, 0.0, 0.032, 0.070, 0.070),    # nape of neck hair
            (1.64, 0.0, 0.022, 0.076, 0.080),    # temple / back coverage (clear of ears)
            (1.68, 0.0, 0.004, 0.083, 0.094),    # full crown wrap
            (1.72, 0.0, 0.006, 0.072, 0.085),
            (1.748, 0.0, 0.008, 0.036, 0.044),
        ],
        segments=24,
        mat_index=3,
    )
    # Front bangs / hairline crest + sideburns + eyebrows + neat mustache
    _loft_limb(
        bm,
        [
            ((-0.055, -0.058, 1.682), 0.018, 0.016),
            ((0.0, -0.076, 1.688), 0.020, 0.018),
            ((0.055, -0.058, 1.682), 0.018, 0.016),
        ],
        segments=10,
        mat_index=3,
    )
    for sgn in (-1.0, 1.0):
        # Eyebrows
        _loft_limb(
            bm,
            [
                ((sgn * 0.014, -0.088, 1.640), 0.004, 0.004),
                ((sgn * 0.030, -0.085, 1.643), 0.0045, 0.004),
                ((sgn * 0.048, -0.076, 1.638), 0.0035, 0.0035),
            ],
            segments=8,
            mat_index=3,
        )
    # Trim mustache
    _loft_limb(
        bm,
        [
            ((-0.022, -0.090, 1.573), 0.004, 0.004),
            ((0.0, -0.098, 1.576), 0.0045, 0.005),
            ((0.022, -0.090, 1.573), 0.004, 0.004),
        ],
        segments=8,
        mat_index=3,
    )

    # 6. Realistic Recessed Eyeballs with Iris/Pupil Texture (mat_index = 5)
    for sgn in (-1.0, 1.0):
        _add_uv_sphere(bm, (sgn * 0.029, -0.075, 1.622), (0.0105, 0.0105, 0.0105), mat_index=5, u_seg=14, v_seg=10)

    apply_uv_fn(bm, normalize_01=False, scale_x=2.0, scale_y=2.0)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index == 5:
            for loop in f.loops:
                vx, vz = loop.vert.co.x, loop.vert.co.z
                cx = -0.029 if vx < 0 else 0.029
                u = 0.5 + (vx - cx) / 0.018
                v = 0.5 + (vz - 1.622) / 0.018
                loop[uv_layer].uv = (max(0.05, min(0.95, u)), max(0.05, min(0.95, v)))

    body_mesh = bpy.data.meshes.new("Shopkeeper_Mesh")
    bm.to_mesh(body_mesh)
    bm.free()

    for mat in (m_skin, m_shirt, m_trousers, m_hair, m_shoes, m_eye, m_lips):
        body_mesh.materials.append(mat)

    arm_obj, bone_names = _build_armature()
    arm_obj.name = "ShopkeeperRig"
    for coll in list(arm_obj.users_collection):
        coll.objects.unlink(arm_obj)
    collection.objects.link(arm_obj)

    body_obj = bpy.data.objects.new("Shopkeeper", body_mesh)
    collection.objects.link(body_obj)

    sub = body_obj.modifiers.new("SmoothSubsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.modifier_apply(modifier=sub.name)

    _assign_vertex_weights(body_obj, bone_names)
    body_obj.parent = arm_obj
    arm_mod = body_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = arm_obj

    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        bm_lid = bmesh.new()
        _add_uv_sphere(bm_lid, (sgn * 0.029, -0.074, 1.625), (0.0120, 0.0122, 0.0120), mat_index=0, u_seg=12, v_seg=8)
        to_del = [v for v in bm_lid.verts if v.co.z < 1.624]
        bmesh.ops.delete(bm_lid, geom=to_del, context="VERTS")
        apply_uv_fn(bm_lid, normalize_01=True)
        lid_mesh = bpy.data.meshes.new(f"Shopkeeper_EyeLid_{side}")
        bm_lid.to_mesh(lid_mesh)
        bm_lid.free()
        lid_mesh.materials.append(m_skin)
        lid_obj = bpy.data.objects.new(f"Shopkeeper_EyeLid_{side}", lid_mesh)
        collection.objects.link(lid_obj)
        _apply_eyelid_weights(lid_obj, f"EyeLid_{side}")
        lid_obj.parent = arm_obj
        lid_arm = lid_obj.modifiers.new("Armature", "ARMATURE")
        lid_arm.object = arm_obj

    _add_idle_animation(arm_obj)

    arm_obj.location = position
    arm_obj.rotation_euler = (0.0, 0.0, math.radians(facing_yaw_deg))
    return arm_obj
