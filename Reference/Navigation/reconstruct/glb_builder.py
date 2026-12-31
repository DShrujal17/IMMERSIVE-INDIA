"""
Pure Python glTF 2.0 binary (.glb) builder.
Depends only on Python stdlib, numpy, and Pillow.
Supports:
  - Multiple nodes with hierarchical names
  - Triangle meshes with POSITION, NORMAL, TEXCOORD_0
  - PBR Metallic-Roughness materials (baseColorTexture, baseColorFactor, roughness, metallic, emissive)
  - Transparency (alphaMode='BLEND') for glass cooler doors and clear jars
  - Embedded PNG/JPEG image buffers directly inside the single .glb file
"""
from __future__ import annotations

import io
import json
import math
import struct
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image


class MeshBuilder:
    """Accumulates geometry for a single primitive (one material)."""

    def __init__(self) -> None:
        self.positions: List[Tuple[float, float, float]] = []
        self.normals: List[Tuple[float, float, float]] = []
        self.uvs: List[Tuple[float, float]] = []
        self.indices: List[int] = []

    def add_quad(
        self,
        p0: Tuple[float, float, float],
        p1: Tuple[float, float, float],
        p2: Tuple[float, float, float],
        p3: Tuple[float, float, float],
        normal: Optional[Tuple[float, float, float]] = None,
        u0: float = 0.0,
        v0: float = 0.0,
        u1: float = 1.0,
        v1: float = 1.0,
    ) -> None:
        """Add a counter-clockwise quad (p0, p1, p2, p3)."""
        if normal is None:
            a = np.array(p1, dtype=np.float32) - np.array(p0, dtype=np.float32)
            b = np.array(p2, dtype=np.float32) - np.array(p0, dtype=np.float32)
            n = np.cross(a, b)
            ln = float(np.linalg.norm(n))
            if ln > 1e-8:
                n = n / ln
            else:
                n = np.array([0.0, 1.0, 0.0], dtype=np.float32)
            normal = (float(n[0]), float(n[1]), float(n[2]))

        base = len(self.positions)
        self.positions.extend([p0, p1, p2, p3])
        self.normals.extend([normal, normal, normal, normal])
        # glTF UV origin is top-left (0,0), bottom-right (1,1)
        self.uvs.extend([(u0, v1), (u1, v1), (u1, v0), (u0, v0)])
        self.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        uv_scale: float = 0.0,
        front_only_uv: bool = False,
        rot_y: float = 0.0,
    ) -> None:
        """Add an axis-aligned box centered at (cx, cy, cz) with size (sx, sy, sz), optionally rotated around Y."""
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        c = math.cos(rot_y)
        s = math.sin(rot_y)

        def xform(x: float, y: float, z: float) -> Tuple[float, float, float]:
            if rot_y == 0.0:
                return (cx + x, cy + y, cz + z)
            return (cx + x * c + z * s, cy + y, cz - x * s + z * c)

        def xform_n(nx: float, ny: float, nz: float) -> Tuple[float, float, float]:
            if rot_y == 0.0:
                return (nx, ny, nz)
            return (nx * c + nz * s, ny, -nx * s + nz * c)

        faces = [
            # +Z (front)
            ((-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz), (0, 0, 1), sx, sy),
            # -Z (back)
            ((hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz), (0, 0, -1), sx, sy),
            # +X (right)
            ((hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz), (1, 0, 0), sz, sy),
            # -X (left)
            ((-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz), (-1, 0, 0), sz, sy),
            # +Y (top)
            ((-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz), (0, 1, 0), sx, sz),
            # -Y (bottom)
            ((-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz), (0, -1, 0), sx, sz),
        ]
        for p0, p1, p2, p3, n, fw, fh in faces:
            if uv_scale > 0.0 and not front_only_uv:
                u1, v1 = fw * uv_scale, fh * uv_scale
            else:
                u1, v1 = 1.0, 1.0
            self.add_quad(
                xform(*p0),
                xform(*p1),
                xform(*p2),
                xform(*p3),
                xform_n(*n),
                0.0,
                0.0,
                u1,
                v1,
            )

    def add_cylinder(
        self,
        cx: float,
        cy: float,
        cz: float,
        r_bottom: float,
        r_top: float,
        height: float,
        segments: int = 16,
        cap_top: bool = True,
        cap_bottom: bool = True,
        u_repeat: float = 1.0,
        v_repeat: float = 1.0,
    ) -> None:
        """Add a vertical cylinder/frustum centered horizontally at (cx, cz), base at cy."""
        y0 = cy
        y1 = cy + height
        side_base = len(self.positions)
        slope = (r_bottom - r_top) / max(height, 1e-6)

        for i in range(segments + 1):
            t = i / segments
            ang = t * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            nx, nz = ca, sa
            ln = math.sqrt(nx * nx + slope * slope + nz * nz)
            n = (nx / ln, slope / ln, nz / ln)
            self.positions.append((cx + r_bottom * ca, y0, cz + r_bottom * sa))
            self.normals.append(n)
            self.uvs.append((t * u_repeat, v_repeat))
            self.positions.append((cx + r_top * ca, y1, cz + r_top * sa))
            self.normals.append(n)
            self.uvs.append((t * u_repeat, 0.0))

        for i in range(segments):
            i0 = side_base + i * 2
            i1 = i0 + 1
            i2 = i0 + 2
            i3 = i0 + 3
            self.indices.extend([i0, i2, i3, i0, i3, i1])

        if cap_top and r_top > 1e-5:
            tc = len(self.positions)
            self.positions.append((cx, y1, cz))
            self.normals.append((0.0, 1.0, 0.0))
            self.uvs.append((0.5, 0.5))
            for i in range(segments + 1):
                ang = (i / segments) * math.tau
                ca, sa = math.cos(ang), math.sin(ang)
                self.positions.append((cx + r_top * ca, y1, cz + r_top * sa))
                self.normals.append((0.0, 1.0, 0.0))
                self.uvs.append((0.5 + 0.5 * ca, 0.5 + 0.5 * sa))
            for i in range(segments):
                self.indices.extend([tc, tc + 1 + i + 1, tc + 1 + i])

        if cap_bottom and r_bottom > 1e-5:
            bc = len(self.positions)
            self.positions.append((cx, y0, cz))
            self.normals.append((0.0, -1.0, 0.0))
            self.uvs.append((0.5, 0.5))
            for i in range(segments + 1):
                ang = (i / segments) * math.tau
                ca, sa = math.cos(ang), math.sin(ang)
                self.positions.append((cx + r_bottom * ca, y0, cz + r_bottom * sa))
                self.normals.append((0.0, -1.0, 0.0))
                self.uvs.append((0.5 + 0.5 * ca, 0.5 + 0.5 * sa))
            for i in range(segments):
                self.indices.extend([bc, bc + 1 + i, bc + 1 + i + 1])

    def add_sphere(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        rz: float,
        lat_segs: int = 8,
        lon_segs: int = 12,
    ) -> None:
        """Add an ellipsoid centered at (cx, cy, cz)."""
        base = len(self.positions)
        for i in range(lat_segs + 1):
            v = i / lat_segs
            theta = v * math.pi
            st, ct = math.sin(theta), math.cos(theta)
            for j in range(lon_segs + 1):
                u = j / lon_segs
                phi = u * math.tau
                sp, cp = math.sin(phi), math.cos(phi)
                nx, ny, nz = st * cp, ct, st * sp
                ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                self.positions.append((cx + rx * nx, cy + ry * ny, cz + rz * nz))
                self.normals.append((nx / ln, ny / ln, nz / ln))
                self.uvs.append((u, v))
        row = lon_segs + 1
        for i in range(lat_segs):
            for j in range(lon_segs):
                a = base + i * row + j
                b = a + row
                self.indices.extend([a, a + 1, b + 1, a, b + 1, b])

    def add_lathe(
        self,
        cx: float,
        cy: float,
        cz: float,
        profile: List[Tuple[float, float]],
        segments: int = 16,
    ) -> None:
        """Revolve a list of (radius, height) points around vertical axis at (cx, cy, cz)."""
        base = len(self.positions)
        n_pts = len(profile)
        for i in range(n_pts):
            r, h = profile[i]
            # Approximate profile tangent for smooth normals
            r_prev, h_prev = profile[max(0, i - 1)]
            r_next, h_next = profile[min(n_pts - 1, i + 1)]
            dr = r_next - r_prev
            dh = h_next - h_prev
            v_uv = i / max(1, n_pts - 1)
            for j in range(segments + 1):
                u_uv = j / segments
                ang = u_uv * math.tau
                ca, sa = math.cos(ang), math.sin(ang)
                nx, ny, nz = dh * ca, -dr, dh * sa
                ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                self.positions.append((cx + r * ca, cy + h, cz + r * sa))
                self.normals.append((nx / ln, ny / ln, nz / ln))
                self.uvs.append((u_uv, 1.0 - v_uv))
        row = segments + 1
        for i in range(n_pts - 1):
            for j in range(segments):
                a = base + i * row + j
                b = a + row
                self.indices.extend([a, a + 1, b + 1, a, b + 1, b])

    def is_empty(self) -> bool:
        return len(self.indices) == 0


class GLBSceneBuilder:
    """Assembles named nodes, materials, textures, and meshes into a single .glb file."""

    def __init__(self) -> None:
        self.images: List[Tuple[bytes, str]] = []  # (bytes, mimeType)
        self.textures: List[dict] = []
        self.materials: List[dict] = []
        self.mat_map: Dict[str, int] = {}
        self.nodes: Dict[str, Dict[str, MeshBuilder]] = {}  # node_name -> {mat_name -> MeshBuilder}
        self.node_order: List[str] = []
        self.node_meta: Dict[str, dict] = {}

    def _add_image_pil(self, img: Image.Image, fmt: str = "JPEG", quality: int = 88) -> int:
        buf = io.BytesIO()
        if fmt.upper() == "PNG":
            img.save(buf, format="PNG", optimize=True)
            mime = "image/png"
        else:
            if img.mode in ("RGBA", "LA", "P"):
                img = img.convert("RGB")
            img.save(buf, format="JPEG", quality=quality, optimize=True)
            mime = "image/jpeg"
        idx = len(self.images)
        self.images.append((buf.getvalue(), mime))
        return idx

    def _add_texture_from_pil(self, img: Image.Image, fmt: str = "JPEG", quality: int = 88) -> int:
        img_idx = self._add_image_pil(img, fmt=fmt, quality=quality)
        tex_idx = len(self.textures)
        self.textures.append({"source": img_idx, "sampler": 0})
        return tex_idx

    def add_material(
        self,
        name: str,
        color: Tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0),
        metallic: float = 0.0,
        roughness: float = 0.75,
        emissive: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        texture_img: Optional[Image.Image] = None,
        texture_fmt: str = "JPEG",
        texture_quality: int = 88,
        emissive_texture: bool = False,
        double_sided: bool = False,
        alpha_mode: Optional[str] = None,
    ) -> str:
        if name in self.mat_map:
            return name
        pbr: dict = {
            "baseColorFactor": [float(c) for c in color],
            "metallicFactor": float(metallic),
            "roughnessFactor": float(roughness),
        }
        tex_idx: Optional[int] = None
        if texture_img is not None:
            tex_idx = self._add_texture_from_pil(texture_img, fmt=texture_fmt, quality=texture_quality)
            pbr["baseColorTexture"] = {"index": tex_idx}

        mat: dict = {"name": name, "pbrMetallicRoughness": pbr}
        if any(e > 0.0 for e in emissive):
            mat["emissiveFactor"] = [float(e) for e in emissive]
            if emissive_texture and tex_idx is not None:
                mat["emissiveTexture"] = {"index": tex_idx}
        if double_sided:
            mat["doubleSided"] = True
        if alpha_mode:
            mat["alphaMode"] = alpha_mode
        elif color[3] < 0.999:
            mat["alphaMode"] = "BLEND"

        self.mat_map[name] = len(self.materials)
        self.materials.append(mat)
        return name

    def get_mesh(self, node_name: str, mat_name: str, translation: Optional[Tuple[float, float, float]] = None) -> MeshBuilder:
        if node_name not in self.nodes:
            self.nodes[node_name] = {}
            self.node_order.append(node_name)
            if translation is not None:
                self.node_meta[node_name] = {"translation": list(translation)}
        if mat_name not in self.nodes[node_name]:
            self.nodes[node_name][mat_name] = MeshBuilder()
        return self.nodes[node_name][mat_name]

    def export_glb(self, path: str) -> dict:
        """Write binary glTF 2.0 (.glb) file and return stats."""
        bin_chunks = bytearray()
        buffer_views: List[dict] = []
        accessors: List[dict] = []

        def align4() -> None:
            rem = len(bin_chunks) % 4
            if rem:
                bin_chunks.extend(b"\x00" * (4 - rem))

        def push_bytes(data: bytes, target: Optional[int] = None) -> int:
            align4()
            offset = len(bin_chunks)
            bin_chunks.extend(data)
            bv: dict = {
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(data),
            }
            if target is not None:
                bv["target"] = target
            idx = len(buffer_views)
            buffer_views.append(bv)
            return idx

        # Embed images first
        gltf_images: List[dict] = []
        for img_bytes, mime in self.images:
            bv_idx = push_bytes(img_bytes)
            gltf_images.append({"bufferView": bv_idx, "mimeType": mime})

        gltf_meshes: List[dict] = []
        gltf_nodes: List[dict] = []
        root_children: List[int] = []

        total_vertices = 0
        total_triangles = 0

        for node_name in self.node_order:
            mat_dict = self.nodes[node_name]
            primitives: List[dict] = []
            for mat_name, mb in mat_dict.items():
                if mb.is_empty():
                    continue
                pos_arr = np.asarray(mb.positions, dtype=np.float32)
                norm_arr = np.asarray(mb.normals, dtype=np.float32)
                uv_arr = np.asarray(mb.uvs, dtype=np.float32)
                idx_arr = np.asarray(mb.indices, dtype=np.uint32)

                bv_pos = push_bytes(pos_arr.tobytes(), target=34962)
                bv_norm = push_bytes(norm_arr.tobytes(), target=34962)
                bv_uv = push_bytes(uv_arr.tobytes(), target=34962)
                bv_idx = push_bytes(idx_arr.tobytes(), target=34963)

                acc_pos = len(accessors)
                accessors.append(
                    {
                        "bufferView": bv_pos,
                        "componentType": 5126,  # FLOAT
                        "count": int(len(pos_arr)),
                        "type": "VEC3",
                        "min": [float(v) for v in pos_arr.min(axis=0)],
                        "max": [float(v) for v in pos_arr.max(axis=0)],
                    }
                )
                acc_norm = len(accessors)
                accessors.append(
                    {
                        "bufferView": bv_norm,
                        "componentType": 5126,
                        "count": int(len(norm_arr)),
                        "type": "VEC3",
                    }
                )
                acc_uv = len(accessors)
                accessors.append(
                    {
                        "bufferView": bv_uv,
                        "componentType": 5126,
                        "count": int(len(uv_arr)),
                        "type": "VEC2",
                    }
                )
                acc_idx = len(accessors)
                accessors.append(
                    {
                        "bufferView": bv_idx,
                        "componentType": 5125,  # UNSIGNED_INT
                        "count": int(len(idx_arr)),
                        "type": "SCALAR",
                        "min": [int(idx_arr.min())],
                        "max": [int(idx_arr.max())],
                    }
                )

                primitives.append(
                    {
                        "attributes": {
                            "POSITION": acc_pos,
                            "NORMAL": acc_norm,
                            "TEXCOORD_0": acc_uv,
                        },
                        "indices": acc_idx,
                        "material": self.mat_map[mat_name],
                    }
                )
                total_vertices += len(pos_arr)
                total_triangles += len(idx_arr) // 3

            if not primitives:
                continue
            mesh_idx = len(gltf_meshes)
            gltf_meshes.append({"name": node_name, "primitives": primitives})
            node_obj: dict = {"name": node_name, "mesh": mesh_idx}
            meta = self.node_meta.get(node_name)
            if meta and "translation" in meta:
                node_obj["translation"] = meta["translation"]
            node_idx = len(gltf_nodes)
            gltf_nodes.append(node_obj)
            root_children.append(node_idx)

        gltf = {
            "asset": {
                "version": "2.0",
                "generator": "Immersive India Photo-to-3D Reconstruction Pipeline",
            },
            "scene": 0,
            "scenes": [{"name": "ShreeGaneshKiranaStore", "nodes": root_children}],
            "nodes": gltf_nodes,
            "meshes": gltf_meshes,
            "materials": self.materials,
            "textures": self.textures,
            "samplers": [
                {
                    "magFilter": 9729,  # LINEAR
                    "minFilter": 9987,  # LINEAR_MIPMAP_LINEAR
                    "wrapS": 10497,     # REPEAT
                    "wrapT": 10497,
                }
            ],
            "images": gltf_images,
            "bufferViews": buffer_views,
            "accessors": accessors,
            "buffers": [{"byteLength": len(bin_chunks)}],
        }

        json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        # Pad JSON chunk with spaces to 4-byte boundary
        pad_j = (4 - (len(json_bytes) % 4)) % 4
        json_bytes += b" " * pad_j

        # Pad BIN chunk with zeros to 4-byte boundary
        align4()
        total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)

        with open(path, "wb") as f:
            # Header: magic, version, total length
            f.write(struct.pack("<III", 0x46546C67, 2, total_length))
            # JSON chunk
            f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
            f.write(json_bytes)
            # BIN chunk
            f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
            f.write(bin_chunks)

        return {
            "vertices": int(total_vertices),
            "triangles": int(total_triangles),
            "nodes": len(gltf_nodes),
            "materials": len(self.materials),
            "textures": len(self.textures),
            "bytes": int(total_length),
        }
