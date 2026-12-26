"""İskelet ve ortak animasyon seti. Pozlar ters kinematikle kurulur, bütün karakterler aynı klipleri paylaşır."""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

from body import ANKLE, ARM_DIR, ELBOW, HIP, KNEE, PALM, SHOULDER, WRIST

FPS = 30
TAU = math.tau
Z = Vector((0, 0, 1))


def side_point(p, sign):
    return Vector((p[0] * sign, p[1], p[2]))


BONES = {
    "kalca": (None, Vector((0, 0.004, 0.800)), Vector((0, 0.004, 0.900))),
    "bel": ("kalca", Vector((0, 0.006, 0.900)), Vector((0, 0.008, 1.020))),
    "gogus": ("bel", Vector((0, 0.008, 1.020)), Vector((0, 0.018, 1.190))),
    "boyun": ("gogus", Vector((0, 0.018, 1.190)), Vector((0, 0.018, 1.280))),
    "bas": ("boyun", Vector((0, 0.018, 1.280)), Vector((0, 0.018, 1.600))),
    "goz": ("bas", Vector((0, -0.120, 1.424)), Vector((0, -0.120, 1.474))),
}
for tag, s in (("sol", 1), ("sag", -1)):
    tip = WRIST + ARM_DIR * 0.11
    BONES[f"kol.{tag}"] = ("gogus", side_point(SHOULDER, s), side_point(ELBOW, s))
    BONES[f"onkol.{tag}"] = (f"kol.{tag}", side_point(ELBOW, s), side_point(WRIST, s))
    BONES[f"el.{tag}"] = (f"onkol.{tag}", side_point(WRIST, s), side_point(tip, s))
    BONES[f"uyluk.{tag}"] = ("kalca", side_point(HIP, s), side_point(KNEE, s))
    BONES[f"baldir.{tag}"] = (f"uyluk.{tag}", side_point(KNEE, s), side_point(ANKLE, s))
    BONES[f"ayak.{tag}"] = (f"baldir.{tag}", side_point(ANKLE, s), Vector((ANKLE[0] * s, ANKLE[1] - 0.12, 0.03)))


def build_armature():
    data = bpy.data.armatures.new("iskelet")
    rig = bpy.data.objects.new("iskelet", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, head, tail) in BONES.items():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def frame(direction, pole):
    """Yön ve diz/dirsek tarafından oluşan dik eksen takımı."""
    d = Vector(direction).normalized()
    n = Vector(pole).cross(d)
    n = n.normalized() if n.length > 1e-6 else d.orthogonal().normalized()
    return Matrix((d, n, d.cross(n))).transposed()


def turn(rx=0, ry=0, rz=0):
    return Matrix.Rotation(math.radians(rz), 3, "Z") @ Matrix.Rotation(math.radians(ry), 3, "Y") @ Matrix.Rotation(math.radians(rx), 3, "X")


class Pose:
    """Kemiklerin sahnedeki dönüşünü ve yerini toplar."""

    def __init__(self):
        self.rotation, self.place, self.scale = {}, {}, {}

    def follow(self, bone, parent, extra=None):
        base = self.rotation[parent]
        self.rotation[bone] = base @ extra if extra else base.copy()
        self.place[bone] = self.place[parent] + base @ (BONES[bone][1] - BONES[parent][1])

    def body(self, hips, lean=0, bend=0, chest=0, twist=0, tilt=0, head=(0, 0, 0), hip_turn=(0, 0, 0), blink=1.0):
        """Eğilme açıları öne doğru artıdır."""
        self.place["kalca"] = Vector(hips)
        self.rotation["kalca"] = turn(lean + hip_turn[0], hip_turn[1], hip_turn[2])
        self.follow("bel", "kalca", turn(bend, tilt * 0.5, twist * 0.4))
        self.follow("gogus", "bel", turn(chest, tilt * 0.5, twist * 0.6))
        self.follow("boyun", "gogus", turn(head[0] * 0.35, head[1] * 0.35, head[2] * 0.35))
        self.follow("bas", "boyun", turn(head[0] * 0.65, head[1] * 0.65, head[2] * 0.65))
        self.follow("goz", "bas")
        self.scale["goz"] = blink

    def limb(self, names, target, pole, rest_pole):
        """İki kemikli uzvu hedefe ulaştırır."""
        upper, lower, end = names
        parent = BONES[upper][0]
        start = self.place[parent] + self.rotation[parent] @ (BONES[upper][1] - BONES[parent][1])
        a, b = (BONES[lower][1] - BONES[upper][1]).length, (BONES[end][1] - BONES[lower][1]).length
        target = Vector(target)
        line = target - start
        reach = min(line.length, (a + b) * 0.998)
        d = line.normalized()
        target = start + d * reach
        x = (a * a - b * b + reach * reach) / (2 * reach)
        h = math.sqrt(max(a * a - x * x, 1e-8))
        side = Vector(pole) - d * Vector(pole).dot(d)
        side = side.normalized() if side.length > 1e-6 else d.orthogonal().normalized()
        joint = start + d * x + side * h
        rest_a, rest_b = BONES[lower][1] - BONES[upper][1], BONES[end][1] - BONES[lower][1]
        self.place[upper], self.place[lower], self.place[end] = start, joint, target
        self.rotation[upper] = frame(joint - start, side) @ frame(rest_a, rest_pole).transposed()
        self.rotation[lower] = frame(target - joint, side) @ frame(rest_b, rest_pole).transposed()

    def arm(self, tag, wrist, pole=None, point=None, palm=None):
        s = 1 if tag == "sol" else -1
        names = (f"kol.{tag}", f"onkol.{tag}", f"el.{tag}")
        self.limb(names, wrist, pole or (0.55 * s, 0.6, -0.6), (0, 1, 0))
        rest = frame(side_point(ARM_DIR, s), side_point(PALM, s))
        if point:
            self.rotation[f"el.{tag}"] = frame(point, palm or (0, 0, -1)) @ rest.transposed()
        else:
            self.rotation[f"el.{tag}"] = self.rotation[f"onkol.{tag}"].copy()

    def leg(self, tag, ankle, pole=None, pitch=0, yaw=0):
        s = 1 if tag == "sol" else -1
        self.limb((f"uyluk.{tag}", f"baldir.{tag}", f"ayak.{tag}"), ankle, pole or (0.10 * s, -1, 0.1), (0, -1, 0))
        self.rotation[f"ayak.{tag}"] = turn(pitch, 0, yaw * s)

    def matrices(self):
        result = {}
        for name, (_, head, _) in BONES.items():
            moved = Matrix.Translation(self.place[name]) @ self.rotation[name].to_4x4()
            if name in self.scale:
                moved = moved @ Matrix.Diagonal((1, 1, self.scale[name], 1))
            result[name] = moved @ Matrix.Translation(-head)
        return result


def wave(t, speed=1, phase=0.0):
    return math.sin(TAU * (t * speed + phase))


def ease(t, low, high):
    x = min(1, max(0, (t - low) / (high - low)))
    return x * x * (3 - 2 * x)


def pulse(t, start, end, soft=0.06):
    """start ile end arasında 1, kenarlarda yumuşak geçiş."""
    return ease(t, start, start + soft) * (1 - ease(t, end - soft, end))


def blink(t, *moments):
    return min([1.0] + [0.08 + 0.92 * min(1, abs(t - m) / 0.014) for m in moments])


SEAT = (0, 0.045, 0.595)


def seated_legs(p, tap=0.0, spread=0.0, forward=0.0):
    for tag, s in (("sol", 1), ("sag", -1)):
        lift = tap if tag == "sag" else 0
        p.leg(tag, (s * (0.105 + spread), -0.265 - forward, 0.080 + lift * 0.012), (0.14 * s, -1, 0.5), pitch=-lift * 14, yaw=8)


def sit_idle(t):
    p = Pose()
    look = 16 * wave(t, 1, 0.05) * (0.6 + 0.4 * wave(t, 2))
    breath = wave(t, 2)
    p.body(SEAT, lean=-4, bend=3 + 0.7 * breath, chest=2 - 0.7 * breath, twist=look * 0.18, head=(3 + 2 * wave(t, 2, 0.3), 2 * wave(t, 1, 0.2), look), blink=blink(t, 0.18, 0.55, 0.58, 0.88))
    seated_legs(p)
    for tag, s in (("sol", 1), ("sag", -1)):
        p.arm(tag, (s * 0.120, -0.135, 0.668 + 0.002 * breath), (0.8 * s, 0.7, -0.2), (-0.30 * s, -0.92, -0.22), (0, 0.15, -1))
    return p


def typing(t):
    p = Pose()
    mouse = pulse(t, 0.60, 0.84, 0.05)
    scan = 5 * wave(t, 2, 0.1)
    p.body((0, 0.000, 0.595), lean=5, bend=4 + 0.6 * wave(t, 2), chest=4, twist=-4 * mouse, head=(-4 + 2 * wave(t, 1), 1.5 * wave(t, 1, 0.4), scan - 5 * mouse), blink=blink(t, 0.30, 0.72))
    seated_legs(p, forward=0.03)
    for tag, s, phase in (("sol", 1, 0.0), ("sag", -1, 0.37)):
        tap = max(0, wave(t, 14, phase)) * 0.013 * (0.55 + 0.45 * wave(t, 3, phase))
        drift = 0.018 * wave(t, 3, phase * 2)
        x, y, z = s * 0.092 + drift, -0.415 + 0.008 * wave(t, 5, phase), 0.803 + tap
        if tag == "sag" and mouse > 0:
            stroke = 0.016 * wave(t, 6)
            x += (-0.250 + stroke - x) * mouse
            y += (-0.420 + 0.012 * wave(t, 5) - y) * mouse
            z += (0.806 - z) * mouse + 0.020 * mouse * (1 - mouse) * 4
        p.arm(tag, (x, y, z), (0.75 * s, 0.35, -0.75), (-0.14 * s, -0.97, -0.16 - tap * 6), (0, 0.10, -1))
    return p


def waiting(t):
    """Arkasına yaslanır, bir eli çenesinde düşünür ve ayağıyla tempo tutar."""
    p = Pose()
    look = 20 * wave(t, 1, 0.1)
    p.body((0, 0.060, 0.595), lean=-9, bend=6, chest=6 + 0.8 * wave(t, 2), twist=5, tilt=-2, head=(6 + 3 * wave(t, 1, 0.3), -7, look * 0.55 + 4), blink=blink(t, 0.22, 0.60, 0.63))
    seated_legs(p, tap=max(0, wave(t, 8)), spread=0.015)
    head = p.place["bas"] + p.rotation["bas"] @ Vector((-0.045, -0.128, -0.022))
    p.arm("sag", head + Vector((-0.012, -0.012, -0.095)), (-0.55, -0.25, -1), (0.22, 0.18, 0.95), (0.15, 0.95, 0.1))
    p.arm("sol", (-0.075, -0.150, 0.812), (0.9, 0.1, -0.7), (-0.93, -0.12, 0.05), (0.0, 0.95, -0.2))
    return p


def raised_hand(t):
    """Seni çağırır: elini kaldırıp hafifçe sallar."""
    p = Pose()
    sway = wave(t, 3)
    p.body(SEAT, lean=-2, bend=2, chest=0, twist=6, tilt=5, head=(-9, 4, 8 * wave(t, 1)), blink=blink(t, 0.25, 0.7))
    seated_legs(p)
    p.arm("sag", (-0.215 - 0.020 * sway, -0.055, 1.335), (-1, 0.1, -0.3), (-0.10 - 0.22 * sway, -0.05, 1), (0, -1, 0))
    p.arm("sol", (0.120, -0.135, 0.668), (0.8, 0.7, -0.2), (-0.30, -0.92, -0.22), (0, 0.15, -1))
    return p


def reviewing(t):
    """Masadaki belgeyi inceler: sağ eliyle satırları izler, arada başını kaldırır."""
    p = Pose()
    up = pulse(t, 0.66, 0.86, 0.06)
    line = (t * 4) % 1
    p.body((0, 0.005, 0.595), lean=8, bend=9, chest=7, twist=3 * wave(t, 1), head=(16 - 24 * up, 0, 7 * wave(t, 2) + 14 * up), blink=blink(t, 0.16, 0.44, 0.70))
    seated_legs(p, forward=0.02)
    p.arm("sag", (-0.060 - 0.11 * (line if line < 0.85 else (1 - line) / 0.15 * 0.85) + 0.02, -0.425 + 0.035 * wave(t, 1), 0.812 + 0.03 * up), (-0.8, 0.3, -0.6), (0.25, -0.92, -0.28), (0.1, 0.2, -1))
    p.arm("sol", (0.165, -0.385, 0.800), (0.9, 0.3, -0.5), (-0.62, -0.78, -0.05), (0, 0.05, -1))
    return p


def standing(t):
    p = Pose()
    shift = wave(t, 1)
    p.body((0.012 * shift, 0.004, 0.792), lean=0, bend=1 + 0.5 * wave(t, 2), chest=1, tilt=-1.5 * shift, head=(2, 0, 14 * wave(t, 1, 0.2)), hip_turn=(0, 1.2 * shift, 0), blink=blink(t, 0.3, 0.75))
    for tag, s in (("sol", 1), ("sag", -1)):
        p.leg(tag, (s * 0.092, 0.012, 0.078), yaw=9)
        p.arm(tag, (s * 0.208, -0.035 + 0.004 * shift, 0.752), (0.12 * s, 1, 0), (0.02 * s, -0.22, -1), (-s, 0.1, 0))
    return p


def portrait(_):
    """Portre için hafifçe yana dönük, rahat duruş"""
    p = standing(0.06)
    p.body((0, 0.004, 0.792), bend=1, chest=1, twist=-4, head=(1, 0, 10), blink=1)
    for tag, s in (("sol", 1), ("sag", -1)):
        p.arm(tag, (s * 0.208, -0.035, 0.752), (0.12 * s, 1, 0), (0.02 * s, -0.22, -1), (-s, 0.1, 0))
    return p


WALK_SECONDS, WALK_SPEED = 0.96, 1.42


def walking(t):
    p = Pose()
    stride = WALK_SPEED * WALK_SECONDS
    duty = 0.60
    bob = -0.014 * math.cos(TAU * 2 * t + 0.5)
    swing = math.cos(TAU * t)
    p.body((0.010 * wave(t, 1, 0.05), 0.002, 0.776 + bob), lean=3, bend=2, chest=1, twist=9 * swing, head=(-3, 0, -5 * swing), hip_turn=(0, 1.6 * wave(t), -6 * swing))
    for tag, s, phase in (("sol", 1, 0.0), ("sag", -1, 0.5)):
        u = (t + phase) % 1
        half = stride * duty / 2
        if u < duty:  # Yerdeyken ayak zeminle birlikte geriye gider
            k = u / duty
            y, z = -half + 2 * half * k, 0.078
            pitch = -20 * (1 - ease(k, 0, 0.16)) + 26 * ease(k, 0.70, 1)
            z += 0.050 * ease(k, 0.72, 1)
        else:
            k = (u - duty) / (1 - duty)
            y = half - 2 * half * ease(k, 0, 1)
            z = 0.078 + 0.050 * (1 - k) + 0.075 * math.sin(math.pi * k)
            pitch = 26 * (1 - ease(k, 0, 0.45)) - 20 * ease(k, 0.6, 1)
        p.leg(tag, (s * 0.072, y + 0.012, z), pitch=pitch, yaw=4)
        reach = math.cos(TAU * (t + phase))  # Kol karşı bacakla birlikte ilerler
        p.arm(tag, (s * (0.205 - 0.02 * max(0, reach)), 0.02 + 0.17 * reach, 0.785 + 0.055 * abs(reach)), (0.12 * s, 1, -0.1), (-0.05 * s, 0.25 * reach - 0.35, -1), (-s, 0, 0))
    return p


def cheer(t):
    """Teslim: iki kolunu kaldırır."""
    p = Pose()
    k = pulse(t, 0.02, 0.98, 0.20)
    bounce = abs(wave(t, 2)) * k
    p.body((0, 0.045, 0.595 + 0.012 * bounce), lean=-4 - 5 * k, bend=3 - 3 * k, chest=2 - 6 * k, head=(3 - 14 * k, 0, 0), blink=1)
    seated_legs(p)
    for tag, s in (("sol", 1), ("sag", -1)):
        low, high = Vector((s * 0.120, -0.135, 0.668)), Vector((s * (0.255 + 0.02 * wave(t, 4)), -0.060, 1.325))
        side = Vector((s * 0.30, -0.23, 0.96))
        spot = low.lerp(side, k).lerp(side.lerp(high, k), k)
        point = Vector((-0.30 * s, -0.92, -0.22)).lerp(Vector((0.12 * s, -0.05, 1)), k)
        p.arm(tag, spot, (0.9 * s, 0.6 - 0.4 * k, -0.3), point, Vector((0, 0.15, -1)).lerp(Vector((0, -1, 0)), k))
    return p


def failed(t):
    """Hata: başını öne eğip elini alnına koyar."""
    p = Pose()
    k = pulse(t, 0.02, 0.98, 0.18)
    p.body((0, 0.02, 0.595), lean=-4 + 10 * k, bend=3 + 8 * k, chest=2 + 6 * k, head=(3 + 15 * k, 0, 7 * wave(t, 3) * k), blink=1 - 0.9 * pulse(t, 0.18, 0.84))
    seated_legs(p)
    brow = p.place["bas"] + p.rotation["bas"] @ Vector((-0.030, -0.168, 0.110))
    low = Vector((-0.120, -0.135, 0.668))
    p.arm("sag", low.lerp(brow + Vector((-0.060, -0.030, -0.080)), k), (-0.7, -0.2, -0.8), Vector((0.30, -0.92, -0.22)).lerp(Vector((0.62, 0.15, 0.75)), k), Vector((0, 0.15, -1)).lerp(Vector((0.1, 1, 0.1)), k))
    p.arm("sol", (0.120, -0.150, 0.668), (0.8, 0.7, -0.2), (-0.30, -0.92, -0.22), (0, 0.15, -1))
    return p


def sitting_down(t):
    """Ayaktan oturuşa. Çalışma anında ters çevrilerek kalkış için de kullanılır."""
    k = ease(t, 0.0, 1.0)
    a, b = standing(0), sit_idle(0)
    p = Pose()
    arc = math.sin(math.pi * k)
    hips = Vector((0, 0.004, 0.792)).lerp(Vector(SEAT), k) + Vector((0, 0.030 * arc, 0))
    p.body(hips, lean=-4 * k + 26 * arc, bend=1 + 2 * k + 5 * arc, chest=1 + k, head=(2 + k - 16 * arc, 0, 0))
    for tag, s in (("sol", 1), ("sag", -1)):
        start, end = a.place[f"ayak.{tag}"], b.place[f"ayak.{tag}"]
        p.leg(tag, start.lerp(end, ease(t, 0.0, 0.55)) + Vector((0, 0, 0.03 * math.sin(math.pi * ease(t, 0, 0.55)))), (0.13 * s, -1, 0.1 + 0.4 * k), yaw=9)
        low, high = a.place[f"el.{tag}"], b.place[f"el.{tag}"]
        p.arm(tag, low.lerp(high, k) + Vector((0.03 * s * arc, -0.12 * arc, 0.03 * arc)), (0.6 * s, 0.9, -0.1), Vector((0, -0.22, -1)).lerp(Vector((-0.30 * s, -0.92, -0.22)), k),
              Vector((-s, 0.1, 0)).lerp(Vector((0, 0.15, -1)), k))
    return p


def stretch(t):
    """Boştayken gerinir: iki kolunu başının üstünde birleştirir, hafifçe iki yana eğilir."""
    p = Pose()
    k = pulse(t, 0.03, 0.97, 0.24)
    side = wave((t - 0.30) / 0.42) * k if 0.30 < t < 0.72 else 0
    p.body((0, 0.045, 0.595), lean=-4 - 5 * k, bend=3 - 5 * k, chest=2 - 8 * k, tilt=9 * side, head=(3 - 13 * k, 6 * side, 0), blink=1 - 0.9 * pulse(t, 0.28, 0.74))
    seated_legs(p, forward=0.05 * k)
    top = p.place["bas"] + p.rotation["bas"] @ Vector((0, 0.03, 0.43))
    for tag, s in (("sol", 1), ("sag", -1)):
        low, out = Vector((s * 0.120, -0.135, 0.668)), Vector((s * 0.36, -0.20, 1.02))
        high = top + Vector((s * 0.055, 0, 0))
        p.arm(tag, low.lerp(out, k).lerp(out.lerp(high, k), k), Vector((0.8 * s, 0.7, -0.2)).lerp(Vector((1.0 * s, 0.25, 0.1)), k),
              Vector((-0.30 * s, -0.92, -0.22)).lerp(Vector((-0.75 * s, 0, 0.66)), k), Vector((0, 0.15, -1)).lerp(Vector((0, -0.2, 1)), k))
    return p


def reading(t):
    """Çalışırken yazmaya ara verir: ekrana eğilir, fareyle kaydırarak okur."""
    p = Pose()
    scan = wave(t, 3)
    roll = 0.010 * wave(t, 6)
    p.body((0, 0.000, 0.595), lean=8, bend=7 + 0.5 * wave(t, 2), chest=5, twist=-4, tilt=1.5, head=(-9 + 3 * wave(t, 1, 0.2), 3 * wave(t, 1, 0.45), 4 + 6 * scan), blink=blink(t, 0.21, 0.63, 0.66))
    seated_legs(p, forward=0.03)
    p.arm("sag", (-0.252, -0.420 + roll, 0.806), (-0.75, 0.35, -0.75), (0.12, -0.97, -0.16), (0, 0.10, -1))
    p.arm("sol", (0.105, -0.360, 0.800), (0.9, 0.3, -0.6), (-0.80, -0.58, -0.05), (0, 0.05, -1))
    return p


def lounging(t):
    """Kanepede dinlenir: arkasına yaslanır, bir eli yanında minderin üzerindedir."""
    p = Pose()
    look = 18 * wave(t, 1, 0.1)
    breath = wave(t, 2)
    p.body((0, 0.085, 0.612), lean=-13, bend=4 + 0.8 * breath, chest=3 - 0.6 * breath, twist=4, head=(9 + 2 * wave(t, 1, 0.4), 3, look), blink=blink(t, 0.2, 0.52, 0.55, 0.86))
    p.leg("sol", (0.084, -0.235, 0.080), (0.16, -1, 0.5), yaw=12)
    p.leg("sag", (-0.066, -0.300, 0.092 + 0.006 * max(0, wave(t, 6))), (-0.05, -1, 0.6), pitch=-5, yaw=2)
    p.arm("sol", (0.285, -0.020, 0.580), (0.9, 0.5, -0.2), (0.25, -0.90, -0.30), (0, 0, -1))
    p.arm("sag", (-0.105, -0.120, 0.690 + 0.002 * breath), (-0.8, 0.6, -0.3), (0.45, -0.85, -0.25), (0, 0.15, -1))
    return p


def upright(p):
    """Ayakta duruşun ortak bacakları"""
    for tag, s in (("sol", 1), ("sag", -1)):
        p.leg(tag, (s * 0.092, 0.012, 0.078), yaw=9)


def coffee(t):
    """Kahve molası: kupayı göğüs hizasında tutar, arada bir yudum alır."""
    p = Pose()
    shift = wave(t, 1)
    sip = max(pulse(t, 0.16, 0.36, 0.07), pulse(t, 0.66, 0.84, 0.07))
    p.body((0.012 * shift, 0.004, 0.792), bend=1 + 0.5 * wave(t, 2) - 2 * sip, chest=1 - 2 * sip, tilt=-1.5 * shift, head=(2 - 8 * sip, 0, (15 * wave(t, 1, 0.2)) * (1 - sip)), hip_turn=(0, 1.2 * shift, 0), blink=blink(t, 0.08, 0.27, 0.55, 0.76))
    upright(p)
    mouth = p.place["bas"] + p.rotation["bas"] @ Vector((0, -0.150, 0.045))
    held = Vector((-0.150, -0.232, 1.005))
    p.arm("sag", held.lerp(mouth + Vector((-0.045, -0.030, -0.045)), sip), (-0.8, 0.3, -0.7), Vector((0.55, -0.83, 0.05)).lerp(Vector((0.62, 0.10, 0.50)), sip), Vector((0.83, 0.55, 0)).lerp(Vector((0.60, 0.78, 0.10)), sip))
    p.arm("sol", (0.200, -0.040, 0.762), (0.35, 1, 0), (-0.05, -0.22, -1), (-1, 0.1, 0))
    return p


def talking(t):
    """Ayakta anlatır: elleri sözlerine eşlik eder."""
    p = Pose()
    beat = wave(t, 4)
    open_ = 0.5 + 0.5 * wave(t, 1, 0.1)
    p.body((0.010 * wave(t, 1), 0.002, 0.792), lean=1, bend=2 + 0.8 * wave(t, 2), chest=1, twist=4 * wave(t, 1, 0.3), tilt=1.5 * wave(t, 1), head=(1 + 4 * wave(t, 3), 3 * wave(t, 2, 0.2), 6 * wave(t, 1, 0.6)), blink=blink(t, 0.22, 0.49, 0.81))
    upright(p)
    for tag, s, lead in (("sol", 1, open_), ("sag", -1, 1 - 0.65 * open_)):
        p.arm(tag, (s * (0.150 + 0.060 * lead), -0.175 - 0.045 * lead, 0.900 + 0.085 * lead + 0.016 * beat * s), (0.7 * s, 0.6, -0.6), (0.16 * s, -0.95, 0.22 + 0.22 * lead), (-0.70 * s, -0.10, 0.70))
    return p


def listening(t):
    """Ayakta dinler: ellerini önünde birleştirir, arada başını sallar."""
    p = Pose()
    shift = wave(t, 1)
    nod = max(0, wave(t, 5)) * (pulse(t, 0.12, 0.44) + pulse(t, 0.64, 0.86))
    p.body((0.014 * shift, 0.004, 0.791), bend=1.5 + 0.5 * wave(t, 2), chest=1, tilt=-2 * shift, head=(2 + 9 * nod, 3 * wave(t, 1, 0.3), 4 * wave(t, 1, 0.15)), hip_turn=(0, 1.4 * shift, 0), blink=blink(t, 0.3, 0.58, 0.9))
    upright(p)
    p.arm("sag", (-0.075, -0.170, 0.872), (-0.9, 0.5, -0.4), (0.85, -0.45, -0.28), (0.25, 0.85, -0.2))
    p.arm("sol", (0.075, -0.186, 0.884), (0.9, 0.5, -0.4), (-0.85, -0.42, -0.30), (-0.25, 0.85, -0.2))
    return p


def studying(t):
    """Panonun önünde düşünür: bir eli çenesinde, bakışı satırlarda gezer."""
    p = Pose()
    shift = wave(t, 1)
    p.body((0.012 * shift, 0.006, 0.792), lean=-1, bend=1, chest=2 + 0.6 * wave(t, 2), tilt=-2 * shift, head=(-9 + 4 * wave(t, 2, 0.1), -4, 17 * wave(t, 1, 0.05)), hip_turn=(0, 1.2 * shift, 0), blink=blink(t, 0.24, 0.52, 0.80))
    upright(p)
    chin = p.place["bas"] + p.rotation["bas"] @ Vector((-0.040, -0.128, -0.022))
    p.arm("sag", chin + Vector((-0.012, -0.012, -0.095)), (-0.45, -0.45, -1), (0.22, 0.18, 0.95), (0.15, 0.95, 0.1))
    p.arm("sol", (-0.040, -0.190, 0.955), (0.9, 0.2, -0.7), (-0.95, -0.05, 0.05), (0.0, 0.95, -0.1))
    return p


# Klip adı: (işlev, süre, döngü)
def cycling(t):
    """Kaldırımdaki bisikletin gidon ve pedal noktaları (street.ts ile aynı ölçüler)."""
    p = Pose()
    p.body((0.009 * wave(t), 0, 0.85), lean=13, bend=7, chest=4,
           tilt=2 * wave(t), head=(-20, 0, 0), blink=blink(t, 0.74))
    for tag, side in (("sol", 1), ("sag", -1)):
        p.arm(tag, (side * 0.21, -0.403, 1.04), (0.25 * side, 0.4, -1), (0, -1, -0.25))
        forward = 0.15 + 0.14 * side * math.cos(TAU * t)
        height = 0.305 - 0.14 * side * math.sin(TAU * t)
        p.leg(tag, (side * 0.12, 0.052 - forward, height + 0.086), (0.16 * side, -1, 0.2))
    return p


CLIPS = {
    "pedal": (cycling, 1.0, True),
    "bosta": (sit_idle, 7.0, True),
    "calis": (typing, 5.0, True),
    "bekle": (waiting, 7.0, True),
    "cagir": (raised_hand, 4.0, True),
    "incele": (reviewing, 8.0, True),
    "ayakta": (standing, 5.0, True),
    "yuru": (walking, WALK_SECONDS, True),
    "otur": (sitting_down, 0.9, False),
    "teslim": (cheer, 2.4, False),
    "hata": (failed, 3.0, False),
    # Boştaki ajanların günlük hareketleri
    "gerin": (stretch, 4.4, False),
    "oku": (reading, 7.0, True),
    "dinlen": (lounging, 8.0, True),
    "kahve": (coffee, 9.0, True),
    "anlat": (talking, 6.0, True),
    "dinle": (listening, 7.0, True),
    "bak": (studying, 9.0, True),
}


def write_clip(rig, name, function, seconds, loop, step=2):
    action = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = action
    rig.animation_data.action_slot = action.slots.new(id_type="OBJECT", name=rig.name)
    frames = round(seconds * FPS)
    if name in ("yuru", "pedal"):
        step = 1
    rest = {bone.name: bone.matrix_local.copy() for bone in rig.data.bones}
    keys = {bone: [] for bone in BONES}
    previous = {}
    for f in range(0, frames + 1, step):
        t = f / frames
        moved = function(t % 1.0 if loop else t).matrices()
        for bone, (parent, _, _) in BONES.items():
            base = rest[bone] if parent is None else moved[parent] @ rest[bone]
            basis = base.inverted() @ (moved[bone] @ rest[bone])
            place, rotation, scale = basis.decompose()
            if bone in previous and rotation.dot(previous[bone]) < 0:
                rotation.negate()
            previous[bone] = rotation
            keys[bone].append((f, place, rotation, scale))
    for bone, values in keys.items():
        rig.pose.bones[bone].rotation_mode = "QUATERNION"
        path = f'pose.bones["{bone}"]'
        channels = [("rotation_quaternion", 4, 2)]
        if bone == "kalca":
            channels.append(("location", 3, 1))
        if bone == "goz":
            channels = [("scale", 3, 3)]
        for prop, size, column in channels:
            for axis in range(size):
                curve = action.fcurves.new(f"{path}.{prop}", index=axis, action_group=bone)
                curve.keyframe_points.add(len(values))
                curve.keyframe_points.foreach_set("co", np.array([(v[0], v[column][axis]) for v in values], np.float32).ravel())
                for key in curve.keyframe_points:
                    key.interpolation = "LINEAR"
                curve.update()
    return action
