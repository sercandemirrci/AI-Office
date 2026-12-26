"""AI Office çevresini üretir. Blender +z yukarı, panel +y yukarı."""
import math
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import build_steps as steps
from build_steps import OUT, log, option
from export import bake, pixels_of, save_webp, to_srgb
from kit import Model, rgb, rounded_rect, shade

ROAD = 14.11
SIDE = 64
METAL, WOOD, STONE = "#384753", "#925e41", "#e3dbcb"
LAMPS = []


def box(m, center, size, color, mat="mat", bevel=0, rot=(0, 0, 0)):
    m.box(size, center, color, mat, bevel=bevel, seg=1, rot=rot)


def panel(m, points, color, mat="mat"):
    # İki yüzü görünen yapraklar, camlar ve kaplamalar.
    if mat not in m.slots:
        m.slots.append(mat)
    start = len(m.verts)
    m.verts.extend(m.stack[-1] @ Vector(p) for p in points)
    m.faces.append(list(range(start, start + len(points))))
    m.colors.append((*rgb(color), 1))
    m.mats.append(m.slots.index(mat))
    m.uvs.append([(0, 0)] * len(points))


def tree(m, x, y, height, slim=False):
    # Dalların uçlarında farklı açılara bakan ince yaprak kümeleri.
    rng = m.random
    with m.at(x, y, 0, rz=rng.uniform(0, 360), scale=height):
        m.tube([(0, 0, 0), (0.01, 0, 0.23), (-0.016, 0.01, 0.43), (0, 0, 0.78)],
               0.033, "#664f3d", seg=6, steps=1, taper=0.23)
        tones = rng.choice([["#315a39", "#608a39", "#84a645", "#a4ba59"],
                            ["#1d553c", "#30724b", "#559944", "#89af56"],
                            ["#265a47", "#4a7b50", "#719d53", "#94b95c"]])
        for i in range(10):
            angle = i * 2.4
            r = (0.09 if slim else 0.215) * (1 - (i / 10) ** 2)
            dx, dy = r * math.cos(angle), r * math.sin(angle)
            top = 0.44 + i * 0.048
            m.tube([(0, 0, top - 0.22), (dx * 0.74, dy * 0.74, top - 0.11), (dx, dy, top)],
                   0.013, "#775c40", seg=4, steps=1, taper=0.35)
            for j in range(26):
                angle += 2.399
                a, b = math.cos(angle), math.sin(angle)
                span = rng.uniform(0, 0.07 if slim else 0.115)
                px = dx + a * span
                py = dy + b * span
                pz = top + rng.uniform(-0.095, 0.065)
                w = rng.uniform(0.025, 0.061)
                length = 0.064 if slim else 0.107
                lift = rng.uniform(-0.11, 0.065)
                tone = tones[min(3, int(1.1 * j % 2 + (pz - top + 0.095) * 10))]
                panel(m, [(px - a * length, py - b * length, pz),
                          (px - b * w, py + a * w, pz + w * 0.65),
                          (px + a * length, py + b * length, pz + lift),
                          (px + b * w, py - a * w, pz - w * 0.4)], tone, "yaprak")


def lamp(m, x, y, direction):
    with m.at(x, y, 0, rz=0 if direction > 0 else 180):
        m.lathe([(0.13, 0), (0.13, 0.11), (0.09, 0.17), (0.08, 0.42), (0.051, 0.47), (0.034, 2.94)], color=METAL, seg=8)
        m.tube([(0, 0, 2.88), (0, -0.07, 3.05), (0, -0.38, 3.14), (0, -0.8, 3.14)], 0.038, METAL, steps=2, seg=6)
        box(m, (0, -0.8, 3.11), (0.33, 0.69, 0.105), METAL, bevel=0.047)
        box(m, (0, -0.8, 3.045), (0.31, 0.64, 0.065), "#fff3d8", "ampul")
    LAMPS.append((x, y - 0.8 * direction, 2.94, 340))


def facade(m, w, stories, kind):
    # Yerel -y dışarı bakar. Ahşap dikmeler, çerçeve, perde, denizlik ve saçak.
    for floor in range(stories):
        for j in [-1, 0, 1]:
            door = not j and not floor
            x = w * j * 0.31
            width = 1.27 if door else w * 0.22
            bottom = 0.15 if door else 0.68 + floor * 2.23
            height = 1.84 if door else 1.3
            mid = bottom + height / 2
            lit = not door and m.random.random() < 0.47
            frame = WOOD if kind == 2 else METAL
            with m.at(x, 0, mid):
                box(m, (0, -0.037, 0), (width + 0.13, 0.11, height + 0.13), frame)
                box(m, (0, -0.097, 0), (width, 0.022, height), "#88a9b6", "pencere" if lit else "cam")
                for sign in [-1, 1]:
                    if lit:
                        box(m, (sign * width * 0.4, -0.115, 0), (width * 0.16, 0.02, height), "#d3bd9a", "perde")
                box(m, (0, -0.13, 0), (0.055, 0.07, height + 0.05), frame)
                box(m, (0, -0.13, 0.27 * height), (width, 0.065, 0.045), frame)
                box(m, (0, -0.13, -height / 2 - 0.055), (width + 0.23, 0.29, 0.09), STONE)
                if door:
                    box(m, (0, -0.41, height / 2 + 0.12), (width + 0.58, 0.89, 0.1), frame, bevel=0.022)
                    box(m, (0, -0.37, height / 2 + 0.05), (0.72, 0.1, 0.032), "#fff2d6", "ampul")
                    box(m, (0.12, -0.19, -0.07), (0.032, 0.06, 0.48), STONE)
                    # Ahşap altlık, basamak ve kapı yanındaki pirinç tabela.
                    box(m, (0, -0.47, height / 2 + 0.064), (width + 0.42, 0.72, 0.014), WOOD)
                    box(m, (0, -0.44, -mid + 0.068), (width + 0.46, 0.39, 0.11), STONE)
                    box(m, (width / 2 + 0.21, -0.022, 0.07), (0.18, 0.042, 0.25), "#bd9264")
                    LAMPS.append((*tuple(m.stack[-1] @ Vector((0, -0.48, 0.88))), 72))
                elif kind == 1 and floor:
                    box(m, (0, -0.34, -0.76), (width + 0.4, 0.8, 0.11), STONE)
                    for f in range(8):
                        box(m, ((f / 7 - 0.5) * (width + 0.33), -0.71, -0.41), (0.033, 0.033, 0.68), METAL)
                    box(m, (0, -0.71, -0.06), (width + 0.42, 0.05, 0.055), METAL)


def building(m, x, y, w, d, kind):
    wall = ["#dcd3bd", "#bcbab6", "#dfb996"][kind]
    stories = 1 if kind == 2 else 2
    h = 2.23 * stories + 0.15
    with m.at(x, y, 0):
        box(m, (0, 0, 0.065), (w + 0.88, d + 0.88, 0.14), "#b8afa0", bevel=0.046)
        box(m, (0, 0, h / 2), (w, d, h), wall, bevel=0.042)
        box(m, (0, 0, 0.24), (w + 0.04, d + 0.04, 0.23), "#8b8580")
        for angle, span, depth in [(0, w, d), (90, d, w), (180, w, d), (270, d, w)]:
            with m.at(rz=angle), m.at(y=-depth / 2):
                facade(m, span, stories, kind)
                box(m, (span / 2 - 0.17, -0.07, h / 2), (0.08, 0.09, h), "#716c67")
        if kind == 2:
            peak, half = h + 1.31, d / 2 + 0.32
            for sign in [-1, 1]:
                a = sign * (w / 2 + 0.026)
                panel(m, [(a, -d / 2, h), (a, d / 2, h), (a, 0, peak)], wall)
                # Kiremit sıraları gölge çizgisi oluşturacak şekilde üst üste biner.
                for j in range(14):
                    t = (j + 0.5) / 14
                    box(m, (0, sign * half * t, peak - t * 1.25),
                        (w + 0.67, math.hypot(half, 1.25) / 14 + 0.045, 0.067),
                        shade("#ad5b40", m.random.uniform(-0.09, 0.04)), rot=(-sign * (math.degrees(math.atan2(1.25, half)) - 6), 0, 0))
                box(m, (0, sign * half, h), (w + 0.68, 0.12, 0.135), METAL)
            box(m, (0, 0, peak + 0.035), (w + 0.71, 0.18, 0.14), "#984c32", bevel=0.048)
            box(m, (-1.45, 0.97, h + 0.71), (0.57, 0.47, 1.44), "#975f48")
            box(m, (-1.45, 0.97, h + 1.47), (0.68, 0.6, 0.092), METAL)
        else:
            box(m, (0, 0, h), (w + 0.28, d + 0.28, 0.15), STONE)
            box(m, (0, 0, h + 0.09), (w - 0.11, d - 0.11, 0.06), "#707c80")
            for s in [-1, 1]:
                box(m, (0, s * d / 2, h + 0.15), (w + 0.17, 0.16, 0.23), STONE)
                box(m, (s * w / 2, 0, h + 0.15), (0.16, d, 0.23), STONE)
            for j in range(3):
                with m.at(w * 0.23, j * 1.24 - 1.24, h + 0.28, rx=9):
                    box(m, (0, 0, 0), (2.1, 1.16, 0.085), "#344e62")
                    for k in range(5):
                        box(m, (k * 0.51 - 1.02, 0, 0.048), (0.02, 1.16, 0.018), "#94a2a7")
            for i in [-1, 1]:
                box(m, (-1.7, i * 0.65, h + 0.32), (0.94, 1.1, 0.43), "#c0bcb4", bevel=0.04)
                m.lathe([(0.37, 0), (0.37, 0.03)], (-1.7, i * 0.65, h + 0.54), METAL, seg=14)
                for k in range(6):
                    box(m, (-1.7, i * 0.65 + k * 0.1 - 0.25, h + 0.575), (0.59, 0.026, 0.015), "#919c9f")


def district():
    m = Model("Çevre")
    for s in [-1, 1]:
        for x in [-21, -12, -4, 4, 12, 21]:
            lamp(m, x, s * (ROAD + 2.45), s)
        for i, y in enumerate([-9, -5.8, -2.6, 3.4, 7, 9.3]):
            tree(m, s * 15.47, y, 1.66 + (i % 3) * 0.15, i % 3 == 2)
        for i, x in enumerate([-14, -9, -4, 2, 7, 12, 15]):
            tree(m, x, s * (ROAD + 4.36 + i % 2), 2.4 + (i % 3) * 0.55)
        for i in range(-3, 4):
            tree(m, s * 19.16, i * 3.35 + 0.5, 2.65 + (i % 2) * 0.4, i % 2 == 0)
        building(m, s * 23.76, s * 5.4, 6.1, 7.4, 2)
        building(m, s * 26.34, -s * 5, 6.7, 8, 1)
        building(m, -7 * s, -s * (ROAD + 9.4), 8.7, 6.4, 0)
        building(m, 5 * s, -s * (ROAD + 8.6), 8, 5.6, 2)
        building(m, 18 * s, -s * (ROAD + 10), 7, 7, 1)
        building(m, -20 * s, -s * (ROAD + 11), 7, 8, 0)
        for y in [-7.6, -2.7, 2.7, 7.6]:
            # Ofis girişinin iki yanına alçak bahçe aydınlatması.
            x = s * 16.45
            m.lathe([(0.105, 0), (0.082, 0.57)], (x, y, 0), METAL, seg=8)
            m.lathe([(0.08, 0.57), (0.08, 0.74)], (x, y, 0), "#ffe8be", "ampul", seg=8)
            LAMPS.append((x, y, 0.81, 29))
    return m


def paving(n):
    # Tek zeminin fiziksel ölçülerinde çim, asfalt, taş ve yol boyası.
    rng = np.random.default_rng(86)
    axis = (np.arange(n, dtype=np.float32) + 0.5) * SIDE / n - SIDE / 2
    x, y = np.meshgrid(abs(axis), abs(axis))
    noise = rng.standard_normal(x.shape, dtype=np.float32)
    grass = 1 + 0.135 * noise + 0.055 * np.sin(x * 2.5) * np.cos(y * 3.4)
    value = grass[..., None] * np.float32(rgb("#80a25b"))
    road = abs(y - ROAD)
    walk = ((x < 14.26) & (y < 10.36)) | (road < 2.95) | ((abs(x - 17.46) < 0.73) & (y < ROAD)) | ((x < 17.46) & (y < 1.09))
    joints = ((x % 0.58 < 0.028) | (y % 0.58 < 0.028))
    stone = 1 + noise * 0.04 - 0.22 * joints + 0.044 * np.sin(np.floor(x / 0.58) * 79 + np.floor(y / 0.58) * 114)
    value[walk] = stone[walk, None] * np.float32(rgb("#c5bdab"))
    value[road < 2.06] = rgb("#d2cbbb")
    paved = road < 1.98
    grit = 1 + noise * 0.086 - 0.3 * (road > 1.82) - 0.065 * np.cos(road * 5)
    value[paved] = grit[paved, None] * np.float32(rgb("#62676b"))
    stripes = ((x + 0.67) % 3 < 1.34) & (road < 0.052) & (abs(x - 18) > 1)
    stripes |= (abs(x - 17.46) < 0.74) & (road < 1.68) & ((road + 0.122) % 0.49 < 0.24)
    stripes |= abs(road - 1.79) < 0.041
    value[stripes] = (1 + noise[stripes, None] * 0.082) * np.float32(rgb("#ded9c4"))
    return value


def ground(n):
    # Gerçek ağaçların ve binaların gölgeleri zemine işlenir. Ofisin hacmi de ışığı keser.
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.45))
    bpy.context.object.dimensions = (24, 16.2, 2.9)
    bpy.ops.mesh.primitive_plane_add(size=SIDE)
    plane = bpy.context.object
    plane.data.uv_layers.active.name = "Isik"
    plane.data.materials.append(bpy.data.materials.new("zemin"))
    plane.active_material.use_nodes = True
    base = paving(n)
    image = bpy.data.images.new("aydınlık", n, n, float_buffer=True)
    steps.cycles(option("ornek", 16), option("cekirdek", 8))
    scene = bpy.context.scene
    scene.cycles.sample_clamp_indirect = 1.7
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    steps.lights(False)
    for obj in scene.objects:
        if obj.type == "LIGHT" and obj.data.type == "SUN":
            obj.rotation_euler = Vector((0.62, -0.39, -0.68)).to_track_quat("-Z", "Y").to_euler()
    for period in ("aksam", "gunduz"):
        evening = period == "aksam"
        for obj in scene.objects:
            if obj.type == "LIGHT":
                obj.hide_render = evening if obj.data.type == "SUN" else not evening
        if evening:
            for x, y, z, watts in LAMPS:
                bulb = bpy.data.lights.new("Çevre", "POINT")
                bulb.energy, bulb.shadow_soft_size = watts * 0.83, 0.19
                bulb.color = (1, 0.62, 0.30)
                obj = bpy.data.objects.new("Çevre", bulb)
                obj.location = (x, y, z)
                scene.collection.objects.link(obj)
        sky = scene.world.node_tree.nodes["Background"].inputs
        sky["Color"].default_value = (0.14, 0.25, 0.49, 1) if evening else (0.8, 0.88, 1, 1)
        sky["Strength"].default_value = 0.38 if evening else 0.64
        log(period + " ışığı hesaplanıyor")
        bake(plane, image, 2)
        # Doğrudan ışık keskin, gökyüzü ve yansıma yumuşak kalsın.
        data = pixels_of(image)[:, :, :3].copy()
        # Tekil parlak örneklerin renkli noktalar bırakmasını önle.
        if evening:
            average = (np.roll(data, 1, 0) + np.roll(data, -1, 0) + np.roll(data, 1, 1) + np.roll(data, -1, 1)) / 4
            data = np.minimum(data, 1.5 * average + 0.07)
        for _ in range(7 if evening else 1):
            data = (4 * data + np.roll(data, 1, 0) + np.roll(data, -1, 0) + np.roll(data, 1, 1) + np.roll(data, -1, 1)) / 8
        lit = base * (data + [0.014, 0.021, 0.035]) * (1.27 if evening else 0.97)
        save_webp(to_srgb(lit / (1 + lit * 0.35)), OUT / f"cevre-{period}.webp", 84)
        log(f"{period} zemin kaydedildi")


def automobile():
    m = Model("Otomobil")
    body = "#e6ebed"
    glass = "#344a59"
    # Alttan üste değişen genişlikler, tampon, omuz çizgisi ve tavan.
    rings = []
    for x, length, width, z, radius in [(0, 3.78, 1.6, 0.21, 0.24), (0, 3.92, 1.66, 0.39, 0.22),
                                         (0, 3.86, 1.68, 0.64, 0.25), (-0.12, 3.51, 1.6, 0.86, 0.27),
                                         (-0.28, 2.73, 1.57, 0.89, 0.18), (-0.4, 1.75, 1.3, 1.36, 0.21),
                                         (-0.41, 1.55, 1.23, 1.43, 0.22)]:
        rings.append([(x + a, b, z) for a, b in rounded_rect(length, width, radius, 4)])
    for i, (low, high) in enumerate(zip(rings, rings[1:])):
        for j in range(len(low)):
            color = METAL if i == 0 else (glass if i == 4 else body)
            panel(m, [low[j-1], low[j], high[j], high[j-1]], color, "cam" if i == 4 else "mat")
    panel(m, rings[-1], body)
    for s in [-1, 1]:
        # Ön ve arka camın gövdeye birleştiği dikmeler, kapı çizgisi ve krom çıta.
        for top, foot in [(0.28, 0.925), (-1.08, -1.5)]:
            m.tube([(foot, 0.772*s, 0.884), (top, 0.617*s, 1.36)],
                   0.043, body, seg=5, steps=1)
        box(m, (-0.28, 0.787*s, 0.877), (2.39, 0.025, 0.026), "#929fa7")
        box(m, (-0.36, 0.835*s, 0.52), (0.017, 0.017, 0.48), METAL)
        box(m, (0, 0.822*s, 0.34), (1.68, 0.032, 0.058), METAL)
        box(m, (1.937, s*0.54, 0.44), (0.021, 0.31, 0.041), METAL)
        box(m, (-0.36, 0.72 * s, 1.12), (0.095, 0.05, 0.51), "#233039", rot=(16 * s, 0, 0))
        box(m, (-0.84, 0.81 * s, 0.77), (0.18, 0.047, 0.038), METAL)
        box(m, (0.03, 0.81 * s, 0.77), (0.18, 0.047, 0.038), METAL)
        box(m, (0.67, 0.855 * s, 0.97), (0.13, 0.235, 0.11), body, bevel=0.05)
        box(m, (1.908, 0.51 * s, 0.619), (0.051, 0.35, 0.108), "#fffbe9", "far", bevel=0.025)
        box(m, (-1.922, 0.48 * s, 0.667), (0.063, 0.44, 0.137), "#b62124", "stop", bevel=0.03)
        box(m, (1.959 * s, 0, 0.477), (0.032, 0.39, 0.102), "#dbdbd6")
        for x in [-1.18, 1.21]:
            with m.at(x, s * 0.769, 0.319, rx=-s * 90):
                m.lathe([(0.29, -0.12), (0.319, -0.085), (0.319, 0.062), (0.278, 0.09)],
                        color="#20232a", seg=16)
                m.lathe([(0.205, 0.09), (0.205, 0.105), (0.175, 0.11)], color="#929ba2", seg=12)
                m.lathe([(0.152, 0.11), (0.152, 0.114)], color=METAL, seg=12)
                for i in range(3):
                    box(m, (0, 0, 0.115), (0.32, 0.045, 0.015), "#a7b2b7", rot=(0, 0, 60*i))
    box(m, (1.945, 0, 0.569), (0.043, 0.57, 0.095), METAL)
    box(m, (-0.41, 0, 1.432), (0.87, 0.96, 0.018), "#263a44", "cam")
    return m


def exposure(obj, pos, normal):
    # Çatı kenarı, pencere ve balkonların sabit gölgelerini köşelere işle.
    tree = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())
    sun = Vector((-0.62, 0.39, 0.68)).normalized()
    rays = [Vector(v).normalized() for v in [(1, 1, 0.52), (-1, 1, 0.52), (-1, -1, 0.52), (1, -1, 0.52)]]
    direct = np.ones((len(pos), 1), np.float32)
    ambient = np.ones_like(direct)
    for i, (p, n) in enumerate(zip(pos, normal)):
        axis = Vector(n)
        origin = Vector(p) + axis * 0.008
        if axis.dot(sun) > 0 and tree.ray_cast(origin, sun, 8)[0] is not None:
            direct[i] = 0.14
        for ray in rays:
            if axis.dot(ray) >= 0 and tree.ray_cast(origin, ray, 0.62)[0] is not None:
                ambient[i] -= 0.14
    return direct, ambient


def colors(pos, normal, base, material, direct, ambient, evening, car):
    # Sabit ışık, gök yansıması, zemin yakınında temas gölgesi ve lamba düşümü.
    up = np.clip(normal[:, 2:3], 0, 1)
    occlusion = 0.55 + 0.45 * np.clip(pos[:, 2:3] / 0.63, 0, 1)
    if evening:
        lighting = np.array([0.08, 0.141, 0.255]) * (0.76 + 0.5 * up)
        if car:
            lighting += [0.22, 0.164, 0.096]
        else:
            for x, y, z, power in LAMPS:
                diff = [x, y, z] - pos
                dist = np.sum(diff ** 2, axis=1, keepdims=True)
                angle = (diff * normal).sum(axis=1, keepdims=True) / np.sqrt(dist + 0.02)
                lighting += np.maximum(angle, 0) * power / (52 * (dist + 0.22)) * [1, 0.64, 0.32]
    else:
        sun = np.maximum(0, normal @ [-0.62, 0.39, 0.68])[:, None]
        lighting = (0.53 + 0.22 * up) * [0.84, 0.92, 1] + sun * direct * [0.73, 0.66, 0.52]
    value = lighting * base * occlusion * ambient
    leaves = material == "yaprak"
    # Aynı tacın iç yaprakları gölgede, uçları daha aydınlıktır.
    value[leaves] += base[leaves] * (0.068 if evening else 0.235) * (0.55 + up[leaves])
    windows = (material == "cam") | (material == "pencere")
    grad = (pos[:, 2:3] - 0.12) % 2.23 / 2.23
    if car:
        grad = np.clip((pos[:, 2:3] - 0.89) / 0.47, 0, 1)
    reflection = np.array([0.024, 0.071, 0.147] if evening else [0.1, 0.235, 0.32])
    value[windows] = (0.24 + grad[windows] * 1.36) * reflection
    if evening:
        warm = material == "pencere"
        value[warm] = (0.33 + grad[warm]) * [1.35, 0.76, 0.31]
        value[material == "perde"] = (0.23, 0.115, 0.057)
        value[material == "ampul"] = (1, 0.78, 0.44)
    value[material == "far"] = (1, 1, 0.97)
    value[material == "stop"] = (1 if evening else 0.56, 0.022, 0.01)
    return (to_srgb(value) * 255 + 0.5).astype(np.uint8)


def pack(obj, car=False):
    # Her kayıt 3 konum (mm) ve iki sRGB üçlüsü. İki temada geometri aynıdır.
    mesh = obj.data
    mesh.calc_loop_triangles()
    loops = np.array([t.loops[:] for t in mesh.loop_triangles], dtype=np.int32).ravel()
    ids = np.array([item.vertex_index for item in mesh.loops])
    pos = np.array([v.co[:] for v in mesh.vertices])[ids]
    normal = np.array([v.vector[:] for v in mesh.corner_normals])
    base = np.array([d.color[:3] for d in mesh.color_attributes["Renk"].data])
    material = np.repeat([mesh.materials[f.material_index].name.split(".")[0] for f in mesh.polygons],
                         [len(f.vertices) for f in mesh.polygons])
    xyz = np.rint(pos[:, [0, 2, 1]] * [1000, 1000, -1000]).astype("<i2")
    direct, ambient = exposure(obj, pos, normal)
    day, night = [colors(pos, normal, base, material, direct, ambient, dark, car) for dark in (False, True)]
    vertices = np.hstack((np.ascontiguousarray(xyz).view(np.uint8), day, night))
    unique, indices = np.unique(vertices, axis=0, return_inverse=True)
    return struct.pack("<II", len(unique), len(loops)) + unique.tobytes() + indices.ravel()[loops].astype("<u4").tobytes()


def make(model):
    mats = {key: steps.material(key) for key in model.slots}
    obj = model.finish(mats)
    log(f"{obj.name}, {sum(len(p.vertices)-2 for p in obj.data.polygons)} üçgen")
    return obj


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    block = make(district())
    if "model" not in steps.ARGS:
        ground(option("boyut", 2048))
    if "zemin" not in steps.ARGS:
        data = pack(block) + pack(make(automobile()), True)
        (OUT / "cevre.bin").write_bytes(zlib.compress(data, 9))
