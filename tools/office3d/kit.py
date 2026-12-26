"""Modelleme araçları. Parçalar Blender eksenlerinde kurulur: z yukarı, ön yüz -y, birim metre."""
import math
import random
from contextlib import contextmanager

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

# Işık haritası almayan malzemeler. Çalışma anında yansıma veya saydamlıkla çizilir.
UNBAKED = {"cam", "isikli", "kesit", "metal"}  # Işık haritası kullanmayan malzemeler

# Doku döşemesinin metre cinsinden boyu: damar yönü, dik yön.
TILES = {"mese": (1.1, 0.55), "ceviz": (1.1, 0.55), "parke": (2.0, 2.0), "terrazzo": (1.8, 1.8), "kumas": (0.22, 0.22), "hali": (0.7, 0.7)}


def rgb(hex_color):
    values = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values)


def shade(hex_color, amount):
    """Rengi açar (+) veya koyulaştırır (-)."""
    parts = [int(hex_color[i : i + 2], 16) for i in (1, 3, 5)]
    target = 255 if amount > 0 else 0
    return "#" + "".join(f"{round(p + (target - p) * abs(amount)):02x}" for p in parts)


def euler(rx=0, ry=0, rz=0):
    return (
        Matrix.Rotation(math.radians(rz), 4, "Z") @ Matrix.Rotation(math.radians(ry), 4, "Y") @ Matrix.Rotation(math.radians(rx), 4, "X")
    )


def smooth_path(points, steps=6):
    """Noktalardan geçen yumuşak eğri (Catmull-Rom)."""
    pts = [Vector(p) for p in points]
    if len(pts) < 3:
        return pts
    full = [pts[0] * 2 - pts[1], *pts, pts[-1] * 2 - pts[-2]]
    result = []
    for i in range(1, len(full) - 2):
        a, b, c, d = full[i - 1 : i + 3]
        for step in range(steps):
            t = step / steps
            result.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [*result, pts[-1]]


def rounded_rect(w, d, r, seg=5):
    r = min(r, w / 2 - 1e-4, d / 2 - 1e-4)
    points = []
    for cx, cy, start in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(seg + 1):
            angle = math.radians(start + 90 * i / seg)
            points.append((cx + r * math.cos(angle), cy + r * math.sin(angle)))
    return points


class Model:
    """Bir mobilyanın bütün parçaları. finish() tek bir ağ üretir."""

    def __init__(self, name, seed=1, detail=1.0):
        self.name = name
        self.detail = detail  # Işık haritasındaki pay
        self.random = random.Random(f"{name}{seed}")
        self.stack = [Matrix.Identity(4)]
        self.verts, self.faces, self.mats, self.colors, self.uvs = [], [], [], [], []
        self.slots = []
        self.planes = []  # Görünmeyen düzlemler: (eksen, konum)

    def hidden(self, center, normal):
        """Zemine oturan ve duvarın içinde kalan yüzler."""
        dark = (normal[:, 2] < -0.9) & (np.abs(center[:, 2]) < 0.025)
        for axis, value in self.planes:
            dark |= (np.abs(normal[:, axis]) > 0.9) & (np.abs(center[:, axis] - value) < 0.002)
        return dark

    @contextmanager
    def at(self, x=0, y=0, z=0, rx=0, ry=0, rz=0, scale=1):
        self.stack.append(self.stack[-1] @ Matrix.Translation((x, y, z)) @ euler(rx, ry, rz) @ Matrix.Scale(scale, 4))
        yield self
        self.stack.pop()

    def add(self, bm, color, mat, matrix=Matrix.Identity(4)):
        """Parçayı ekler. Doku yönü parçanın en uzun kenarını izler."""
        bm.normal_update()
        if mat not in self.slots:
            self.slots.append(mat)
        slot = self.slots.index(mat)
        value = (*rgb(color), 1.0) if isinstance(color, str) else color
        base = len(self.verts)
        world = self.stack[-1] @ matrix
        coords = np.array([v.co for v in bm.verts]) if bm.verts else np.zeros((0, 3))
        extent = coords.max(0) - coords.min(0)
        long_axis = int(np.argmax(extent))
        shift = Vector((self.random.random() * 7, self.random.random() * 7))
        flip = world.determinant() < 0
        self.verts.extend(world @ v.co for v in bm.verts)
        for face in bm.faces:
            loops = list(face.verts)
            if flip:
                loops.reverse()
            self.faces.append([base + v.index for v in loops])
            self.mats.append(slot)
            self.colors.append(value)
            normal_axis = max(range(3), key=lambda a: abs(face.normal[a]))
            rest = [a for a in range(3) if a != normal_axis]
            if long_axis in rest:
                u_axis = long_axis
                v_axis = next(a for a in rest if a != long_axis)
            else:
                u_axis, v_axis = rest
            tile = TILES.get(mat, (1, 1))
            self.uvs.append([((v.co[u_axis] + shift.x) / tile[0], (v.co[v_axis] + shift.y) / tile[1]) for v in loops])
        bm.free()

    # Parçalar

    def box(self, size, at=(0, 0, 0), color="#ffffff", mat="mat", bevel=0.006, seg=2, rot=(0, 0, 0), top=1.0):
        """Kenarları yuvarlatılmış kutu. at merkezdir, top üst yüzün daralma oranıdır."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            k = top if v.co.z > 0 else 1
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2]))
        b = min(bevel, min(size) * 0.49)
        if b > 0.0004:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        bm.verts.index_update()
        self.add(bm, color, mat, Matrix.Translation(at) @ euler(*rot))

    def slab(self, outline, height, at=(0, 0, 0), color="#ffffff", mat="mat", bevel=0.006, seg=2, rot=(0, 0, 0)):
        """Düz bir dış çizgiyi yükseltir. at tabandır."""
        bm = bmesh.new()
        lower = [bm.verts.new((x, y, 0)) for x, y in outline]
        upper = [bm.verts.new((x, y, height)) for x, y in outline]
        bm.faces.new(reversed(lower))
        bm.faces.new(upper)
        count = len(outline)
        for i in range(count):
            bm.faces.new((lower[i], lower[(i + 1) % count], upper[(i + 1) % count], upper[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if bevel > 0:
            rim = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
            bmesh.ops.bevel(bm, geom=rim, offset=min(bevel, height * 0.45), segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        bm.verts.index_update()
        self.add(bm, color, mat, Matrix.Translation(at) @ euler(*rot))

    def lathe(self, profile, at=(0, 0, 0), color="#ffffff", mat="mat", seg=24, rot=(0, 0, 0), stretch=(1, 1)):
        """(yarıçap, yükseklik) çizgisini z ekseni etrafında döndürür."""
        bm = bmesh.new()
        rings = []
        for r, z in profile:
            if r < 1e-5:
                rings.append([bm.verts.new((0, 0, z))])
            else:
                rings.append([
                    bm.verts.new((r * math.cos(math.tau * i / seg) * stretch[0], r * math.sin(math.tau * i / seg) * stretch[1], z)) for i in range(seg)
                ])
        for a, b in zip(rings, rings[1:]):
            for i in range(seg):
                j = (i + 1) % seg
                corner = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
                unique = list(dict.fromkeys(corner))
                if len(unique) > 2:
                    bm.faces.new(unique)
        for ring, down in ((rings[0], True), (rings[-1], False)):
            if len(ring) > 1:
                bm.faces.new(reversed(ring) if down else ring)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.verts.index_update()
        self.add(bm, color, mat, Matrix.Translation(at) @ euler(*rot))

    def cyl(self, r, h, at=(0, 0, 0), color="#ffffff", mat="mat", seg=24, bevel=0.004, rot=(0, 0, 0), r2=None):
        """at tabandır."""
        r2 = r if r2 is None else r2
        b = min(bevel, h * 0.4, r * 0.8, r2 * 0.8)
        profile = [(0, 0), (r - b, 0), (r - b * 0.3, b * 0.3), (r, b), (r2, h - b), (r2 - b * 0.3, h - b * 0.3), (r2 - b, h), (0, h)]
        self.lathe(profile, at, color, mat, seg, rot)

    def tube(self, points, r, color="#ffffff", mat="mat", seg=8, steps=6, closed=False, taper=1.0):
        path = smooth_path(points, steps) if steps > 1 else [Vector(p) for p in points]
        bm = bmesh.new()
        rings = []
        normal = None
        for i, point in enumerate(path):
            before = path[i - 1] if i else (path[-2] if closed else point)
            after = path[i + 1] if i + 1 < len(path) else (path[1] if closed else point)
            tangent = (after - before).normalized()
            if normal is None:
                normal = tangent.orthogonal().normalized()
            normal = (normal - tangent * normal.dot(tangent)).normalized()
            side = tangent.cross(normal)
            radius = r * (1 + (taper - 1) * i / max(1, len(path) - 1))
            rings.append([
                bm.verts.new(point + (normal * math.cos(math.tau * k / seg) + side * math.sin(math.tau * k / seg)) * radius) for k in range(seg)
            ])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        if not closed:
            bm.faces.new(reversed(rings[0]))
            bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.verts.index_update()
        self.add(bm, color, mat)

    def cushion(self, size, at=(0, 0, 0), color="#ffffff", mat="kumas", r=0.05, puff=0.02, rot=(0, 0, 0), curve=0.0, cuts=7, top=1.0):
        """Döşemeli yastık. curve sırt kavisi verir, puff ortayı şişirir."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
        half = Vector(size) / 2
        r = min(r, min(half) * 0.98)
        inner = half - Vector((r, r, r))
        for v in bm.verts:
            p = v.co.copy()
            # Kenara yakın bölgeye daha çok nokta düşer.
            p = Vector([math.copysign(abs(c) ** 0.72, c) for c in p])
            q = Vector([p[a] * half[a] for a in range(3)])
            core = Vector([max(-inner[a], min(inner[a], q[a])) for a in range(3)])
            away = q - core
            q = core + away.normalized() * r if away.length > 1e-9 else core
            u, w = q.x / half.x, q.y / half.y
            q.z += math.copysign(puff, q.z) * max(0, (1 - u * u)) * max(0, (1 - w * w)) if abs(q.z) > 1e-6 else 0
            if top != 1.0:
                q.x *= 1 + (top - 1) * (q.y / half.y + 1) / 2
            q.z += curve * u * u
            v.co = q
        bm.verts.index_update()
        self.add(bm, color, mat, Matrix.Translation(at) @ euler(*rot))

    def ball(self, r, at=(0, 0, 0), color="#ffffff", mat="mat", seg=20, rot=(0, 0, 0)):
        radii = (r, r, r) if isinstance(r, (int, float)) else r
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]))
        bm.verts.index_update()
        self.add(bm, color, mat, Matrix.Translation(at) @ euler(*rot))

    def leaf(self, length, width, color, bend=0.5, fold=0.25, seg=6, tip=1.6, wave=0.0):
        """Kökü başlangıç noktasında, +y yönünde uzayan iki yüzlü yaprak."""
        bm = bmesh.new()
        rows = []
        angle, y, z = 0.0, 0.0, 0.0
        for i in range(seg + 1):
            t = i / seg
            half = width / 2 * (math.sin(math.pi * min(1, t**0.8)) ** (1 / tip) if 0 < t < 1 else 0.02)
            lift = half * fold + wave * math.sin(t * 14) * half
            c, s = math.cos(angle), math.sin(angle)
            row = []
            for x in (-half, 0, half):
                up = lift if x else 0
                row.append(bm.verts.new((x, y - s * up * -1, z + c * up)))
            rows.append(row)
            y += c * length / seg
            z += s * length / seg
            angle -= bend / seg
        for a, b in zip(rows, rows[1:]):
            for k in (0, 1):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
        # Arka yüz ayrı ağdır, böylece ışık iki tarafta da doğru hesaplanır.
        geometry = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])["geom"]
        back = [item for item in geometry if isinstance(item, bmesh.types.BMFace)]
        bmesh.ops.translate(bm, verts=[item for item in geometry if isinstance(item, bmesh.types.BMVert)], vec=(0, 0, -0.0012))
        bmesh.ops.reverse_faces(bm, faces=back)
        bm.verts.index_update()
        self.add(bm, color, "mat")

    # Ağ üretimi

    def finish(self, materials):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for slot in self.slots:
            mesh.materials.append(materials[slot])
        mesh.polygons.foreach_set("material_index", self.mats)
        color = mesh.color_attributes.new("Renk", "FLOAT_COLOR", "CORNER")
        counts = [len(face) for face in self.faces]
        color.data.foreach_set("color", np.repeat(np.array(self.colors, dtype=np.float32), counts, axis=0).ravel())
        uv = mesh.uv_layers.new(name="Doku")
        uv.data.foreach_set("uv", np.array([c for face in self.uvs for c in face], dtype=np.float32).ravel())
        mesh.polygons.foreach_set("use_smooth", [True] * len(self.faces))
        mesh.update()
        mesh.set_sharp_from_angle(angle=math.radians(38))
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        modifier = obj.modifiers.new("normal", "WEIGHTED_NORMAL")
        modifier.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier="normal")
        return obj
