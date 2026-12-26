"""Işığı dokuya işler ve panelin okuduğu dosyaları yazar.

ofis.bin   Modellerin sıkıştırılmış köşe ve yüz verisi
ofis.json  Model bölümleri, yerleşim, ekranlar ve karakterlerin ışık ızgarası
isik-*.webp  Gündüz ve akşam ışık haritası
"""
import hashlib
import json
import math
from pathlib import Path

import bpy
import numpy as np

import build_steps as steps
import scene as plan

FRONT = {"g", "d"}
RANGE = {"gunduz": 2.0, "aksam": 1.6}  # Haritada tam beyaza karşılık gelen ışık
BACK = {"gunduz": (0.40, 0.41, 0.44), "aksam": (0.07, 0.08, 0.11)}  # Duvara yaslı yüzlerin ışığı
PROBE = 0.5  # Karakter ışık ızgarasının aralığı, metre


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)


def pixels_of(image):
    w, h = image.size
    data = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(h, w, 4)


def bake(obj, image, margin):
    for slot in obj.material_slots:
        nodes = slot.material.node_tree.nodes
        node = nodes.get("hedef") or nodes.new("ShaderNodeTexImage")
        node.name, node.image = "hedef", image
        nodes.active = node
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.data.uv_layers.active = obj.data.uv_layers["Isik"]
    obj.data.uv_layers["Isik"].active_render = True
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=margin, margin_type="EXTEND", use_clear=True)


def denoise(image, folder):
    """Haritayı Blender'ın kendi gürültü gidericisinden geçirir."""
    s = bpy.context.scene
    for obj in s.collection.objects:
        obj.hide_render = True
    s.use_nodes = True
    tree = s.node_tree
    tree.nodes.clear()
    source, clean, out = tree.nodes.new("CompositorNodeImage"), tree.nodes.new("CompositorNodeDenoise"), tree.nodes.new("CompositorNodeComposite")
    source.image = image
    tree.links.new(source.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs["Image"], out.inputs["Image"])
    s.render.resolution_x, s.render.resolution_y = image.size
    s.render.resolution_percentage = 100
    s.cycles.samples = 1
    s.cycles.use_denoising = False
    if not s.camera:
        steps.camera((0, 0, 0), 1, 45, 35, tuple(image.size))
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "16"
    s.render.filepath = str(Path(folder) / "temiz.exr")
    bpy.ops.render.render(write_still=True)
    s.use_nodes = False
    for obj in s.collection.objects:
        obj.hide_render = False
    result = bpy.data.images.load(s.render.filepath)
    result.colorspace_settings.name = "Non-Color"
    data = pixels_of(result).copy()
    bpy.data.images.remove(result)
    Path(s.render.filepath).unlink()
    return data


def save_webp(rgb, path, quality):
    h, w = rgb.shape[:2]
    image = bpy.data.images.new("kayit", w, h)
    image.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1))], axis=2).astype(np.float32).ravel())
    image.filepath_raw = str(path)
    image.file_format = "WEBP"
    image.save(quality=quality)
    bpy.data.images.remove(image)


def probes(mats):
    """Karakter boyunda yatay ızgara. Kendisi ışığı engellemez."""
    w, d = plan.LAYOUT["size"]
    nx, nz = math.ceil(w / PROBE), math.ceil(d / PROBE)
    mesh = bpy.data.meshes.new("izgara")
    mesh.from_pydata([(0, 0, 1.3), (nx * PROBE, 0, 1.3), (nx * PROBE, -nz * PROBE, 1.3), (0, -nz * PROBE, 1.3)], [], [(3, 2, 1, 0)])
    uv = mesh.uv_layers.new(name="Isik")
    # Satır 0 kuzeydedir.
    for loop, value in zip(range(4), ((0, 1), (1, 1), (1, 0), (0, 0))):
        uv.data[loop].uv = value
    mesh.materials.append(bpy.data.materials.new("izgara"))
    mesh.materials[0].use_nodes = True
    obj = bpy.data.objects.new("izgara", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for flag in ("visible_diffuse", "visible_shadow", "visible_glossy", "visible_camera", "visible_transmission"):
        setattr(obj, flag, False)
    return obj, nx, nz


def light(scene, surfaces, rects, corners, room, front, size, mats, option, log, period, layout):
    for obj in [o for o in bpy.context.scene.collection.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(obj)
    steps.set_period(mats, period == "aksam")
    steps.lights(period == "aksam")
    steps.cycles(option("ornek", 48), option("cekirdek", 10))
    log(f"ışık hesabı başladı: {period}, {size} piksel")
    layers = []
    for obj in (room, front):
        image = bpy.data.images.new("isik", size, size, float_buffer=True, alpha=False)
        bake(obj, image, 6)
        layers.append((image, pixels_of(image)))
    image, data = layers[0]
    for index, item in enumerate(scene.items):
        if item[1] in FRONT:
            for x, y, w, h in rects[index]:
                data[y : y + h + 1, x : x + w + 1] = layers[1][1][y : y + h + 1, x : x + w + 1]
            continue
        if item[1] != "ic":
            continue
        # Duvara yaslı yüzler hesapta karanlık kalır, ama kamera dönüp o duvar gizlenince görünür.
        matrix = np.array(steps.item_matrix(item))
        surface = surfaces[item[0]]
        normal, center = surface.normal @ matrix[:3, :3].T, surface.center @ matrix[:3, :3].T + matrix[:3, 3]
        behind = ((normal[:, 1] > 0.8) & (center[:, 1] > -0.45)) | ((normal[:, 0] < -0.8) & (center[:, 0] < 0.45))
        ox, oy = corners[index]
        for x0, y0, x1, y1 in surface.box[behind & surface.lit]:
            area = data[oy + y0 : oy + y1, ox + x0 : ox + x1, :3]
            np.maximum(area, BACK[period], out=area)
    image.pixels.foreach_set(data.ravel())
    bpy.data.images.remove(layers[1][0])
    log("ışık hesabı bitti")
    grid, nx, nz = probes(mats)
    small = bpy.data.images.new("izgara", nx, nz, float_buffer=True, alpha=False)
    bpy.context.scene.cycles.samples = 256
    bake(grid, small, 0)
    probe = pixels_of(small)[..., :3].copy()
    # Dar gölgeler karakteri bir adımda karartmasın diye komşularla yumuşatılır.
    pad = np.pad(probe, ((1, 1), (1, 1), (0, 0)), mode="edge")
    probe = sum(pad[1 + dy : 1 + dy + nz, 1 + dx : 1 + dx + nx] * (4 if not (dx or dy) else 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 12
    data = denoise(image, plan.ROOT / "src/web/office3d/assets")[..., :3]
    log(f"en parlak ışık {np.percentile(data, 99.5):.2f}, ortalama {data.mean():.2f}")
    save_webp(to_srgb(data / RANGE[period]), steps.OUT / f"isik-{period}.webp", 93)
    path = steps.OUT / f"izgara-{period}.json"
    bpy.data.objects.remove(grid)
    path.write_text(json.dumps({"layout": layout, "columns": nx, "rows": nz, "step": PROBE, "range": RANGE[period], "values": [round(float(v), 3) for v in probe.ravel()]}, separators=(",", ":")), encoding="utf8")


def geometry(scene, objects, tiles):
    """Modelleri köşe başına 24 bayta sıkıştırır ve tek dosyaya yazar."""
    chunks, offset, models = [], 0, {}

    def push(array):
        nonlocal offset
        raw = array.tobytes()
        raw += b"\0" * (-len(raw) % 4)
        start = offset
        chunks.append(raw)
        offset += len(raw)
        return start

    for name, obj in objects.items():
        mesh = obj.data
        mesh.calc_loop_triangles()
        count = len(mesh.loop_triangles)
        tri = np.empty(count * 3, np.int32)
        mesh.loop_triangles.foreach_get("loops", tri)
        slot = np.empty(count, np.int32)
        mesh.loop_triangles.foreach_get("material_index", slot)
        nl = len(mesh.loops)
        lv = np.empty(nl, np.int32)
        mesh.loops.foreach_get("vertex_index", lv)
        co = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)[lv]
        normal = np.empty(nl * 3, np.float32)
        mesh.corner_normals.foreach_get("vector", normal)
        normal = normal.reshape(-1, 3)
        color = np.empty(nl * 4, np.float32)
        mesh.color_attributes["Renk"].data.foreach_get("color", color)
        uv0, uv1 = np.empty(nl * 2, np.float32), np.empty(nl * 2, np.float32)
        mesh.uv_layers["Doku"].data.foreach_get("uv", uv0)
        mesh.uv_layers["Isik"].data.foreach_get("uv", uv1)
        # Blender ekseninden sahne eksenine: (x, z, -y)
        axes = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1)
        co, normal = axes(co), axes(normal)
        low, high = co.min(0), co.max(0)
        span = np.maximum(high - low, 1e-5)
        uv0 = uv0.reshape(-1, 2)
        uv0 = uv0 - np.floor(uv0.min(0))
        reach = max(1.0, float(uv0.max()))
        packed = np.empty(nl, dtype=[("p", "<u2", 3), ("a", "<u2"), ("t", "<u2", 2), ("l", "<u2", 2), ("n", "i1", 3), ("b", "i1"), ("c", "u1", 4)])
        packed["p"] = np.round((co - low) / span * 65535)
        packed["a"] = packed["b"] = 0
        packed["t"] = np.round(uv0 / reach * 65535)
        packed["l"] = np.round(np.clip(uv1.reshape(-1, 2), 0, 1) * 65535)
        packed["n"] = np.round(normal * 127)
        packed["c"] = np.round(to_srgb(color.reshape(-1, 4)) * 255)
        used = tri.reshape(-1, 3)
        order = np.argsort(slot, kind="stable")
        used, slot = used[order], slot[order]
        unique, inverse = np.unique(packed[used.ravel()], return_inverse=True)
        index = inverse.reshape(-1).astype("<u2" if len(unique) < 65536 else "<u4")
        parts, start = [], 0
        for i, mat in enumerate(mesh.materials):
            amount = int((slot == i).sum()) * 3
            if amount:
                parts.append([mat.name, start, amount])
                start += amount
        models[name] = {
            "vertices": [push(unique), len(unique)], "indices": [push(index), len(index), index.dtype.itemsize],
            "low": [round(float(v), 5) for v in low], "span": [round(float(v), 5) for v in span], "tile": round(reach, 4), "parts": parts,
        }
    data = b"".join(chunks)
    (steps.OUT / "ofis.bin").write_bytes(data)
    names = list(objects)
    items = []
    for item, rect in zip(scene.items, tiles):
        items.append([names.index(item[0]), item[1], *[round(float(v), 4) for v in item[2:]], *[round(float(v), 6) for v in rect]])
    # Işık haritası yalnızca aynı çalıştırmanın yerleşimiyle eşleşir. İz, dosyaların birbirine ait olduğunu gösterir.
    layout = hashlib.sha256(data + json.dumps(items).encode()).hexdigest()[:16]
    manifest = {"layout": layout, "names": names, "models": list(models.values()), "items": items, "screens": scene.screens}
    (steps.OUT / "ofis.json").write_text(json.dumps(manifest, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
    return offset, layout


def run(scene, objects, mats, option, log):
    size = option("boyut", 2048)
    surfaces = {name: steps.Surface(obj, scene.models[name].hidden, scene.models[name].detail) for name, obj in objects.items()}
    log("ışık haritası yüzeyleri açıldı")
    placed, rects, corners, density = steps.layout_lightmap(scene, surfaces, size)
    log(f"ışık haritası yoğunluğu: metrede {density:.0f} piksel")
    total, layout = geometry(scene, objects, placed)
    log(f"ofis.bin {total / 1e6:.1f} MB")
    if "blend" in steps.ARGS:
        bpy.ops.wm.save_as_mainfile(filepath=option("blend", str(plan.ROOT / "artifacts/ofis.blend")))
    periods = [name for name in option("saat", "gunduz,aksam").split(",") if name in RANGE]
    if periods:
        room = steps.merged(scene, objects, placed, mats, {item[1] for item in scene.items} - FRONT)
        # Güney ve doğu duvarları bakış yönünde gizlidir. Işığı da kesmezler, açık maketteki gibi içerisi aydınlık kalır.
        front = steps.merged(scene, objects, placed, mats, FRONT)
        for flag in ("visible_diffuse", "visible_shadow", "visible_glossy", "visible_transmission"):
            setattr(front, flag, False)
        # Şablonlar başlangıç noktasında durur, ışığı kesmesin.
        for obj in objects.values():
            bpy.data.objects.remove(obj)
        for period in periods:
            light(scene, surfaces, rects, corners, room, front, size, mats, option, log, period, layout)
