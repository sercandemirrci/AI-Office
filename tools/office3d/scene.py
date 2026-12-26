"""Kat planını kurar: duvarlar, zeminler ve mobilyaların yeri. Konumlar layout.json ile aynı eksendedir (x doğu, z güney)."""
import json
import math
from pathlib import Path

import furniture as f
from furniture import BRASS, CREAM, DARK, PAPER, TONES, WALL, WHITE, shade
from kit import Model, rounded_rect

ROOT = Path(__file__).resolve().parents[2]
LAYOUT = json.loads((ROOT / "src/web/office3d/layout.json").read_text(encoding="utf8"))
W, D = LAYOUT["size"]
T = 0.26  # Dış duvar kalınlığı
WALL_H, GLASS_H, CURB = 2.7, 2.3, 0.16
CUT, CUT_SIDE = "#41616b", "#2c464f"  # Kesilen duvarın üst ve yan yüzü


class Scene:
    def __init__(self):
        self.models = {}
        self.items = []  # (model adı, grup, x, y, z, açı)
        self.screens = []
        self.lamps = []

    def put(self, model, x, z, rot=0, y=0.0, group="ic"):
        self.models.setdefault(model.name, model)
        self.items.append((model.name, group, x, y, z, rot))

    def screen(self, x, y, z, rot, width, height, kind, seat=None, tilt=0):
        self.screens.append({"kind": kind, "seat": seat, "at": [round(v, 4) for v in (x, y, z)], "face": rot, "tilt": tilt, "size": [width, height]})


def local(x, z, rot, lx, ly):
    """Mobilya ekseninden (sağ, arka) plan konumuna çevirir."""
    a = math.radians(rot)
    # Blender +y yönü planda -z yönüdür.
    return x + lx * math.cos(a) - ly * math.sin(a), z - lx * math.sin(a) - ly * math.cos(a)


def plan_box(m, x0, x1, z0, z1, y0, y1, color, mat="mat", bevel=0.004, seg=1):
    if x1 - x0 < 1e-4 or z1 - z0 < 1e-4 or y1 - y0 < 1e-4:
        return
    m.box((x1 - x0, z1 - z0, y1 - y0), ((x0 + x1) / 2, -(z0 + z1) / 2, (y0 + y1) / 2), color, mat, bevel=bevel, seg=seg)


def wall(name, axis, start, end, inner, outer, openings, tones):
    """Dış duvar. axis: duvarın uzandığı eksen, inner: iç yüzün konumu, outer: dış yüz."""
    m = Model(f"duvar-{name}", detail=1.0)
    sign = 1 if outer > inner else -1
    mid = inner + sign * 0.07
    # Dış yüz yalnızca duvar gizliyken kameraya döner, bu yüzden hiç görünmez.
    m.planes = [(1, -mid), (1, -outer)] if axis == "x" else [(0, mid), (0, outer)]

    def part(a, b, y0, y1, p, q, color, mat="mat", bevel=0.0):
        lo, hi = min(p, q), max(p, q)
        if axis == "x":
            plan_box(m, a, b, lo, hi, y0, y1, color, mat, bevel)
        else:
            plan_box(m, lo, hi, a, b, y0, y1, color, mat, bevel)

    cuts = sorted(openings)
    spans = []  # (a, b, alt, üst)
    x = start
    for a, b, y0, y1 in cuts:
        spans += [(x, a, 0.0, WALL_H), (a, b, 0.0, y0), (a, b, y1, WALL_H)]
        x = b
    spans.append((x, end, 0.0, WALL_H))
    for a, b, y0, y1 in spans:
        part(a, b, y0, y1, inner, mid, CREAM)
        part(a, b, y0, y1, mid, outer, WALL)
    # Kesit yüzü: mimari maket gibi koyu
    part(start, end, WALL_H, WALL_H + 0.03, inner, outer, CUT, "kesit")
    # Komşu duvar gizlenince görünen uçlar. Işık hesabında o duvarın içinde kaldıkları için düz renktir.
    thin = 0.004
    if axis == "x":
        for a, b in ((start, 0.0), (W, end)):
            part(a, b, 0.0, WALL_H, inner, inner - sign * thin, CUT_SIDE, "kesit")
    else:
        part(start - thin, start, 0.0, WALL_H, inner, outer, CUT_SIDE, "kesit")
        part(end, end + thin, 0.0, WALL_H, inner, outer, CUT_SIDE, "kesit")
    for a, b, tone in tones:
        for c, d, y0, y1 in spans:
            lo, hi = max(a, c), min(b, d)
            if hi > lo and y0 < 1.05:
                part(lo, hi, max(0.0, y0), min(1.05, y1), inner, inner - sign * 0.006, tone)
                if y1 > 1.05:
                    part(lo, hi, 1.05, 1.075, inner, inner - sign * 0.016, WHITE, "mese")
    for a, b, y0, y1 in spans:
        if y0 == 0.0 and y1 > 0.1:
            part(a, b, 0.0, 0.09, inner, inner - sign * 0.016, PAPER, bevel=0.003)
    for a, b, y0, y1 in cuts:
        depth_a, depth_b = inner + sign * 0.10, inner + sign * 0.17
        frame = 0.05
        part(a, b, y1 - frame, y1, depth_a, depth_b, DARK, bevel=0.004)
        # Dikmeler yatay parçaların arasında kalır. Aynı düzlemde çakışan yüzler ışık hesabında kararır.
        low, high = y0 + (frame if y0 > 0.05 else 0), y1 - frame
        part(a, a + frame, low, high, depth_a, depth_b, DARK)
        part(b - frame, b, low, high, depth_a, depth_b, DARK)
        if y0 > 0.05:
            part(a, b, y0, y0 + frame, depth_a, depth_b, DARK, bevel=0.004)
            part(a - 0.04, b + 0.04, y0 - 0.03, y0 + 0.012, inner - sign * 0.09, inner + sign * 0.11, WHITE, "mese", bevel=0.005)
        parts = max(1, round((b - a) / 0.95))
        for i in range(1, parts):
            c = a + (b - a) * i / parts
            part(c - 0.02, c + 0.02, low, high, depth_a, depth_b, DARK)
        if y0 > 0.05:
            part(a, b, y1 - 0.5, y1 - 0.47, depth_a + sign * 0.012, depth_b - sign * 0.012, DARK, bevel=0.003)
        part(a + 0.02, b - 0.02, y0 + 0.02, y1 - 0.02, inner + sign * 0.13, inner + sign * 0.142, "#cfe3e6", "cam")
        # Stor perde
        if y0 > 0.05:
            part(a + 0.06, b - 0.06, y1 - 0.33, y1 - 0.04, inner + sign * 0.06, inner + sign * 0.066, "#efe6d4", "kumas")
            part(a + 0.06, b - 0.06, y1 - 0.35, y1 - 0.33, inner + sign * 0.054, inner + sign * 0.072, "#cbb893", bevel=0.004)
    return m


def glass_run(name, axis, start, end, at, doors=(), frost=False):
    """Siyah çerçeveli cam bölme. Kapı kanadı açık durur."""
    m = Model(f"bolme-{name}", detail=0.8)
    half = 0.016

    def part(a, b, y0, y1, color, mat="mat", h=half, bevel=0.004, off=0.0):
        if axis == "x":
            plan_box(m, a, b, at + off - h, at + off + h, y0, y1, color, mat, bevel)
        else:
            plan_box(m, at + off - h, at + off + h, a, b, y0, y1, color, mat, bevel)

    x = start
    for center in [*sorted(doors), None]:
        stop = end if center is None else center - 0.5
        if stop - x > 0.05:
            part(x, stop, 0.0, 0.08, DARK, h=0.022)
            part(x, stop, GLASS_H - 0.05, GLASS_H, DARK, h=0.022)
            part(x + 0.03, stop - 0.03, 0.08, GLASS_H - 0.05, "#cfe3e6", "cam", h=0.005, bevel=0)
            if frost:
                for i in range(5):
                    part(x + 0.03, stop - 0.03, 0.98 + i * 0.09, 1.04 + i * 0.09, "#eef4f4", "cam", h=0.0065, bevel=0)
            n = max(1, math.ceil((stop - x) / 1.7))
            for i in range(n + 1):
                c = min(max(x + (stop - x) * i / n, x + half), stop - half)
                part(c - half, c + half, 0.08, GLASS_H - 0.05, DARK, bevel=0)
        if center is None:
            break
        a, b = center - 0.5, center + 0.5
        # Kasa, üst cam ve yana sürülmüş kanat
        for c in (a, b):
            part(c - 0.03, c + 0.03, 0.0, GLASS_H + 0.006, DARK, h=0.04)
        part(a + 0.03, b - 0.03, 2.06, 2.12, DARK, h=0.036)
        part(a + 0.03, b - 0.03, GLASS_H - 0.05, GLASS_H, DARK, h=0.022)
        part(a + 0.03, b - 0.03, 2.12, GLASS_H - 0.05, "#cfe3e6", "cam", h=0.005, bevel=0)
        side = 1 if center - 0.5 - start < 1.05 else -1
        p, q = (b, b + 0.92) if side > 0 else (a - 0.92, a)
        off = 0.06
        for c, d, y0, y1 in ((p + 0.05, q - 0.05, 0.02, 0.12), (p + 0.05, q - 0.05, 1.97, 2.04), (p, p + 0.05, 0.02, 2.04), (q - 0.05, q, 0.02, 2.04)):
            part(c, d, y0, y1, WHITE, "mese", h=0.018, off=off)
        part(p + 0.05, q - 0.05, 0.12, 1.97, "#cfe3e6", "cam", h=0.004, bevel=0, off=off)
        part(min(a, p), max(b, q), 2.05, 2.085, BRASS, "metal", h=0.008, off=off)
        grip = p + 0.09 if side < 0 else q - 0.09
        part(grip - 0.012, grip + 0.012, 0.88, 1.24, BRASS, "metal", h=0.03, off=off)
        x = b
    return m


def floors(scene):
    wood = {"yazilim", "yonetim", "tasarim", "pazarlama", "mudur"}
    for room in LAYOUT["rooms"]:
        x0, z0, x1, z1 = room["area"]
        m = Model(f"zemin-{room['id']}", detail=1.0)
        if room["id"] in wood:
            m.box((x1 - x0, z1 - z0, 0.02), ((x0 + x1) / 2, -(z0 + z1) / 2, -0.01), WHITE, "parke", bevel=0)
        elif room["id"] == "ortak":
            m.box((x1 - x0, z1 - z0, 0.02), ((x0 + x1) / 2, -(z0 + z1) / 2, -0.01), WHITE, "terrazzo", bevel=0)
        else:
            m.box((x1 - x0, z1 - z0, 0.02), ((x0 + x1) / 2, -(z0 + z1) / 2, -0.01), {"kontrol": "#b3a8c0", "gorusme": "#a3b3c6"}[room["id"]], "hali", bevel=0)
        scene.put(m, 0, 0)
    # Oda sınırlarındaki pirinç eşik
    m = Model("esikler", detail=0.5)
    for z in (5.8, 10.2):
        plan_box(m, 0, W, z - 0.03, z + 0.03, 0, 0.004, BRASS, "metal", 0)
    scene.put(m, 0, 0)


def shell(scene):
    tones = {k: shade(v, 0.30) for k, v in TONES.items()}
    scene.put(wall("k", "x", -T, W + T, 0.0, -T, [(0.9, 2.9, 0.95, 2.3), (5.55, 7.55, 0.95, 2.3), (11.25, 11.95, 0.95, 2.3), (14.55, 15.25, 0.95, 2.3), (16.0, 17.8, 0.95, 2.3), (22.1, 23.7, 0.95, 2.3)],
                   [(0, 11, tones["yazilim"]), (11, 15.5, tones["mudur"]), (15.5, W, tones["yonetim"])]), 0, 0, group="k")
    scene.put(wall("b", "z", 0.0, D, 0.0, -T, [(1.6, 4.2, 0.95, 2.3), (6.05, 6.75, 0.95, 2.3), (14.0, 15.7, 0.95, 2.3)],
                   [(0, 5.8, tones["yazilim"]), (5.8, 10.2, "#dfe6df"), (10.2, D, tones["tasarim"])]), 0, 0, group="b")
    scene.put(wall("g", "x", -T, W + T, D, D + T, [(1.6, 5.4, 0.5, 2.3), (7.8, 10.4, 0.5, 2.3), (12.0, 14.6, 0.5, 2.3), (17.2, 22.0, 0.5, 2.3)],
                   [(0, 7, tones["tasarim"]), (7, 11.2, tones["kontrol"]), (11.2, 15.4, tones["gorusme"]), (15.4, W, tones["pazarlama"])]), 0, 0, group="g")
    scene.put(wall("d", "z", 0.0, D, W, W + T, [(1.4, 4.4, 0.95, 2.3), (7.1, 8.9, 0.0, 2.3), (11.8, 14.8, 0.95, 2.3)],
                   [(0, 5.8, tones["yonetim"]), (5.8, 10.2, "#dfe6df"), (10.2, D, tones["pazarlama"])]), 0, 0, group="d")
    # Duvar gizlenince kalan kesit çizgisi
    for name, group, (x0, x1, z0, z1) in (("k", "k2", (-T, W + T, -T, 0)), ("b", "b2", (-T, 0, 0, D)), ("g", "g2", (-T, W + T, D, D + T)), ("d", "d2", (W, W + T, 0, D))):
        m = Model(f"kesit-{name}", detail=0.6)
        for a, b in ((z0, 7.1), (8.9, z1)) if name == "d" else ((z0, z1),):
            plan_box(m, x0, x1, a, b, 0, CURB - 0.012, CUT_SIDE, "kesit", bevel=0)
            plan_box(m, x0, x1, a, b, CURB - 0.012, CURB, CUT, "kesit", bevel=0)
        scene.put(m, 0, 0, group=group)

    north = [d["center"] for d in LAYOUT["doors"] if d["at"] == 5.8]
    south = [d["center"] for d in LAYOUT["doors"] if d["at"] == 10.2]
    for name, a, b in (("k1", 0, 11), ("k2", 11, 15.5), ("k3", 15.5, W)):
        scene.put(glass_run(name, "x", a, b, 5.8, [c for c in north if a < c < b]), 0, 0)
    for name, a, b, frost in (("g1", 0, 7, False), ("g2", 7, 11.2, True), ("g3", 11.2, 15.4, True), ("g4", 15.4, W, False)):
        scene.put(glass_run(name, "x", a, b, 10.2, [c for c in south if a < c < b], frost), 0, 0)
    for name, at, a, b, frost in (("d1", 11, 0, 5.8, False), ("d2", 15.5, 0, 5.8, False), ("d3", 7, 10.2, D, True), ("d4", 11.2, 10.2, D, True), ("d5", 15.4, 10.2, D, True)):
        scene.put(glass_run(name, "z", a, b, at, (), frost), 0, 0)


def ground(scene):
    """Maket kaidesi ve bahçe."""
    m = Model("kaide", detail=0.45)
    e = 1.5
    m.slab(rounded_rect(W + 2 * (T + e), D + 2 * (T + e), 0.5, 8), 0.34, (W / 2, -D / 2, -0.38), "#e2dacb", bevel=0.05, seg=4)
    grass = "#8aa86a"
    for x0, x1, z0, z1 in ((-0.1, 11.4, D + T + 0.25, D + T + 1.2), (12.8, W + 0.1, D + T + 0.25, D + T + 1.2), (W + T + 0.25, W + T + 1.2, 0.0, 6.4), (W + T + 0.25, W + T + 1.2, 9.6, D),
                           (-0.1, W + 0.1, -T - 1.2, -T - 0.25), (-T - 1.2, -T - 0.25, 0.0, D)):
        plan_box(m, x0, x1, z0, z1, -0.04, 0.03, "#b9ab93", bevel=0.012, seg=2)
        plan_box(m, x0 + 0.05, x1 - 0.05, z0 + 0.05, z1 - 0.05, 0.0, 0.045, grass, "hali", bevel=0.01, seg=2)
    # Giriş döşemesi ve basamak
    for i in range(4):
        for k in range(3):
            plan_box(m, W + T + 0.03 + i * 0.36, W + T + 0.36 + i * 0.36, 6.75 + k * 0.84, 7.56 + k * 0.84, -0.03, -0.012, ("#cfc8b8", "#d8d1c2", "#c6bfae")[(i + k) % 3], bevel=0.004)
    scene.put(m, 0, 0)
    for i, (x, z, s) in enumerate(((1.0, D + 0.98, 0.42), (2.0, D + 0.98, 0.34), (5.4, D + 0.98, 0.42), (8.6, D + 0.98, 0.34), (10.4, D + 0.98, 0.42), (14.0, D + 0.98, 0.42), (16.4, D + 0.98, 0.34),
                                   (19.0, D + 0.98, 0.42), (22.6, D + 0.98, 0.42), (W + 0.98, 1.2, 0.42), (W + 0.98, 4.6, 0.34), (W + 0.98, 11.2, 0.42), (W + 0.98, 14.6, 0.34))):
        scene.put(f.shrub(s), x, z, i * 47, y=0.03)
    big = f.tree("dis", 2.6, indoor=False)
    for i, (x, z) in enumerate(((-0.98, 5.0), (-0.98, 9.2), (-0.98, 13.0), (3.6, -0.98), (9.6, -0.98), (13.4, -0.98), (20.2, -0.98), (W + 0.98, 5.7), (W + 0.98, 10.4))):
        scene.put(big, x, z, i * 71, y=0.03)
    scene.put(f.bench(), 3.6, D + T + 0.72, 0, y=0.045)
    scene.put(f.bench(), 17.8 + 2.9, D + T + 0.72, 0, y=0.045)


# Kişisel masa eşyaları: (işlev, sağ, ön) masa ekseninde. Ön, oturan kişiden uzaklıktır.
CLUTTER = [
    [(lambda: f.mug("#cc6b4b"), 0.52, 0.62), (lambda: f.notebook("#2f7f91"), -0.5, 0.62), (lambda: f.small_plant(), 0.62, 1.02)],
    [(lambda: f.mug("#f4efe5"), -0.45, 0.70), (lambda: f.papers(), 0.54, 0.68), (lambda: f.pen_cup("#24414a"), 0.6, 1.02)],
    [(lambda: f.headphones("#e9e2d2"), 0.55, 0.72), (lambda: f.mug("#2f7f91"), -0.5, 0.62), (lambda: f.photo_frame(), -0.62, 1.0)],
    [(lambda: f.book_stack(), -0.58, 0.95), (lambda: f.bottle("#4f8062"), 0.56, 0.95), (lambda: f.notebook("#dca23c"), 0.52, 0.64)],
    [(lambda: f.desk_lamp("#24414a"), -0.6, 1.0), (lambda: f.papers(), 0.54, 0.66), (lambda: f.mug("#dca23c"), 0.5, 0.95)],
    [(lambda: f.small_plant("#cc6b4b"), -0.62, 1.0), (lambda: f.phone("#e9e2d2"), 0.48, 0.62), (lambda: f.bottle("#cc6b4b"), 0.62, 0.98)],
]
SIGNATURE = {
    "genel-mudur": [], "devops-engineer": [f.duck], "maliyet-analisti": [f.calculator], "seo-uzmani": [f.magnifier], "marka-yoneticisi": [f.swatches],
    "security-engineer": [f.padlock], "sosyal-medya-uzmani": [f.megaphone], "satis-uzmani": [f.trophy], "icerik-ureticisi": [f.clapper], "qa-engineer": [f.cactus],
}
MONITORS = {"yazilim": "cift", "tasarim": "genis", "pazarlama": "tek", "yonetim": "tek"}
SCREEN = {"yazilim": "kod", "tasarim": "tuval", "pazarlama": "grafik", "yonetim": "tablo", "mudur": "plan", "ortak": "belge"}


def workplace(scene, seat, index):
    x, z = seat["at"]
    rot, room, sid = seat["face"], seat["room"], seat["id"]
    tone = TONES[room]

    def on_desk(model, right, ahead, turn=0, y=f.TOP):
        px, pz = local(x, z, rot, right, -ahead)
        scene.put(model, px, pz, rot + turn, y)
        return px, pz

    if room == "mudur":
        scene.put(f.executive_desk(), x, z, rot)
        scene.put(f.office_chair("#5a3329"), x, z, rot)
        on_desk(f.monitor(0.72, 0.40, "monitor-genis"), 0.0, 1.10, y=f.TOP)
        px, pz = local(x, z, rot, 0, -1.10)
        sx, sz = local(x, z, rot, 0, -1.0975)
        scene.screen(sx, f.TOP + 0.33, sz, rot + 180, 0.70, 0.38, SCREEN[room], sid)
        on_desk(f.keyboard("#2b3336"), 0.0, 0.53)
        on_desk(f.globe(), 0.72, 1.02, 20)
        on_desk(f.desk_lamp("#b8924c"), -0.74, 1.02, 0)
        on_desk(f.papers(), 0.62, 0.68)
        on_desk(f.mug("#f4efe5"), -0.6, 0.66)
        return
    if room == "ortak":
        scene.put(f.meeting_chair("#e0d6c2"), x, z, rot)
        on_desk(f.laptop(), 0, 0.80)
        # Kapak masadan 16 derece geriye yatar.
        sx, sz = local(x, z, rot, 0, -0.8292)
        scene.screen(sx, f.TOP + 0.014 + 0.104, sz, rot + 180, 0.306, 0.19, SCREEN[room], sid, tilt=-16)
        return
    scene.put(f.desk(), x, z, rot)
    scene.put(f.office_chair(tone), x, z, rot + (0 if index % 3 else 4))
    on_desk(f.desk_mat(shade(tone, -0.35)), 0, 0.575)
    on_desk(f.keyboard("#e9e6de" if index % 2 else "#3b474b"), 0.0, 0.53)
    kind = MONITORS[room]
    if kind == "cift":
        for side in (-1, 1):
            px, pz = on_desk(f.monitor(0.54, 0.32), side * 0.285, 0.985, turn=side * -11)
            a = math.radians(rot + side * -11)
            scene.screen(px - 0.0022 * math.sin(a), f.TOP + 0.13 + 0.16, pz - 0.0022 * math.cos(a), rot + 180 + side * -11, 0.522, 0.302, SCREEN[room] if side < 0 else "terminal", sid)
    else:
        w, h = (0.80, 0.36) if kind == "genis" else (0.62, 0.36)
        on_desk(f.monitor(w, h, f"monitor-{kind}"), 0, 0.985)
        sx, sz = local(x, z, rot, 0, -0.9828)
        scene.screen(sx, f.TOP + 0.13 + h / 2, sz, rot + 180, w - 0.018, h - 0.018, SCREEN[room], sid)
    clutter = CLUTTER[index % len(CLUTTER)]
    if kind == "cift":
        clutter = clutter[:2]
    for make, right, ahead in clutter:
        on_desk(make(), right, min(ahead, 0.72) if kind == "cift" else ahead, turn=(index * 37) % 30 - 15)
    for make in SIGNATURE.get(seat.get("agent"), []):
        on_desk(make(), 0.33 if kind != "cift" else 0.66, 0.70 if kind != "cift" else 0.98, turn=-20)
    if index % 2 == 0:
        px, pz = local(x, z, rot, -0.5, -0.66)
        scene.put(f.drawers(tone), px, pz, rot, 0)


def island(scene, room, x0, x1, center, carpet=True):
    width = x1 - x0
    tone = TONES[room]
    n = round(width / 1.5)
    for i in range(n):
        scene.put(f.divider(1.4, shade(tone, 0.12)), x0 + 1.5 * (i + 0.5), center)
    if carpet:
        scene.put(f.rug(width + 1.5, 3.72, shade(tone, 0.34), shade(tone, 0.12), f"{room}-{n}"), (x0 + x1) / 2, center)


def rooms(scene):
    for index, seat in enumerate(LAYOUT["seats"]):
        if seat.get("meeting"):
            scene.put(f.meeting_chair(TONES[seat["room"]]), *seat["at"], seat["face"])
        else:
            workplace(scene, seat, index)
    scene.put(f.rug(10.0, 3.72, shade(TONES["yazilim"], 0.34), shade(TONES["yazilim"], 0.12), "yazilim"), 5.75, 2.9)
    island(scene, "yazilim", 1.4, 4.4, 2.9, False)
    island(scene, "yazilim", 5.6, 10.1, 2.9, False)
    island(scene, "yonetim", 17.8, 20.8, 2.9)
    island(scene, "tasarim", 2.3, 5.3, 13.3)
    island(scene, "pazarlama", 17.1, 21.6, 13.3)

    # Yazılım
    scene.put(f.whiteboard(1.85), 4.1, 0.015, 180, group="k")
    scene.put(f.diagram_board(), 8.62, 0.015, 180, group="k")
    scene.put(f.server_rack(), 10.62, 0.42, 180)
    scene.put(f.sideboard(1.7, TONES["yazilim"]), 0.26, 2.9, 270)
    scene.put(f.book_stack(), 0.26, 2.5, 200, y=0.727)
    scene.put(f.small_plant("#cc6b4b"), 0.26, 3.35, 0, y=0.727)
    scene.put(f.tree("#24414a"), 0.55, 5.2, 30)
    scene.put(f.monstera(), 0.5, 0.55, 10)
    scene.put(f.snake_plant("#e9e2d2"), 10.62, 5.35, 0)
    # Genel Müdür
    scene.put(f.bookcase(2.3, 2.05, 3, 5, seed=4, back="#5f7f74"), 13.25, 0.18, 180, group="ic")
    scene.put(f.rug(3.1, 2.5, "#8a4038", "#d9b98a", "mudur"), 13.3, 3.95)
    scene.put(f.armchair("#c79a5b"), 12.75, 4.35, 172)
    scene.put(f.armchair("#c79a5b"), 13.95, 4.35, 188)
    scene.put(f.tree("#b8924c", 1.6), 15.0, 5.25, 80)
    scene.put(f.floor_lamp(), 15.12, 2.6, 200)
    scene.put(f.snake_plant("#8a4038"), 14.95, 0.45, 0)
    # Yönetim
    scene.put(f.planner_wall(), 19.3, 0.013, 180, group="k")
    for i, tone in enumerate(("#4f8062", "#e9e2d2", "#4f8062")):
        scene.put(f.filing_cabinet(tone), 21.05 + i * 0.475, 0.3, 180)
    scene.put(f.monstera("#4f8062"), 23.5, 0.55, 60)
    table = Model("ayakta-masa")
    table.cyl(0.52, 0.035, (0, 0, 0.98), WHITE, "mese", seg=48, bevel=0.012)
    table.cyl(0.03, 0.96, (0, 0, 0.02), DARK, seg=18)
    table.cyl(0.3, 0.025, (0, 0, 0), DARK, seg=36, bevel=0.006)
    scene.put(table, 22.75, 3.3)
    scene.put(f.rug(2.3, 2.3, shade(TONES["yonetim"], 0.5), shade(TONES["yonetim"], 0.1), "yuvarlak", round_=True), 22.75, 3.3)
    for a in (20, 140, 260):
        scene.put(f.bar_stool("#dca23c"), 22.75 + 0.74 * math.cos(math.radians(a)), 3.3 + 0.74 * math.sin(math.radians(a)), a)
    scene.put(f.tablet(), 22.68, 3.2, 25, y=1.0155)
    scene.put(f.mug("#cc6b4b"), 22.95, 3.45, 70, y=1.0155)
    scene.put(f.tree("#e9e2d2", 1.7), 23.35, 5.2, 10)
    scene.put(f.sideboard(1.2, TONES["yonetim"]), 15.78, 2.9, 270)
    scene.put(f.trophy(), 15.78, 2.6, 0, y=0.727)
    scene.put(f.small_plant(), 15.78, 3.2, 0, y=0.727)
    # Tasarım
    scene.put(f.mood_board(), 0.018, 12.5, 270, group="b")
    scene.put(f.sideboard(2.2, TONES["tasarim"], 0.62), 0.26, 12.5, 270)
    scene.put(f.swatches(), 0.28, 12.0, 250, y=0.627)
    scene.put(f.pen_cup("#cc6b4b"), 0.24, 12.95, 0, y=0.627)
    scene.put(f.book_stack(), 0.27, 13.25, 100, y=0.627)
    scene.put(f.drafting_table(), 6.35, 12.35, 90)
    scene.put(f.plan_tubes(), 6.55, 11.25, 0)
    scene.put(f.easel(), 6.3, 14.4, 215)
    scene.put(f.monstera("#cc6b4b"), 0.5, 15.65, 0)
    scene.put(f.snake_plant("#dca23c"), 6.55, 15.75, 0)
    # Toplantı odaları
    scene.put(f.meeting_table(), 9.1, 13.25)
    scene.put(f.meeting_table(1.15, 2.75, "ceviz", "gorusme"), 13.3, 13.25)
    for x, room in ((9.25, "kontrol"), (13.15, "gorusme")):
        scene.put(f.tv_stand(), x, 10.66, 180)
        scene.screen(x, 1.38, 10.6885, 0, 1.5, 0.844, "pano" if room == "kontrol" else "karsilama", room)
        scene.put(f.linear_lamp(), x if room == "kontrol" else 13.3, 13.25, 0, y=1.82)
    scene.put(f.tissue_tray(), 13.3, 13.25, 90, y=f.TOP)
    scene.put(f.papers(), 9.05, 13.0, 80, y=f.TOP)
    scene.put(f.tablet(), 8.78, 13.95, 85, y=f.TOP)
    scene.put(f.tablet(), 9.42, 12.55, 268, y=f.TOP)
    scene.put(f.notebook("#70569a"), 9.42, 13.95, 262, y=f.TOP)
    scene.put(f.notebook("#41689f"), 12.98, 12.55, 85, y=f.TOP)
    scene.put(f.snake_plant("#70569a"), 7.4, 15.75, 0)
    scene.put(f.monstera("#41689f"), 11.75, 15.7, 40)
    scene.put(f.sideboard(1.5, TONES["kontrol"], 0.62), 9.3, 15.92, 180 + 180)
    scene.put(f.sideboard(1.5, TONES["gorusme"], 0.62), 13.5, 15.92, 0)
    # Pazarlama
    scene.put(f.photo_set(), 22.95, 11.35, 180)
    scene.put(f.tripod_camera(), 22.85, 13.35, 0 + 180)
    scene.put(f.softbox(), 22.05, 12.55, 235)
    scene.put(f.sideboard(2.2, TONES["pazarlama"], 0.62), 23.72, 14.9, 90)
    scene.put(f.megaphone(), 23.7, 14.4, 30, y=0.627)
    scene.put(f.book_stack(), 23.72, 15.4, 20, y=0.627)
    scene.put(f.tree("#dca23c", 1.6), 15.95, 15.7, 0)
    scene.put(f.snake_plant("#24414a"), 22.35, 15.75, 0)
    # Ortak alan
    scene.put(f.kitchen_counter(2.2), 0.30, 8.05, 270, group="ic")
    scene.put(f.fridge(), 0.34, 9.62, 270)
    scene.put(f.meeting_table(0.9, 3.0, "mese", "kafe"), 4.1, 8.0, 90)
    for x in (3.35, 4.85):
        scene.put(f.pendant("#cc6b4b"), x, 8.0, 0, y=1.72)
    scene.put(f.small_plant("#24414a"), 4.1, 8.0, 0, y=f.TOP)
    scene.put(f.planter(1.9), 6.55, 8.0, 90)
    scene.put(f.rug(4.5, 2.5, "#dcd3bf", "#5f8a86", "salon"), 10.4, 8.0)
    scene.put(f.sofa(), 10.4, 7.25, 0)
    scene.put(f.coffee_table(), 10.4, 8.35, 0)
    scene.put(f.armchair("#cc6b4b"), 8.75, 8.25, 78)
    scene.put(f.armchair("#dca23c"), 12.05, 8.25, -78)
    scene.put(f.floor_lamp(), 8.75, 7.2, -20)
    scene.put(f.monstera("#24414a"), 12.2, 7.15, 0)
    scene.put(f.bar_island(), 16.6, 8.0, 0)
    for i, tone in enumerate(("#cc6b4b", "#dca23c", "#cc6b4b", "#dca23c")):
        scene.put(f.bar_stool(tone), 15.6 + i * 0.67, 8.72, i * 31)
    for x in (15.7, 16.6, 17.5):
        scene.put(f.pendant("#24414a", 0.19), x, 8.0, 0, y=1.74)
    scene.put(f.planter(1.6), 21.2, 8.0, 90)
    scene.put(f.tree("#cdc8bd", 1.9), 23.2, 6.5, 55)
    scene.put(f.snake_plant("#cc6b4b"), 23.45, 9.75, 0)
    mat = Model("paspas", detail=0.6)
    mat.slab(rounded_rect(1.0, 1.5, 0.03), 0.014, (0, 0, 0), "#33474d", "hali", bevel=0.004)
    scene.put(mat, 23.3, 8.0)
    # Duvar tabloları
    scene.put(f.clock(), 0.0, 7.0 + 2.4, 270, y=2.2, group="b")
    scene.put(f.art(1), 0.02, 0.85, 270, y=1.68, group="b")
    scene.put(f.art(2), 0.02, 5.0, 270, y=1.68, group="b")
    scene.put(f.art(0, 1.2, 0.8), 0.02, 11.0 - 0.1, 270, y=1.75, group="b")
    scene.put(f.art(3, 0.8, 0.8), 21.5, 0.02, 180, y=1.85, group="k")
    for i, z in enumerate((5.1, 10.9, 15.5)):
        scene.put(f.art(i, 0.62, 0.82), W - 0.02, z, 90, y=1.65, group="d")
    for x, kind in ((6.1, 2), (11.2 - 0.45, 1), (15.0, 3), (16.2, 0), (22.9, 2)):
        scene.put(f.art(kind, 0.6, 0.8), x, D - 0.02, 0, y=1.65, group="g")
    for x in (1.9, 6.55, 16.9):
        scene.put(f.radiator(), x, 0.07, 180, group="k")


# Akşam ışıkları: (tür, x, y, z, güç)
def lamps():
    lights = []
    for x in (3.35, 4.85):
        lights.append(("nokta", x, 1.70, 8.0, 34))
    for x in (15.7, 16.6, 17.5):
        lights.append(("nokta", x, 1.72, 8.0, 22))
    for x in (9.25, 13.3):
        lights.append(("cizgi", x, 1.80, 13.25, 70))
    lights += [("nokta", 9.13, 1.46, 7.33, 26), ("nokta", 14.75, 1.46, 2.46, 30), ("nokta", 12.45, 1.15, 2.9, 12)]
    # Tavan aydınlatması: gövdesi görünmeyen yumuşak alan ışıkları
    for x, z, w, d, power in ((2.9, 2.9, 2.4, 1.6, 70), (7.85, 2.9, 3.6, 1.6, 95), (19.3, 2.9, 2.6, 1.6, 75), (22.75, 3.3, 1.0, 1.0, 28), (3.8, 13.3, 2.4, 1.6, 75), (19.35, 13.3, 3.6, 1.6, 95),
                              (13.3, 3.6, 1.8, 1.4, 40), (22.9, 11.6, 1.2, 1.0, 45), (21.4, 8.0, 1.6, 1.2, 34), (10.4, 8.0, 2.0, 1.2, 34)):
        lights.append(("alan", x, 2.55, z, power, w, d))
    return lights


def build():
    scene = Scene()
    floors(scene)
    shell(scene)
    ground(scene)
    rooms(scene)
    return scene
