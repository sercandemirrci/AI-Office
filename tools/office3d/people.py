"""20 rolün ve yedek karakterlerin modelleri. Kullanım ve seçenekler README.md içindedir."""
import math
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

import bpy
import numpy as np
from mathutils import Matrix, Vector

import body as b
import motion
from build_steps import ARGS, OUT, camera, cycles, lights, log, option
from kit import Model, rgb, rounded_rect, shade

DARK = "#23292c"


def mixed(a, c, t):
    pa, pc = ([int(v[i : i + 2], 16) for i in (1, 3, 5)] for v in (a, c))
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(pa, pc))


@lru_cache(maxsize=None)
def shape(key, target):
    """Uzaklık fonksiyonunu ağa çevirir ve sadeleştirir. Aynı parça karakterler arasında paylaşılır."""
    name, *args = key
    build = b.BUILDS.get(args[0]) if args and args[0] in b.BUILDS else None
    options = dict(args[-1]) if args and isinstance(args[-1], tuple) else {}
    wide = ((-0.58, -0.20, 0.72), (0.58, 0.22, 1.27), 0.008)
    head = ((-0.24, -0.24, 1.10), (0.24, 0.30, 1.74), 0.0065)
    table = {
        "bas": (b.head, (-0.20, -0.22, 1.13), (0.20, 0.20, 1.63), 0.0055),
        "el": (b.hand, (0.42, -0.10, 0.70), (0.66, 0.08, 0.92), 0.0042),
        "kol": (lambda p: b.both(b.arms(p, build, 0.46, (0.046, 0.039, 0.030)), 0.10 - (b.mirror(p) - b.SHOULDER) @ b.ARM_DIR), (-0.58, -0.12, 0.78), (0.58, 0.12, 1.16), 0.007),
        "gomlek": (lambda p: b.shirt(p, build, **options), *wide),
        "ceket": (lambda p: b.jacket(p, build, **options), wide[0], wide[1], 0.0065),
        "ic-gomlek": (lambda p: b.inner_shirt(p, build), *wide),
        "devrik-yaka": (lambda p: b.jacket(p, build, lapel="yaka"), (-0.14, -0.18, 0.92), (0.14, 0.08, 1.24), 0.0045),
        "kemer": (lambda p: b.band(p, build, **options), *wide),
        "pantolon": (lambda p: b.trousers(p, build, **options), (-0.26, -0.19, 0.06), (0.26, 0.20, 0.90), 0.008),
        "yaka": (lambda p: b.collar_ring(p, **options), (-0.13, -0.12, 1.10), (0.13, 0.15, 1.31), 0.0045),
        "gomlek-yakasi": (lambda p: b.shirt_collar(p, build), (-0.13, -0.16, 1.12), (0.13, 0.12, 1.28), 0.0042),
        "kapuson": (b.hood, (-0.16, -0.12, 1.02), (0.16, 0.20, 1.27), 0.006),
        "ayakkabi": (lambda p: b.shoe(p, *args[:2]), (0.0, -0.20, -0.03), (0.19, 0.12, 0.20), 0.0055),
        "sac": (lambda p: b.hair(args[0], p), *head),
        "basortusu": (b.headscarf, (-0.24, -0.24, 1.02), (0.24, 0.24, 1.68), 0.007),
        "bere": (b.beanie, *head),
        "bere-kivrim": (b.beanie_fold, *head),
        "sakal": (lambda p: b.beard(p, args[0]), (-0.18, -0.24, 1.16), (0.18, 0.06, 1.46), 0.005),
        "biyik": (b.moustache, (-0.07, -0.18, 1.32), (0.07, -0.10, 1.40), 0.003),
        "onluk": (lambda p: bib(p, build), *wide),
        "cep": (lambda p: pocket(p, build), *wide),
        "atki": (scarf, (-0.17, -0.18, 0.92), (0.17, 0.18, 1.30), 0.006),
    }
    points, faces = b.surface(*table[name])
    mesh = bpy.data.meshes.new("gecici")
    mesh.from_pydata(points.tolist(), [], faces)
    triangles = sum(len(f) - 2 for f in faces)
    obj = bpy.data.objects.new("gecici", mesh)
    bpy.context.scene.collection.objects.link(obj)
    if triangles > target:
        modifier = obj.modifiers.new("sade", "DECIMATE")
        modifier.ratio = target / triangles
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier="sade")
    verts = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", verts)
    result = verts.reshape(-1, 3), [tuple(p.vertices) for p in obj.data.polygons]
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)
    return result


def bib(p, build):
    """Tulumun göğüs parçası ve askıları."""
    q = b.mirror(p)
    z = p[..., 2]
    shell = b.torso(p, build) - 0.013
    front = b.both(shell, np.maximum(np.maximum(q[..., 0] - 0.082, z - 1.055), p[..., 1] + 0.01), 0.008)
    strap = b.both(shell, np.maximum(np.abs(q[..., 0] - 0.072) - 0.015, 1.03 - z), 0.004)
    rear = b.both(shell, np.maximum(np.abs(q[..., 0] - 0.03 - 0.25 * (z - 0.85)) - 0.015, -p[..., 1] + 0.02), 0.004)
    return b.both(b.union(b.union(front, strap, 0.004), rear, 0.004), 0.80 - z, 0.004)


def pocket(p, build):
    q = b.mirror(p)
    z = p[..., 2]
    region = np.maximum(q[..., 0] + 0.6 * (z - 0.90) - 0.072, np.maximum(np.maximum(z - 0.945, 0.835 - z), p[..., 1]))
    return b.both(b.torso(p, build) - 0.020, region, 0.010)


def scarf(p):
    q = p - b.V([0, 0.012, 1.190])
    level = q[..., 2] - q[..., 1] * 0.25
    ring = np.hypot(np.hypot(q[..., 0], q[..., 1]) - 0.082, level * 0.8) - 0.030
    end = b.rounded_box(p, (0.045, -0.118, 1.075), (0.030, 0.012, 0.095), 0.010)
    return b.union(ring, end, 0.02) + 0.002 * np.sin(np.arctan2(q[..., 1], q[..., 0]) * 22 + level * 60)


# Köşe ağırlıkları


def chain(t, stops, names):
    """Bir eksen boyunca kemikten kemiğe yumuşak geçiş. stops: (konum, yarı genişlik)."""
    result = {}
    left = np.ones(len(t))
    for (at, half), name in zip(stops, names):
        step = b.smooth(t, at - half, at + half)
        result[name] = left * (1 - step)
        left = left * step
    result[names[-1]] = left
    return result


def weights(kind, p):
    x, z = p[:, 0], p[:, 2]
    ones = np.ones(len(p))
    if kind == "el.sag":
        return {"el.sag": ones}
    if kind == "bas-sabit":
        return {"bas": ones}
    if kind == "goz":
        return {"goz": ones}
    if kind == "bas":
        return chain(z, [(1.195, 0.03), (1.285, 0.035)], ["gogus", "boyun", "bas"])
    if kind == "sac":
        return chain(z, [(1.18, 0.05), (1.30, 0.06)], ["gogus", "boyun", "bas"])
    if kind == "esarp":
        return chain(z, [(1.185, 0.035), (1.285, 0.045)], ["gogus", "boyun", "bas"])
    if kind == "yaka":
        k = 0.45 * b.smooth(z, 1.17, 1.24)
        return {"gogus": 1 - k, "boyun": k}
    left = b.smooth(x, -0.014, 0.014)
    q = b.mirror(p)
    if kind in ("ust", "kol", "el"):
        along = (q - b.SHOULDER) @ b.ARM_DIR
        away = np.linalg.norm(q - b.SHOULDER - np.maximum(along, 0)[:, None] * b.ARM_DIR, axis=1)
        arm = ones if kind != "ust" else b.smooth(along, -0.045, 0.060) * (1 - b.smooth(away, 0.074, 0.112))
        parts = chain(along, [(motion.BONES["onkol.sol"][1] - motion.BONES["kol.sol"][1]).length and (b.UPPER, 0.042), (b.UPPER + b.FORE, 0.016)], ["kol", "onkol", "el"])
        result = {}
        for name, w in parts.items():
            result[f"{name}.sol"], result[f"{name}.sag"] = w * arm * (x > 0), w * arm * (x <= 0)
        for name, w in chain(z, [(0.900, 0.055), (1.020, 0.055)], ["kalca", "bel", "gogus"]).items():
            result[name] = w * (1 - arm)
        return result
    if kind == "govde":
        return chain(z, [(0.900, 0.055), (1.020, 0.055)], ["kalca", "bel", "gogus"])
    if kind == "alt":
        leg = 1 - b.smooth(z, 0.705, 0.835)
        shin = 1 - b.smooth(z, 0.385, 0.475)
        result = {"kalca": 1 - leg}
        for tag, side in (("sol", left), ("sag", 1 - left)):
            result[f"uyluk.{tag}"], result[f"baldir.{tag}"] = leg * side * (1 - shin), leg * side * shin
        return result
    if kind == "ayak":
        return {"ayak.sol": (x > 0) * 1.0, "ayak.sag": (x <= 0) * 1.0}
    raise ValueError(kind)


class Person:
    def __init__(self, name, look):
        self.name, self.look = name, look
        self.points, self.faces, self.colors, self.weights = [], [], [], []
        self.count = 0

    def add(self, points, faces, colors, kind):
        points = np.asarray(points, float)
        self.points.append(points)
        self.faces += [tuple(i + self.count for i in f) for f in faces]
        self.colors += [colors] * len(faces) if isinstance(colors, tuple) else colors
        self.weights.append(weights(kind, points))
        self.count += len(points)

    def part(self, key, target, color, kind, both_sides=False):
        points, faces = shape(key, target)
        self.add(points, faces, (*rgb(color), 1.0), kind)
        if both_sides:
            self.add(points * [-1, 1, 1], [f[::-1] for f in faces], (*rgb(color), 1.0), kind)

    def model(self, model, kind):
        self.add([tuple(v) for v in model.verts], model.faces, list(model.colors), kind)

    def finish(self, rig, material):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(np.concatenate(self.points).tolist(), [], self.faces)
        mesh.materials.append(material)
        color = mesh.color_attributes.new("Renk", "FLOAT_COLOR", "CORNER")
        color.data.foreach_set("color", np.repeat(np.array(self.colors, np.float32), [len(f) for f in self.faces], axis=0).ravel())
        mesh.color_attributes.active_color = color
        mesh.polygons.foreach_set("use_smooth", [True] * len(self.faces))
        mesh.update()
        mesh.validate()
        mesh.set_sharp_from_angle(angle=math.radians(58))
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        names = list(motion.BONES)
        table = np.zeros((self.count, len(names)))
        start = 0
        for points, group in zip(self.points, self.weights):
            for bone, w in group.items():
                table[start : start + len(points), names.index(bone)] = w
            start += len(points)
        # Köşe başına en çok dört kemik.
        table[table < np.sort(table, axis=1)[:, -4][:, None]] = 0
        table[table < 0.01] = 0
        table /= table.sum(axis=1, keepdims=True)
        for i, bone in enumerate(names):
            group = obj.vertex_groups.new(name=bone)
            levels = np.round(table[:, i], 3)
            for value in np.unique(levels[levels > 0]):
                group.add(np.nonzero(levels == value)[0].tolist(), float(value), "REPLACE")
        obj.parent = rig
        obj.modifiers.new("iskelet", "ARMATURE").object = rig
        return obj


def on_face(x, z, lift=0.0):
    """Yüzeyin üzerinde, dışarı bakan yerleşim."""
    y = b.march(b.head, x, z)
    e = 0.004
    p = np.array([[x + e, y, z], [x - e, y, z], [x, y + e, z], [x, y - e, z], [x, y, z + e], [x, y, z - e]])
    d = b.head(p)
    n = Vector((d[0] - d[1], d[2] - d[3], d[4] - d[5])).normalized()
    # Yerel -y ekseni dışarıyı gösterir.
    y_axis = -n
    x_axis = y_axis.cross(Vector((0, 0, 1))).normalized()
    z_axis = x_axis.cross(y_axis)
    turn = Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()
    return Matrix.Translation(Vector((x, y, z)) + n * lift) @ turn


def face(person, look):
    skin, brow = look["skin"], look.get("brow", shade(look["hair_color"], -0.25))
    eyes, rest = Model("goz"), Model("yuz")
    for s in (-1, 1):
        eyes.stack.append(on_face(s * 0.0535, 1.424, -0.0015))
        eyes.ball((0.0148, 0.0062, 0.0205), (0, 0, 0), look.get("eyes", "#2a1c17"), seg=14)
        eyes.ball((0.0046, 0.0026, 0.0056), (0.0045, -0.0052, 0.0078), "#ffffff", seg=8)
        eyes.stack.pop()
        lift = look.get("brow_lift", 0.0)
        points = []
        for x, z in ((0.030, 1.4650 + lift * 0.4), (0.052, 1.4700 + lift), (0.076, 1.4590 + lift * 0.6)):
            points.append(tuple((on_face(s * x, z, 0.0018)).translation))
        rest.tube(points, look.get("brow_size", 0.0058), brow, seg=6, steps=3, taper=0.7)
        if look.get("blush", 0.22):
            rest.stack.append(on_face(s * 0.082, 1.374, -0.0022))
            rest.ball((0.019, 0.0040, 0.0125), (0, 0, 0), mixed(skin, "#e2604f", look.get("blush", 0.22)), seg=14)
            rest.stack.pop()
    smile = look.get("smile", 0.0075)
    points = [tuple(on_face(x, 1.342 + smile * ((x / 0.027) ** 2), 0.0006).translation) for x in (-0.027, -0.015, 0, 0.015, 0.027)]
    rest.tube(points, 0.0040, look.get("lips", mixed(skin, "#7a2f2a", 0.55)), seg=6, steps=2)
    person.model(eyes, "goz")
    person.model(rest, "bas-sabit")


def glasses(person, kind, color):
    m = Model("gozluk")
    y = b.march(b.head, 0.056, 1.42) - 0.020
    for s in (-1, 1):
        ring = []
        for i in range(21):
            a = math.tau * i / 20
            c, n = math.cos(a), math.sin(a)
            if kind == "kare":
                k = 4
                c, n = math.copysign(abs(c) ** (2 / k), c) * 1.05, math.copysign(abs(n) ** (2 / k), n) * 0.80
            ring.append((s * 0.057 + 0.036 * c, y + 0.018 * (abs(s * 0.057 + 0.036 * c) / 0.09) ** 2, 1.420 + 0.036 * n))
        m.tube(ring, 0.0036, color, seg=6, steps=1, closed=True)
        m.tube([(s * 0.092, y + 0.019, 1.428), (s * 0.148, -0.060, 1.430), (s * 0.158, 0.018, 1.428)], 0.0032, color, seg=6, steps=3)
    m.tube([(-0.021, y, 1.428), (0, y - 0.003, 1.433), (0.021, y, 1.428)], 0.0033, color, seg=6, steps=3)
    person.model(m, "bas-sabit")


def headset(person, color, pad="#23292c"):
    m = Model("kulaklik")
    m.tube([(0.172 * math.cos(math.radians(a)), 0.016, 1.440 + 0.192 * math.sin(math.radians(a))) for a in range(0, 181, 15)], 0.0105, color, seg=8, steps=2)
    for s in (-1, 1):
        m.cyl(0.046, 0.030, (s * 0.160 - (0.0 if s > 0 else 0.030), 0.010, 1.412), color, seg=22, bevel=0.010, rot=(0, 90, 0))
        m.cyl(0.040, 0.016, (s * 0.150 - (0.0 if s > 0 else 0.016), 0.010, 1.412), pad, seg=20, bevel=0.006, rot=(0, 90, 0))
    person.model(m, "bas-sabit")


def neck_headset(person, color):
    """Boyuna indirilmiş kulaklık."""
    m = Model("kulaklik")
    m.tube([(0.098 * math.cos(math.radians(a)), 0.030 + 0.092 * math.sin(math.radians(a)), 1.222) for a in range(-28, 209, 18)], 0.0095, color, seg=8, steps=2)
    for s in (-1, 1):
        m.cyl(0.038, 0.026, (s * 0.078 - 0.013, -0.052, 1.205), color, seg=20, bevel=0.008, rot=(18, 90, 0))
    person.model(m, "yaka")


def chest_point(build, x, z, lift):
    """Gömleğin ön yüzünde bir nokta."""
    y = b.march(lambda p: b.torso(p, build) - lift, x, z, -0.3)
    return (x, y, z)


def badge(person, build, tone, lift):
    """Departman renginde boyun askısı ve kimlik kartı."""
    m = Model("kimlik")
    for s in (-1, 1):
        path = [(s * 0.050, 0.075, 1.205), (s * 0.074, 0.020, 1.206), chest_point(build, s * 0.064, 1.172, lift), chest_point(build, s * 0.050, 1.10, lift), chest_point(build, s * 0.022, 1.02, lift), chest_point(build, 0.0, 0.975, lift)]
        m.tube(path, 0.0045, tone, seg=6, steps=4)
    x, y, z = chest_point(build, 0.0, 0.94, lift + 0.004)
    m.box((0.056, 0.006, 0.074), (0, y, z), "#fbfaf6", bevel=0.003)
    m.box((0.056, 0.0066, 0.018), (0, y - 0.0004, z + 0.026), tone, bevel=0.002, seg=1)
    m.box((0.022, 0.0066, 0.024), (-0.011, y - 0.0006, z - 0.004), mixed(person.look["skin"], "#7d9aa0", 0.3), bevel=0.001, seg=1)
    person.model(m, "govde")


def buttons(person, build, color, lift, heights, x=0.0):
    m = Model("dugme")
    for z in heights:
        px, py, pz = chest_point(build, x, z, lift)
        m.cyl(0.0062, 0.004, (px, py + 0.001, pz), color, seg=10, bevel=0.001, rot=(90, 0, 0))
    person.model(m, "govde")


def tie(person, build, color):
    m = Model("kravat")
    m.box((0.026, 0.018, 0.026), chest_point(build, 0, 1.166, 0.012), color, bevel=0.006, top=0.75, rot=(18, 0, 180))
    widths = [0.018, 0.024, 0.031, 0.036, 0.034]
    spots = [chest_point(build, 0, z, 0.0095) for z in (1.150, 1.095, 1.035, 0.975, 0.930)]
    for (x1, y1, z1), (x2, y2, z2), w in zip(spots, spots[1:], widths[1:]):
        length = math.hypot(y2 - y1, z2 - z1)
        m.box((w, 0.007, length + 0.008), (0, (y1 + y2) / 2, (z1 + z2) / 2), color, bevel=0.003, rot=(math.degrees(math.atan2(y2 - y1, z1 - z2)), 0, 0))
    person.model(m, "govde")


def make(name, look, rig, material):
    person = Person(name, look)
    build_name = look["build"]
    build = b.BUILDS[build_name]
    skin, top, under = look["skin"], look["top"], look.get("under", "#f7f4ec")
    kind = look["wear"]
    person.part(("bas",), 1500, skin, "bas")
    face(person, look)
    person.part(("el",), 380, skin, "el", True)

    lift = 0.006
    short = kind in ("tisort", "polo") or look.get("short")
    sleeve = 0.175 if short else 0.445
    if short:
        person.part(("kol", build_name), 700, skin, "kol")
    if kind == "tisort":
        person.part(("gomlek", build_name, (("sleeve", sleeve), ("puff", 0.004), ("cuff", 0.002))), 1500, top, "ust")
        person.part(("yaka", (("thick", 0.0085), ("r", 0.060))), 420, shade(top, -0.14), "yaka")
        lift = 0.012
    elif kind in ("gomlek", "polo"):
        person.part(("gomlek", build_name, (("sleeve", sleeve), ("cuff", 0.005))), 1500, top, "ust")
        person.part(("gomlek-yakasi", build_name), 620, shade(top, 0.12), "yaka")
        buttons(person, build, look.get("button", "#f7f4ec"), 0.006, (1.12, 1.06) if kind == "polo" else (1.12, 1.05, 0.98, 0.91, 0.84))
        lift = 0.008
    elif kind == "kazak":
        person.part(("gomlek", build_name, (("puff", 0.008), ("cuff", 0.007), ("hem", 0.775))), 1500, top, "ust")
        person.part(("yaka", (("thick", 0.0125), ("r", 0.062))), 460, shade(top, -0.12), "yaka")
        person.part(("kemer", build_name, (("low", 0.772), ("high", 0.802), ("thick", 0.017))), 420, shade(top, -0.12), "govde")
        lift = 0.018
    elif kind == "bogazli":
        person.part(("gomlek", build_name, (("puff", 0.003),)), 1500, top, "ust")
        person.part(("yaka", (("thick", 0.0105), ("r", 0.058), ("z", 1.218), ("height", 0.024), ("tilt", 0.12))), 520, shade(top, 0.07), "yaka")
        lift = 0.009
    elif kind == "kapusonlu":
        person.part(("gomlek", build_name, (("puff", 0.011), ("cuff", 0.008), ("hem", 0.765))), 1500, top, "ust")
        person.part(("kapuson",), 900, shade(top, -0.08), "yaka")
        person.part(("cep", build_name), 420, shade(top, -0.08), "govde")
        person.part(("kemer", build_name, (("low", 0.762), ("high", 0.794), ("thick", 0.021))), 420, shade(top, -0.14), "govde")
        cord = Model("bag")
        for s in (-1, 1):
            cord.tube([(s * 0.030, -0.074, 1.165), chest_point(build, s * 0.034, 1.11, 0.021), chest_point(build, s * 0.036, 1.055, 0.021)], 0.0038, "#f7f4ec", seg=6, steps=3)
        person.model(cord, "govde")
        lift = 0.024
    elif kind in ("ceket", "hirka", "yelek"):
        inner = look.get("inner", "gomlek")
        # Yelekte kollar bütünüyle görünür.
        person.part(("gomlek", build_name, (("hem", 0.80), ("cuff", 0.005))) if kind == "yelek" else ("ic-gomlek", build_name), 1100, under, "ust")
        if inner == "gomlek":
            person.part(("gomlek-yakasi", build_name), 620, shade(under, 0.2), "yaka")
        elif inner == "bogazli":
            person.part(("yaka", (("thick", 0.0105), ("r", 0.058), ("z", 1.218), ("height", 0.024), ("tilt", 0.12))), 520, shade(under, 0.05), "yaka")
        else:
            person.part(("yaka", (("thick", 0.0085), ("r", 0.060))), 420, shade(under, -0.10), "yaka")
        if "tie" in look:
            tie(person, build, look["tie"])
        options = {"ceket": (("lapel", True),), "hirka": (("lapel", False), ("opening", 0.050), ("hem", 0.735)), "yelek": (("lapel", False), ("sleeve", 0.012), ("opening", 0.056), ("hem", 0.80), ("button", 1.00))}[kind]
        person.part(("ceket", build_name, options), 1900, top, "ust")
        if kind == "ceket":
            person.part(("devrik-yaka", build_name), 760, shade(top, 0.10), "govde")
        spots = {"ceket": (0.905, 0.850), "hirka": (0.93, 0.87, 0.81), "yelek": (0.97, 0.91, 0.85)}[kind]
        buttons(person, build, shade(top, -0.4) if kind == "ceket" else "#d8b26a", 0.015, spots, 0.016)
        lift = 0.018
    if look.get("bib"):
        person.part(("onluk", build_name), 900, look["bottom"], "govde")
        buttons(person, build, "#d8b26a", 0.0155, (1.035,), 0.070)
        buttons(person, build, "#d8b26a", 0.0155, (1.035,), -0.070)
        lift = 0.018
    if look.get("scarf"):
        person.part(("atki",), 900, look["scarf"], "yaka")
    if look.get("badge"):
        badge(person, build, look["badge"], lift + 0.002)

    leg = look.get("cut", "duz")
    options = {"duz": (), "dar": (("width", 0.90),), "bol": (("width", 1.08), ("flare", 0.018)), "kivrik": (("hem", 0.135),)}[leg]
    person.part(("pantolon", build_name, options), 1050, look["bottom"], "alt")
    if leg == "kivrik":
        ankle = Model("bilek")
        for s in (-1, 1):
            ankle.cyl(0.034, 0.13, (s * 0.088, 0.010, 0.05), skin, seg=14)
            ankle.tube([(s * 0.088 + 0.051 * math.cos(math.tau * i / 18), 0.008 + 0.051 * math.sin(math.tau * i / 18), 0.150) for i in range(19)], 0.013, shade(look["bottom"], 0.22), seg=8, steps=1, closed=True)
        person.model(ankle, "alt")
    person.part(("ayakkabi", "ust", bool(look.get("boot"))), 420, look["shoes"], "ayak", True)
    person.part(("ayakkabi", "taban"), 170, look.get("sole", "#f4efe5"), "ayak", True)

    style = look["hair"]
    if style == "basortusu":
        person.part(("basortusu",), 2000, look["hair_color"], "esarp")
    elif style == "bere":
        person.part(("sac", "asker"), 700, look.get("brow", "#5a3b28"), "bas-sabit")
        person.part(("bere",), 1300, look["hair_color"], "bas-sabit")
        person.part(("bere-kivrim",), 900, shade(look["hair_color"], -0.12), "bas-sabit")
    elif style != "yok":
        person.part(("sac", style), 2000 if style in ("kivircik", "afro", "uzun", "dalgali", "daginik") else 1500, look["hair_color"], "sac" if style in ("uzun", "dalgali") else "bas-sabit")
    if "beard" in look:
        person.part(("sakal", look["beard"]), 900, look.get("beard_color", look["hair_color"]), "bas-sabit")
    if look.get("moustache"):
        person.part(("biyik",), 260, look.get("beard_color", look["hair_color"]), "bas-sabit")
    if "glasses" in look:
        glasses(person, *look["glasses"])
    if "headset" in look:
        headset(person, look["headset"])
    if "neckset" in look:
        neck_headset(person, look["neckset"])
    if "earring" in look:
        m = Model("kupe")
        for s in (-1, 1):
            m.ball(0.0075, (s * 0.152, 0.008, 1.366), look["earring"], seg=10)
        person.model(m, "bas-sabit")
    return person.finish(rig, material)


TONE = {"yazilim": "#2f7f91", "tasarim": "#cc6b4b", "pazarlama": "#dca23c", "yonetim": "#4f8062", "mudur": "#b8924c", "ortak": "#5f7f7c"}
SKIN = ["#f1c5a5", "#e6b48c", "#d9a076", "#c08457", "#99623d", "#6f452c"]
NAVY, GRAY, SAND, BLACK, DENIM, OLIVE = "#2b3a55", "#6f777b", "#c9b48f", "#2a2d31", "#4a6a8c", "#66704a"

LOOKS = {
    "genel-mudur": dict(build="genis", skin=SKIN[1], wear="ceket", top="#26384f", under="#f7f4ec", tie="#8e2f3a", bottom="#26384f", shoes="#4a2d1f", sole="#2a1a12", hair="yandan", hair_color="#9aa0a2", moustache=True, brow="#777c7f", glasses=("kare", "#2a2d31"), brow_lift=0.002),
    "proje-yoneticisi": dict(build="kadin", skin=SKIN[2], wear="kazak", top="#d99a2e", bottom=NAVY, cut="dar", shoes="#f4efe5", hair="kut", hair_color="#3b2418", badge=TONE["yonetim"], earring="#d8b26a", lips="#a63f3c"),
    "is-analisti": dict(build="kadin-dolgun", skin=SKIN[1], wear="hirka", top="#e6d9c0", under="#3f6f63", inner="sade", bottom="#4b4f52", cut="bol", shoes="#3f6f63", hair="basortusu", hair_color="#3f8577", brow="#4a3123", badge=TONE["yonetim"], lips="#b4524c"),
    "maliyet-analisti": dict(build="dolgun", skin=SKIN[2], wear="yelek", top="#4f5f6b", under="#e8eef2", tie="#4f8062", bottom="#3a3f44", shoes="#2d2a28", sole="#1c1a19", hair="yok", hair_color="#4a3a30", moustache=True, brow="#4a3a30", glasses=("yuvarlak", "#b8924c")),
    "yazilim-mimari": dict(build="orta", skin=SKIN[1], wear="hirka", top="#5c6b4b", under="#efe9dc", inner="sade", bottom=BLACK, shoes="#8a5a3a", boot=True, hair="topuz", hair_color="#5b3a24", badge=TONE["yazilim"]),
    "frontend-developer": dict(build="kadin", skin=SKIN[0], wear="kapusonlu", top="#e2745a", bottom=DENIM, cut="kivrik", shoes="#f4efe5", hair="kivircik", hair_color="#a4502c", brow="#8a4526", badge=TONE["yazilim"], blush=0.34),
    "backend-developer": dict(build="orta", skin=SKIN[3], wear="kapusonlu", top="#38434d", bottom="#7b7468", shoes="#d9573f", hair="kisa", hair_color="#1f1a19", neckset="#e9e2d2", badge=TONE["yazilim"]),
    "database-engineer": dict(build="kadin", skin=SKIN[1], wear="bogazli", top="#2f6f7f", bottom="#d7cdb9", cut="bol", shoes="#2a2d31", hair="uzun", hair_color="#221c1d", badge=TONE["yazilim"], lips="#b04a46"),
    "qa-engineer": dict(build="ince", skin=SKIN[5], wear="polo", top="#58a07a", bottom=NAVY, shoes="#f4efe5", hair="asker", hair_color="#1a1514", badge=TONE["yazilim"], glasses=("yuvarlak", "#1f2224")),
    "security-engineer": dict(build="genis", skin=SKIN[3], wear="ceket", top="#3b3f45", under="#22262a", inner="bogazli", bottom="#2a2d31", shoes="#1f2022", sole="#1f2022", hair="asker", hair_color="#231a16", badge=TONE["yazilim"], brow_size=0.0072, smile=0.004),
    "devops-engineer": dict(build="dolgun", skin=SKIN[0], wear="gomlek", top="#b5553d", bottom=DENIM, cut="kivrik", shoes="#7a5536", boot=True, hair="bere", hair_color="#3f5f6b", brow="#a55c2c", button="#3a2a20"),
    "code-reviewer": dict(build="kadin-dolgun", skin=SKIN[1], wear="hirka", top="#7b5a8f", under="#f3e6e0", inner="sade", bottom="#474a55", shoes="#7b5a8f", hair="ense-topuzu", hair_color="#c3c0ba", brow="#8f8a84", glasses=("yuvarlak", "#8a3f3a"), badge=TONE["yazilim"], earring="#f7f4ec"),
    "ui-ux-designer": dict(build="kadin", skin=SKIN[0], wear="bogazli", top="#2a2b2f", bottom="#c9715a", cut="bol", shoes="#f4efe5", hair="kut", hair_color="#d9748f", brow="#8a4a56", earring="#e9b23f", badge=TONE["tasarim"], blush=0.30),
    "grafik-tasarimci": dict(build="ince", skin=SKIN[2], wear="tisort", top="#f1ead9", bottom="#3f6486", bib=True, cut="kivrik", shoes="#dca23c", hair="daginik", hair_color="#4a2f20", glasses=("kare", "#cc6b4b")),
    "marka-yoneticisi": dict(build="kadin", skin=SKIN[5], wear="ceket", top="#c65f43", under="#f7efe2", inner="sade", bottom="#c65f43", cut="bol", shoes="#f4efe5", hair="afro", hair_color="#2a1b17", earring="#e2b04a", lips="#a8323a", badge=TONE["tasarim"]),
    "rakip-analisti": dict(build="orta", skin=SKIN[0], wear="yelek", top="#b98a3c", under="#dfe8ee", bottom="#59616a", shoes="#6b4630", hair="yandan", hair_color="#d8b26e", brow="#b08a4c", glasses=("kare", "#59616a"), badge=TONE["pazarlama"]),
    "seo-uzmani": dict(build="kadin", skin=SKIN[3], wear="gomlek", top="#6fa3c7", bottom="#f0e8d8", cut="dar", shoes="#c65f43", hair="at-kuyrugu", hair_color="#3a211a", badge=TONE["pazarlama"], lips="#a8423e"),
    "sosyal-medya-uzmani": dict(build="ince", skin=SKIN[4], wear="kapusonlu", top="#f0bb3f", bottom="#33475c", cut="kivrik", shoes="#e2745a", hair="kivircik", hair_color="#241815", headset="#e9e2d2", badge="#2f7f91"),
    "satis-uzmani": dict(build="orta", skin=SKIN[2], wear="ceket", top="#3f6fa3", under="#f7f4ec", bottom="#d2c4a6", shoes="#7a4a2c", sole="#3a241a", hair="geri", hair_color="#2b1f1a", smile=0.010, badge=TONE["pazarlama"]),
    "icerik-ureticisi": dict(build="kadin-dolgun", skin=SKIN[1], wear="kazak", top="#4f9088", bottom="#6b4a3a", shoes="#e9dcc2", boot=True, hair="dalgali", hair_color="#8a5230", scarf="#e8c9a0", lips="#b8504a"),
    # Sonradan eklenen ajanlar için yedekler
    "yedek-1": dict(build="orta", skin=SKIN[4], wear="gomlek", top="#8fae7a", bottom=NAVY, shoes="#f4efe5", hair="kisa", hair_color="#1f1816", badge=TONE["ortak"]),
    "yedek-2": dict(build="kadin", skin=SKIN[2], wear="hirka", top="#d98a8a", under="#fbf6ec", inner="sade", bottom=DENIM, cut="dar", shoes="#f4efe5", hair="dalgali", hair_color="#2d1d18", badge=TONE["ortak"], glasses=("yuvarlak", "#b8924c")),
    "yedek-3": dict(build="ince", skin=SKIN[0], wear="kazak", top="#7a8fb5", bottom="#5a5148", shoes="#d9573f", hair="daginik", hair_color="#c98f4e", brow="#9a6a38", badge=TONE["ortak"]),
    "yedek-4": dict(build="kadin-dolgun", skin=SKIN[4], wear="gomlek", top="#e9c46a", bottom="#3f5f6b", cut="bol", shoes="#2a2d31", hair="topuz", hair_color="#1f1614", earring="#d8b26a", badge=TONE["ortak"]),
}


def cup(rig, material):
    """Kahve molasında sağ elde görünen kupa. Yalnızca el kemiğine bağlıdır."""
    toward, palm = Vector(b.ARM_DIR), Vector(b.PALM)
    toward.x, palm.x = -toward.x, -palm.x
    up = -palm.cross(toward).normalized()
    side = up.cross(toward).normalized()
    center = motion.side_point(b.WRIST, -1) + toward * 0.082 + palm * 0.043 - up * 0.045
    mug = Model("kupa")
    mug.lathe([(0, 0), (0.030, 0), (0.035, 0.006), (0.037, 0.082), (0.0355, 0.085), (0.032, 0.082), (0.031, 0.069), (0, 0.068)], color="#f4efe5", seg=20)
    mug.cyl(0.0305, 0.002, (0, 0, 0.0685), "#4b2e1e", seg=18, bevel=0.0005)
    place = Matrix.Translation(center) @ Matrix((side, toward, up)).transposed().to_4x4()
    mug.verts = [tuple(place @ Vector(v)) for v in mug.verts]
    obj = Person("kupa", {})
    obj.model(mug, "el.sag")
    return obj.finish(rig, material)


def portraits(rig, objects, folder):
    """Panelde kullanılan küçük portreler. Karakter ofisteki hâliyle, saydam zeminde çizilir."""
    moved = motion.portrait(0).matrices()
    rest = {bone.name: bone.matrix_local.copy() for bone in rig.data.bones}
    for bone in rig.pose.bones:
        bone.matrix = moved[bone.name] @ rest[bone.name]
        bpy.context.view_layer.update()
    lights(False)
    cycles(option("ornek", 48), option("cekirdek", 10))
    scene = bpy.context.scene
    scene.render.film_transparent = True
    scene.view_settings.exposure = 0.55
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode, scene.render.image_settings.quality = "WEBP", "RGBA", 88
    side = option("kenar", 144)
    camera((0.012, 0, 1.375), 0.60, 24, 6, (side, side))
    Path(folder).mkdir(parents=True, exist_ok=True)
    for obj in objects:
        obj.hide_render = True
    for obj in objects:
        obj.hide_render = False
        scene.render.filepath = str(Path(folder) / f"{obj.name}.webp")
        bpy.ops.render.render(write_still=True)
        obj.hide_render = True
    log(f"{len(objects)} portre")


def preview(rig, objects, folder):
    """Karakterleri yan yana dizer. poz=klip:zaman"""
    clip, moment = option("poz", "ayakta:0").split(":")
    function = motion.CLIPS[clip][0]
    moved = function(float(moment)).matrices()
    rest = {bone.name: bone.matrix_local.copy() for bone in rig.data.bones}
    for bone in rig.pose.bones:
        bone.matrix = moved[bone.name] @ rest[bone.name]
        bpy.context.view_layer.update()
    columns, gap = option("sutun", 6), option("aralik", 0.95)
    graph = bpy.context.evaluated_depsgraph_get()
    for i, obj in enumerate(objects):
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
        copy = bpy.data.objects.new(f"{obj.name}.poz", mesh)
        copy.location = ((i % columns) * gap, (i // columns) * 1.5, 0)
        copy.rotation_euler = (0, 0, math.radians(option("yon", 20)))
        bpy.context.scene.collection.objects.link(copy)
        obj.hide_render = True
    rows = (len(objects) - 1) // columns + 1
    floor = Model("zemin")
    floor.box((30, 30, 0.02), (3, 0, -0.012), "#e6e0d4", bevel=0)
    material = bpy.data.materials["kisi"]
    floor.finish({"mat": material})
    lights(False)
    cycles(option("ornek", 24), option("cekirdek", 10))
    width = min(columns, len(objects)) * gap + 0.4
    height = option("yukseklik", 0.85)
    camera(((min(columns, len(objects)) - 1) * gap / 2, -(rows - 1) * 0.75, height), max(width, rows * 1.5 + 0.6) if not option("yakin", 0.0) else option("yakin", 0.0), option("aci", 0), option("egim", 14), (option("en", 1500), option("boy", 1000)))
    bpy.context.scene.render.filepath = str(Path(folder) / f"kisiler-{option('ad', clip)}.png")
    bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    from build_steps import material as new_material

    material = new_material("kisi", rough=0.7)
    rig = motion.build_armature()
    wanted = [n for n in option("kim", "").split(",") if n] or list(LOOKS)
    objects = []
    for name in wanted:
        objects.append(make(name, LOOKS[name], rig, material))
    log(f"{len(objects)} karakter, {sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects):,} üçgen")
    if "portre" in ARGS:
        portraits(rig, objects, option("klasor", str(OUT.parent.parent / "portre")))
        return
    if "kupa" in ARGS or "onizleme" not in ARGS:
        objects.append(cup(rig, material))
    if "onizleme" in ARGS:
        preview(rig, objects, option("klasor", str(OUT)))
        return
    for name, (function, seconds, loop) in motion.CLIPS.items():
        motion.write_clip(rig, name, function, seconds, loop)
    log("animasyonlar yazıldı")
    bpy.context.scene.render.fps = motion.FPS
    material.use_nodes = False
    target = Path(option("cikti", str(OUT / "kisiler.glb")))
    bpy.ops.export_scene.gltf(
        filepath=str(target), export_format="GLB", export_animation_mode="ACTIONS", export_force_sampling=False, export_optimize_animation_size=True,
        export_texcoords=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_skins=True, export_def_bones=False, export_yup=True, export_apply=False,
    )
    log(f"{target.name} {target.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
