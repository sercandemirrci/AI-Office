"""Modelleme, ışık ve görüntü adımlarının ortak işlevleri."""
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.mesh_utils import mesh_linked_uv_islands
from mathutils import Matrix

import scene as plan
from kit import UNBAKED

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = plan.ROOT / "src/web/office3d/assets"
STARTED = time.time()


def option(name, default):
    for item in ARGS:
        if item.startswith(name + "="):
            return type(default)(item.split("=", 1)[1])
    return default


def log(text):
    print(f"[ofis {time.time() - STARTED:6.1f} sn] {text}", flush=True)


def material(name, texture=None, rough=0.75, metal=0.0, emit=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes["Principled BSDF"]
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Renk"
    output = color.outputs["Color"]
    if texture:
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(texture)
        uv = nodes.new("ShaderNodeUVMap")
        uv.uv_map = "Doku"
        links.new(uv.outputs["UV"], image.inputs["Vector"])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        links.new(output, mix.inputs["A"])
        links.new(image.outputs["Color"], mix.inputs["B"])
        output = mix.outputs["Result"]
    links.new(output, shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    if emit:
        links.new(output, shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = emit
    if alpha < 1:
        shader.inputs["Alpha"].default_value = alpha
        shader.inputs["Roughness"].default_value = 0.05
    return mat


def materials(files, evening):
    return {
        "mat": material("mat"),
        "mese": material("mese", files["mese"], 0.5),
        "ceviz": material("ceviz", files["ceviz"], 0.4),
        "parke": material("parke", files["parke"], 0.45),
        "terrazzo": material("terrazzo", files["terrazzo"], 0.35),
        "kumas": material("kumas", files["kumas"], 0.95),
        "hali": material("hali", files["hali"], 1.0),
        "metal": material("metal", None, 0.3, 0.9),
        "cam": material("cam", alpha=0.10),
        "kesit": material("kesit"),
        "isikli": material("isikli", emit=6.0 if evening else 0.6),
    }


def set_period(mats, evening):
    mats["isikli"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 6.0 if evening else 0.6


class Surface:
    """Bir modelin ışık haritasındaki yüzey parçaları, metre ölçeğinde."""

    def __init__(self, obj, hidden, detail):
        mesh = obj.data
        self.mesh, self.detail = mesh, detail
        mesh.uv_layers.active = mesh.uv_layers.new(name="Isik")
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        nl, nf = len(mesh.loops), len(mesh.polygons)
        uv = np.empty(nl * 2)
        mesh.uv_layers["Isik"].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        start, total = np.empty(nf, np.int32), np.empty(nf, np.int32)
        mesh.polygons.foreach_get("loop_start", start)
        mesh.polygons.foreach_get("loop_total", total)
        area, center, normal = np.empty(nf), np.empty(nf * 3), np.empty(nf * 3)
        mesh.polygons.foreach_get("area", area)
        mesh.polygons.foreach_get("center", center)
        mesh.polygons.foreach_get("normal", normal)
        face_of = np.repeat(np.arange(nf), total)
        # Yüzün UV alanı (ayakkabı bağı formülü)
        following = np.arange(nl) + 1
        following[start + total - 1] = start
        flat = np.abs(np.bincount(face_of, uv[:, 0] * uv[following, 1] - uv[following, 0] * uv[:, 1], nf)) / 2
        uv *= math.sqrt(area.sum() / max(flat.sum(), 1e-9))
        # Zemine değen veya duvarın içinde kalan yüzler haritada yer tutmaz.
        dark = hidden(center.reshape(-1, 3), normal.reshape(-1, 3))
        unbaked = [i for i, m in enumerate(mesh.materials) if m.name in UNBAKED]
        if unbaked:
            slot = np.empty(nf, np.int32)
            mesh.polygons.foreach_get("material_index", slot)
            dark |= np.isin(slot, unbaked)
        island = np.zeros(nf, np.int64)
        for i, faces in enumerate(mesh_linked_uv_islands(mesh)):
            island[faces] = i + 1
        island[dark] = 0
        _, island = np.unique(np.append(island, 0), return_inverse=True)
        self.of_loop = island[:-1][face_of]
        count = island.max() + 1
        low, high = np.full((count, 2), 1e9), np.full((count, 2), -1e9)
        np.minimum.at(low, self.of_loop, uv)
        np.maximum.at(high, self.of_loop, uv)
        span = np.maximum(high - low, 1e-6)
        unit = (uv - low[self.of_loop]) / span[self.of_loop]
        turned = span[:, 1] > span[:, 0]
        self.unit = np.where(turned[self.of_loop][:, None], unit[:, ::-1], unit)
        self.span = np.where(turned[:, None], span[:, ::-1], span)
        self.span[0] = 0
        self.normal, self.center, self.lit = normal.reshape(-1, 3), center.reshape(-1, 3), island[:-1] > 0
        self.face_of = face_of

    def pixels(self, density):
        size = np.maximum(2, np.round(self.span * density * self.detail)).astype(int)
        size[0] = (2, 2)
        return size

    def write(self, places, sizes, scale):
        """Parçaları piksel konumlarına yazar.

        Isik panelde okunur: yarım piksel içeride kalır, komşu parçanın ışığı sızmaz.
        Pisir hesapta kullanılır: piksel sınırına kadar uzanır, ince parçalarda da her piksel dolar.
        """
        pixel = self.unit * sizes[self.of_loop] + places[self.of_loop]
        low, high = np.full((len(self.lit), 2), 1e9), np.full((len(self.lit), 2), -1e9)
        np.minimum.at(low, self.face_of, pixel)
        np.maximum.at(high, self.face_of, pixel)
        # Her yüzün modelin haritasında kapladığı pikseller: sol, alt, sağ, üst
        self.box = np.concatenate([np.floor(low + 0.01), np.ceil(high - 0.01)], axis=1).astype(int)
        for name, inner, shift in (("Isik", np.maximum(sizes - 1, 1e-3), 0.5), ("Pisir", sizes, 0.0)):
            uv = (self.unit * inner[self.of_loop] + places[self.of_loop] + shift) / scale
            uv[self.of_loop == 0] = (places[0] + 1) / scale
            layer = self.mesh.uv_layers.get(name) or self.mesh.uv_layers.new(name=name)
            layer.data.foreach_set("uv", uv.astype(np.float32).ravel())


def shelves(sizes, width, height=None, gap=1):
    """Dikdörtgenleri yüksekliğe göre raflara dizer."""
    places = np.zeros((len(sizes), 2), int)
    x = y = shelf = 0
    for i in np.lexsort((-sizes[:, 0], -sizes[:, 1])):
        w, h = sizes[i]
        if x + w > width:
            x, y, shelf = 0, y + shelf + gap, 0
            if w > width:
                return None, 0
        places[i] = (x, y)
        x += w + gap
        shelf = max(shelf, h)
        if height and y + shelf > height:
            return None, 0
    return places, y + shelf


def layout_lightmap(scene, surfaces, size):
    """Tekrarlanan modeller ortak karo, tek kullanılan modeller parça parça yerleşir. En yüksek yoğunluk aranır."""
    uses = {}
    for item in scene.items:
        uses[item[0]] = uses.get(item[0], 0) + 1

    def attempt(density):
        rects, owners, local = [], [], {}
        for name, surface in surfaces.items():
            sizes = surface.pixels(density)
            if uses[name] == 1:
                local[name] = (sizes, None, None)
                continue
            width = max(int(math.sqrt(sizes.prod(axis=1).sum()) * 1.15) + 2, sizes[:, 0].max())
            places, height = shelves(sizes, width)
            local[name] = (sizes, places, (width, height))
        for index, item in enumerate(scene.items):
            sizes, _, tile = local[item[0]]
            if tile:
                rects.append(tile)
                owners.append((index, -1))
            else:
                rects.extend(map(tuple, sizes))
                owners.extend((index, i) for i in range(len(sizes)))
        places, _ = shelves(np.array(rects), size, size)
        return None if places is None else (places, owners, local)

    low, high, best = 4.0, 260.0, None
    for _ in range(9):
        middle = math.sqrt(low * high)
        result = attempt(middle)
        if result:
            low, best = middle, result
        else:
            high = middle
    places, owners, local = best
    tiles = [None] * len(scene.items)
    rects = [None] * len(scene.items)  # Her yerleşimin parçaları: x, y, en, boy (piksel)
    corners = [(0, 0)] * len(scene.items)
    single = {}
    for place, (index, part) in zip(places, owners):
        name = scene.items[index][0]
        if part < 0:
            sizes, spots, (w, h) = local[name]
            rects[index] = np.concatenate([spots + place, sizes], axis=1)
            corners[index] = place
            tiles[index] = (place[0] / size, place[1] / size, w / size, h / size)
        else:
            single.setdefault(index, []).append(place)
            tiles[index] = (0.0, 0.0, 1.0, 1.0)
    for index, spots in single.items():
        name = scene.items[index][0]
        rects[index] = np.concatenate([np.array(spots), local[name][0]], axis=1)
        surfaces[name].write(np.array(spots), local[name][0], np.array([size, size]))
    for name, (sizes, spots, tile) in local.items():
        if tile:
            surfaces[name].write(spots, sizes, np.array(tile))
    return tiles, rects, corners, low


def item_matrix(item):
    _, _, x, y, z, rot = item
    return Matrix.Translation((x, -z, y)) @ Matrix.Rotation(math.radians(rot), 4, "Z")


def merged(scene, objects, tiles, mats, groups):
    """Seçilen duvar gruplarındaki yerleşimi tek ağda birleştirir. Yalnızca ışık hesabında kullanılır."""
    verts, starts, loops_v, colors, uv0, uv1, slots, smooth, normals = [], [], [], [], [], [], [], [], []
    names = list(mats)
    vertex_base = loop_base = 0
    cache = {}
    for item, tile in zip(scene.items, tiles):
        name = item[0]
        if item[1] not in groups:
            continue
        if name not in cache:
            mesh = objects[name].data
            nv, nl, nf = len(mesh.vertices), len(mesh.loops), len(mesh.polygons)
            co, lv = np.empty(nv * 3, np.float32), np.empty(nl, np.int32)
            mesh.vertices.foreach_get("co", co)
            mesh.loops.foreach_get("vertex_index", lv)
            start, mi = np.empty(nf, np.int32), np.empty(nf, np.int32)
            mesh.polygons.foreach_get("loop_start", start)
            mesh.polygons.foreach_get("material_index", mi)
            color = np.empty(nl * 4, np.float32)
            mesh.color_attributes["Renk"].data.foreach_get("color", color)
            a, b = np.empty(nl * 2, np.float32), np.empty(nl * 2, np.float32)
            mesh.uv_layers["Doku"].data.foreach_get("uv", a)
            mesh.uv_layers["Pisir"].data.foreach_get("uv", b)
            normal = np.empty(nl * 3, np.float32)
            mesh.corner_normals.foreach_get("vector", normal)
            slot = np.array([names.index(m.name) for m in mesh.materials], np.int32)[mi]
            # Cam ışığı geçirir, bu yüzden hesaba girmez.
            keep = slot != names.index("cam")
            total = np.diff(np.append(start, nl))
            loops = np.repeat(keep, total)
            total = total[keep]
            start = np.concatenate([[0], np.cumsum(total)[:-1]]).astype(np.int32) if len(total) else np.empty(0, np.int32)
            cache[name] = (co.reshape(-1, 3), lv[loops], start, slot[keep], color.reshape(-1, 4)[loops].ravel(), a.reshape(-1, 2)[loops].ravel(), b.reshape(-1, 2)[loops], normal.reshape(-1, 3)[loops])
        co, lv, start, slot, color, a, b, normal = cache[name]
        m = np.array(item_matrix(item))
        verts.append(co @ m[:3, :3].T + m[:3, 3])
        normals.append(normal @ m[:3, :3].T)
        loops_v.append(lv + vertex_base)
        starts.append(start + loop_base)
        slots.append(slot)
        colors.append(color)
        uv0.append(a)
        x, y, w, h = tile
        uv1.append(b * [w, h] + [x, y])
        vertex_base += len(co)
        loop_base += len(lv)
    mesh = bpy.data.meshes.new("birlesik")
    v = np.concatenate(verts).astype(np.float32)
    lv, st = np.concatenate(loops_v), np.concatenate(starts)
    mesh.vertices.add(len(v))
    mesh.vertices.foreach_set("co", v.ravel())
    mesh.loops.add(len(lv))
    mesh.loops.foreach_set("vertex_index", lv)
    mesh.polygons.add(len(st))
    mesh.polygons.foreach_set("loop_start", st)
    for m in mats.values():
        mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index", np.concatenate(slots))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(st), bool))
    mesh.update(calc_edges=True)
    mesh.color_attributes.new("Renk", "FLOAT_COLOR", "CORNER").data.foreach_set("color", np.concatenate(colors))
    mesh.uv_layers.new(name="Doku").data.foreach_set("uv", np.concatenate(uv0))
    mesh.uv_layers.new(name="Isik").data.foreach_set("uv", np.concatenate(uv1).astype(np.float32).ravel())
    mesh.normals_split_custom_set(np.concatenate(normals))
    obj = bpy.data.objects.new("birlesik", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lights(evening):
    world = bpy.data.worlds.new("gok")
    bpy.context.scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.10, 0.16, 0.32, 1) if evening else (0.80, 0.88, 1.0, 1)
    background.inputs["Strength"].default_value = 0.32 if evening else 0.62

    def add(data, matrix):
        obj = bpy.data.objects.new(data.name, data)
        obj.matrix_world = matrix
        bpy.context.scene.collection.objects.link(obj)
        return obj

    if not evening:
        sun = bpy.data.lights.new("gunes", "SUN")
        sun.energy, sun.angle, sun.color = 3.1, math.radians(2.2), (1.0, 0.90, 0.75)
        # Güneş kuzeybatıdan gelir, pencerelerin ışığı odaların içine düşer.
        add(sun, Matrix.Rotation(math.radians(-58), 4, "Z") @ Matrix.Rotation(math.radians(-49), 4, "X"))
        return
    warm = (1.0, 0.70, 0.40)
    for item in plan.lamps():
        kind, x, y, z, power = item[:5]
        if kind == "nokta":
            data = bpy.data.lights.new("lamba", "POINT")
            data.energy, data.shadow_soft_size = power, 0.06
            add(data, Matrix.Translation((x, -z, y)))
        else:
            data = bpy.data.lights.new("alan", "AREA")
            data.shape = "RECTANGLE"
            data.size, data.size_y = (0.06, 1.9) if kind == "cizgi" else item[5:7]
            data.energy = power
            add(data, Matrix.Translation((x, -z, y)))
        data.color = warm if kind != "alan" else (1.0, 0.80, 0.56)


def camera(target, size, azimuth, elevation, resolution):
    data = bpy.data.cameras.new("kamera")
    data.type, data.ortho_scale = "ORTHO", size
    data.clip_end = 200
    obj = bpy.data.objects.new("kamera", data)
    a, e = math.radians(azimuth), math.radians(elevation)
    # Azimut 45: güneydoğudan bakış
    direction = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    center = np.array([target[0], -target[1], target[2]])
    obj.matrix_world = Matrix.Translation(center + direction * 60) @ (Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.pi / 2 - e, 4, "X"))
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.scene.camera = obj
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = resolution
    return obj


def cycles(samples, threads=10):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = False
    s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.glossy_bounces = 5, 4, 1
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.cycles.use_denoising = True
    s.render.threads_mode = "FIXED"
    s.render.threads = threads
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"


def preview(scene, objects, mats, folder):
    for index, item in enumerate(scene.items):
        if item[1] in {"g", "d", "k2", "b2"}:
            continue
        obj = bpy.data.objects.new(f"{item[0]}.{index}", objects[item[0]].data)
        obj.matrix_world = item_matrix(item)
        bpy.context.scene.collection.objects.link(obj)
    for obj in objects.values():
        obj.hide_render = True
    lights(option("saat", "gunduz") == "aksam")
    cycles(option("ornek", 24))
    views = {
        "genel": ((12, 8.4, 0.2), 33, 45, 36, (1600, 1000)),
        "yazilim": ((5.5, 2.9, 0.6), 11.5, 45, 34, (1400, 900)),
        "mudur": ((13.6, 3.0, 0.6), 7.5, 45, 34, (1200, 900)),
        "yonetim": ((20, 3.0, 0.6), 10, 45, 34, (1400, 900)),
        "ortak": ((6.5, 8.0, 0.6), 12, 45, 34, (1400, 900)),
        "kahve": ((17.5, 8.0, 0.6), 10, 45, 34, (1400, 900)),
        "tasarim": ((3.4, 13.2, 0.6), 9, 45, 34, (1200, 900)),
        "toplanti": ((11.2, 13.2, 0.6), 10, 45, 34, (1400, 900)),
        "pazarlama": ((20, 13.2, 0.6), 10, 45, 34, (1400, 900)),
    }
    for name in option("gorunum", "genel").split(","):
        camera(*views[name])
        bpy.context.scene.render.filepath = str(Path(folder) / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        log(f"önizleme {name}")
