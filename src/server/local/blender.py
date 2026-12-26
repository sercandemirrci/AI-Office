# AI Office'in sabit Blender betiği. Modelin yazdığı kodu çalıştırmaz, yalnızca doğrulanmış sahne tarifini okur.
# Kullanım: blender --background --factory-startup --python blender.py -- <klasör>
import json
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

folder = sys.argv[sys.argv.index("--") + 1]
with open(os.path.join(folder, "sahne.json"), encoding="utf-8") as source:
    spec = json.load(source)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
collection = scene.collection


def linear(code):
    values = [int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values] + [1.0]


def make_material(item):
    material = bpy.data.materials.new(item["name"])
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    color = linear(item["color"])
    shader.inputs["Base Color"].default_value = color
    shader.inputs["Metallic"].default_value = item["metallic"]
    shader.inputs["Roughness"].default_value = item["roughness"]
    shader.inputs["Transmission Weight"].default_value = item["glass"]
    if item["emission"] > 0:
        shader.inputs["Emission Color"].default_value = color
        shader.inputs["Emission Strength"].default_value = item["emission"]
    material.diffuse_color = color
    return material


materials = {item["name"]: make_material(item) for item in spec["materials"]}
default_material = make_material({"name": "varsayilan", "color": "#c9ccd1", "metallic": 0, "roughness": 0.55, "glass": 0, "emission": 0})


def curve_object(name, points, closed, bevel=0.0, extrude=0.0, flat=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D" if flat else "3D"
    curve.resolution_u = 8
    curve.bevel_resolution = 4
    curve.bevel_depth = bevel
    curve.extrude = extrude
    curve.use_fill_caps = not flat
    if flat:
        curve.fill_mode = "BOTH"
    spline = curve.splines.new("POLY" if flat else "BEZIER")
    if flat:
        spline.points.add(len(points) - 1)
        for target, point in zip(spline.points, points):
            target.co = (point[0], point[1], 0, 1)
    else:
        spline.bezier_points.add(len(points) - 1)
        for target, point in zip(spline.bezier_points, points):
            target.co = point
            target.handle_left_type = target.handle_right_type = "AUTO"
    spline.use_cyclic_u = closed
    return bpy.data.objects.new(name, curve)


def base_object(item):
    kind, name = item["type"], item["name"]
    size = item["size"]
    if kind == "text":
        curve = bpy.data.curves.new(name, "FONT")
        curve.body = item["text"]
        curve.size = item["height"]
        curve.extrude = item["depth"] / 2
        curve.align_x = curve.align_y = "CENTER"
        curve.bevel_depth = item["bevel"]
        return bpy.data.objects.new(name, curve)
    if kind == "tube":
        return curve_object(name, item["points"], item["closed"], bevel=item["thickness"])
    if kind == "extrude":
        return curve_object(name, item["points"], True, extrude=item["height"] / 2, flat=True)
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    if kind == "box":
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
    elif kind == "plane":
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5, matrix=Matrix.Diagonal((size[0], size[1], 1, 1)))
    elif kind == "sphere":
        bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=item["radius"], matrix=Matrix.Diagonal((*item["scale"], 1)))
    elif kind in ("cylinder", "cone"):
        top = item["radius"] if kind == "cylinder" else item["radius_top"]
        bmesh.ops.create_cone(bm, cap_ends=True, segments=item["sides"], radius1=item["radius"], radius2=top, depth=item["height"])
    elif kind == "torus":
        rows, columns = 48, 16
        rings = []
        for i in range(rows):
            a = 2 * math.pi * i / rows
            ring = []
            for j in range(columns):
                b = 2 * math.pi * j / columns
                r = item["radius"] + item["thickness"] * math.cos(b)
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), item["thickness"] * math.sin(b))))
            rings.append(ring)
        for i in range(rows):
            for j in range(columns):
                n, m = (i + 1) % rows, (j + 1) % columns
                bm.faces.new((rings[i][j], rings[n][j], rings[n][m], rings[i][m]))
    elif kind == "lathe":
        verts = [bm.verts.new((r, 0, z)) for r, z in item["points"]]
        edges = [bm.edges.new(pair) for pair in zip(verts, verts[1:])]
        bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=2 * math.pi, steps=48, use_merge=True)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return bpy.data.objects.new(name, mesh)


objects, hidden, copies = {}, set(), []
for item in spec["objects"]:
    hidden.update(item["cut"])
for item in spec["objects"]:
    ob = base_object(item)
    collection.objects.link(ob)
    ob.location = item["location"]
    ob.rotation_euler = Euler([math.radians(v) for v in item["rotation"]])
    objects[item["name"]] = ob
bpy.context.view_layer.update()


def to_mesh(ob):
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(ob.evaluated_get(graph), depsgraph=graph)
    fresh = bpy.data.objects.new(ob.name, mesh)
    fresh.matrix_world = ob.matrix_world.copy()
    name = ob.name
    bpy.data.objects.remove(ob)
    fresh.name = name
    collection.objects.link(fresh)
    return fresh


# Eğri ve metin ağa çevrilir, ardından kesme ve pah kalıcı olarak uygulanır.
for item in spec["objects"]:
    if objects[item["name"]].type != "MESH":
        objects[item["name"]] = to_mesh(objects[item["name"]])
bpy.context.view_layer.update()
for item in spec["objects"]:
    ob = objects[item["name"]]
    for name in item["cut"]:
        cutter = ob.modifiers.new(name, "BOOLEAN")
        cutter.operation, cutter.solver, cutter.object = "DIFFERENCE", "EXACT", objects[name]
    if item["bevel"] > 0 and item["type"] != "text":
        bevel = ob.modifiers.new("pah", "BEVEL")
        bevel.width, bevel.segments, bevel.limit_method, bevel.angle_limit = item["bevel"], 3, "ANGLE", math.radians(40)
    if ob.modifiers:
        objects[item["name"]] = to_mesh(ob)
        bpy.context.view_layer.update()

for item in spec["objects"]:
    ob = objects[item["name"]]
    if item["name"] in hidden:
        continue
    ob.data.materials.clear()
    ob.data.materials.append(materials.get(item["material"], default_material))
    round_shape = item["type"] in ("sphere", "cylinder", "cone", "torus", "lathe", "tube")
    if item["smooth"] if item["smooth"] is not None else (round_shape and item["sides"] > 12) or item["bevel"] > 0:
        ob.data.shade_smooth()
        ob.data.set_sharp_from_angle(angle=math.radians(40))
    repeat, around = item["repeat"], item["around"]
    places = []
    for i in range(around["count"] if around else 1):
        center = Matrix.Translation((*around["center"], 0)) if around else Matrix()
        turn = center @ Matrix.Rotation(math.radians(around["angle"]) * i / around["count"], 4, "Z") @ center.inverted() if around else Matrix()
        for j in range(repeat["count"] if repeat else 1):
            places.append(turn @ Matrix.Translation(Vector(repeat["offset"]) * j if repeat else Vector()) @ ob.matrix_world)
    ob.matrix_world = places[0]
    copies.append(ob)
    for place in places[1:]:
        twin = bpy.data.objects.new(ob.name, ob.data)
        twin.matrix_world = place
        collection.objects.link(twin)
        copies.append(twin)
for name in hidden:
    bpy.data.objects.remove(objects[name])
bpy.context.view_layer.update()

corners = [ob.matrix_world @ Vector(corner) for ob in copies for corner in ob.bound_box]
low = Vector([min(c[i] for c in corners) for i in range(3)])
high = Vector([max(c[i] for c in corners) for i in range(3)])
middle, reach = (low + high) / 2, max((high - low).length / 2, 0.01)
triangles = sum(sum(len(face.vertices) - 2 for face in ob.data.polygons) for ob in copies)

# Model dosyası yalnızca nesneleri içerir. Zemin, ışık ve kamera ona girmez.
for ob in copies:
    ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(folder, "model.glb"), export_format="GLB", use_selection=True, export_apply=True)

if spec["ground"]:
    mesh = bpy.data.meshes.new("zemin")
    edge = reach * 60
    mesh.from_pydata([(-edge, -edge, 0), (edge, -edge, 0), (edge, edge, 0), (-edge, edge, 0)], [], [(0, 1, 2, 3)])
    floor = bpy.data.objects.new("zemin", mesh)
    floor.location = (middle.x, middle.y, low.z - reach * 0.0005)
    mesh.materials.append(make_material({"name": "zemin", "color": spec["ground"], "metallic": 0, "roughness": 0.8, "glass": 0, "emission": 0}))
    collection.objects.link(floor)

moods = {
    # Işıklar: yön, güç çarpanı, boyut, renk. Ardından ortam gücü.
    "studio": ([((-1.4, -1.4, 1.9), 115, 1.0, "#fff4e6"), ((1.9, -1.0, 0.9), 18, 2.4, "#e6f0ff"), ((0.5, 1.9, 1.7), 60, 1.0, "#ffffff")], 0.4),
    "day": ([], 1.0),
    "evening": ([((-1.8, -1.2, 1.1), 55, 1.4, "#ffb47a"), ((1.6, 1.4, 1.6), 30, 2.0, "#7fa6ff")], 0.25),
}
lights, ambient = moods[spec["lighting"]]


def aim(ob, target):
    ob.rotation_euler = (target - ob.location).to_track_quat("-Z", "Y").to_euler()


for index, (direction, power, size, color) in enumerate(lights):
    lamp = bpy.data.lights.new(f"isik-{index + 1}", "AREA")
    lamp.energy, lamp.size, lamp.color = power * reach * reach, size * reach, linear(color)[:3]
    ob = bpy.data.objects.new(lamp.name, lamp)
    ob.location = middle + Vector(direction) * reach * 1.6
    aim(ob, middle)
    collection.objects.link(ob)
if spec["lighting"] == "day":
    lamp = bpy.data.lights.new("gunes", "SUN")
    lamp.energy, lamp.angle, lamp.color = 3.6, math.radians(3), linear("#fff1dc")[:3]
    ob = bpy.data.objects.new("gunes", lamp)
    ob.rotation_euler = Euler((math.radians(48), math.radians(8), math.radians(-38)))
    collection.objects.link(ob)

world = bpy.data.worlds.new("ortam")
world.use_nodes = True
background = world.node_tree.nodes["Background"]
background.inputs["Color"].default_value = linear(spec["background"])
background.inputs["Strength"].default_value = ambient
scene.world = world

data = bpy.data.cameras.new("kamera")
data.lens = spec["camera"]["lens"]
camera = bpy.data.objects.new("kamera", data)
scene.render.resolution_x, scene.render.resolution_y = spec["width"], spec["height"]
target = Vector(spec["camera"]["target"]) if spec["camera"]["target"] else middle
if spec["camera"]["location"]:
    camera.location = spec["camera"]["location"]
else:
    # Bütün köşeler, kenarlarda pay kalacak en yakın mesafeden kadraja girer.
    direction = Vector((0.95, -1.35, 0.8)).normalized()
    turn = (-direction).to_track_quat("-Z", "Y").to_matrix().inverted()
    wide = math.tan(data.angle / 2) * 0.82
    ratio = spec["width"] / spec["height"]
    across, up = (wide, wide / ratio) if ratio >= 1 else (wide * ratio, wide)
    distance = reach * 0.5
    for corner in corners:
        local = turn @ (corner - target)
        distance = max(distance, abs(local.x) / across + local.z, abs(local.y) / up + local.z)
    camera.location = target + direction * distance
if (target - camera.location).length < 1e-4:
    camera.location.y -= reach * 3
aim(camera, target)
data.clip_start, data.clip_end = reach / 1000, reach * 500
collection.objects.link(camera)
scene.camera = camera

final = spec["quality"] == "final"
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 160 if final else 40
scene.cycles.time_limit = 70 if final else 25
scene.cycles.use_denoising = True
scene.render.threads_mode = "FIXED"
scene.render.threads = max(1, (os.cpu_count() or 4) - 2)
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.compression = 60
scene.render.filepath = os.path.join(folder, "goruntu.png")

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, "sahne.blend"), compress=False)
started = time.time()
bpy.ops.render.render(write_still=True)
with open(os.path.join(folder, "sonuc.json"), "w", encoding="utf-8") as output:
    json.dump({
        "objects": len(copies), "triangles": triangles, "materials": len({ob.data.materials[0].name for ob in copies}),
        "size": [round(v, 4) for v in high - low], "low": [round(v, 4) for v in low], "high": [round(v, 4) for v in high],
        "seconds": round(time.time() - started, 1), "version": bpy.app.version_string,
    }, output)
