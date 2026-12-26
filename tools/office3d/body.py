"""Karakter gövdesi. Her parça bir uzaklık fonksiyonudur, yüzeyi Blender'ın OpenVDB modülü çıkarır.

Karakter -y yönüne bakar, sol tarafı +x yönündedir. Birim metredir.
"""
import math

import numpy as np
import openvdb

V = np.array
ARM_DIR = V([0.766, 0.0, -0.643])
SHOULDER, UPPER, FORE = V([0.150, 0.008, 1.150]), 0.235, 0.215
ELBOW = SHOULDER + ARM_DIR * UPPER
WRIST = ELBOW + ARM_DIR * FORE
HIP, KNEE, ANKLE = V([0.082, 0.0, 0.780]), V([0.086, -0.004, 0.430]), V([0.088, 0.012, 0.078])
PALM = V([-0.643, 0.0, -0.766])  # Sol avucun baktığı yön


def mirror(p):
    """Sağ tarafı sola taşır, böylece tek taraf tanımlanır."""
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return q


def ellipsoid(p, center, radii):
    q = p - V(center)
    r = V(radii)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -min(radii))


def cone(p, a, b, ra, rb):
    """İki ucu farklı yarıçaplı kapsül."""
    a, b = V(a, float), V(b, float)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def rounded_box(p, center, half, r):
    q = np.abs(p - V(center)) - (V(half) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - r


def union(a, b, k=0.0):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def cut(a, b, k=0.0):
    """a içinden b çıkarılır."""
    return -union(-a, b, k)


def both(a, b, k=0.0):
    return -union(-a, -b, k)


def smooth(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def surface(field, low, high, voxel):
    """Uzaklık alanından ağ çıkarır: noktalar ve yüzler."""
    low, high = V(low, float), V(high, float)
    axes = [np.arange(low[i], high[i] + voxel, voxel) for i in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)
    band = 3 * voxel
    values = np.clip(field(grid.reshape(-1, 3)).reshape(grid.shape[:3]), -band, band).astype(np.float32)
    # Kenar her zaman dışarıda kalır, yüzey kapanır.
    for axis in range(3):
        index = [slice(None)] * 3
        for side in (0, -1):
            index[axis] = side
            values[tuple(index)] = np.maximum(values[tuple(index)], voxel * 0.5)
    vdb = openvdb.FloatGrid(band)
    vdb.copyFromArray(values)
    points, triangles, quads = vdb.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    points = points * voxel + low
    # OpenVDB yüzleri ters sarar.
    faces = [tuple(int(i) for i in f[::-1]) for f in quads] + [tuple(int(i) for i in f[::-1]) for f in triangles]
    return points, faces


def march(field, x, z, start=-0.4):
    """Yüzün ön yüzeyindeki y değeri."""
    y = np.linspace(start, 0.1, 1500)
    p = np.stack([np.full_like(y, x), y, np.full_like(y, z)], axis=-1)
    inside = np.nonzero(field(p) < 0)[0]
    return float(y[inside[0]]) if len(inside) else 0.0


# Baş


def head(p):
    q = mirror(p)
    d = ellipsoid(p, (0, 0.012, 1.458), (0.146, 0.152, 0.148))
    d = union(d, ellipsoid(p, (0, -0.022, 1.374), (0.108, 0.114, 0.100)), 0.09)
    d = union(d, ellipsoid(q, (0.058, -0.090, 1.372), (0.045, 0.040, 0.040)), 0.05)  # Yanak
    d = cut(d, ellipsoid(q, (0.054, -0.176, 1.424), (0.036, 0.030, 0.030)), 0.03)  # Göz çukuru
    d = union(d, ellipsoid(p, (0, -0.150, 1.385), (0.017, 0.022, 0.017)), 0.018)  # Burun
    d = union(d, ellipsoid(p, (0, -0.138, 1.408), (0.010, 0.014, 0.028)), 0.02)
    ear = ellipsoid(q, (0.149, 0.016, 1.408), (0.015, 0.027, 0.036))
    ear = cut(ear, ellipsoid(q, (0.166, 0.006, 1.410), (0.012, 0.015, 0.022)), 0.008)
    d = union(d, ear, 0.012)
    return union(d, cone(p, (0, 0.022, 1.15), (0, 0.018, 1.33), 0.054, 0.052), 0.03)


def hand(p):
    q = mirror(p)
    side = V([0.0, -1.0, 0.0])
    s = q - WRIST
    along, across, thick = s @ ARM_DIR, s @ side, s @ PALM
    local = np.stack([along, across, thick], axis=-1)
    d = rounded_box(local, (0.040, 0.0, 0.0), (0.040, 0.034, 0.017), 0.016)
    d = union(d, cone(local, (-0.04, 0, 0), (0.01, 0, 0), 0.027, 0.024), 0.02)
    for i, (y, length) in enumerate(((0.026, 0.118), (0.009, 0.128), (-0.009, 0.122), (-0.026, 0.108))):
        d = union(d, cone(local, (0.066, y * 0.95, 0.0), (length - 0.012, y * 1.02, 0.012), 0.0112, 0.0095), 0.009)
    return union(d, cone(local, (0.022, 0.028, 0.004), (0.066, 0.056, 0.014), 0.0135, 0.0105), 0.014)


# Gövde ölçüleri: omuz, göğüs derinliği, bel, kalça, kol kalınlığı
BUILDS = {
    "ince": dict(shoulder=0.150, chest=0.096, waist=0.122, belly=0.090, hip=0.132, arm=0.92),
    "orta": dict(shoulder=0.164, chest=0.104, waist=0.138, belly=0.099, hip=0.138, arm=1.0),
    "genis": dict(shoulder=0.182, chest=0.114, waist=0.156, belly=0.112, hip=0.146, arm=1.13),
    "dolgun": dict(shoulder=0.170, chest=0.114, waist=0.166, belly=0.132, hip=0.158, arm=1.08),
    "kadin": dict(shoulder=0.146, chest=0.100, waist=0.114, belly=0.086, hip=0.146, arm=0.86),
    "kadin-dolgun": dict(shoulder=0.156, chest=0.112, waist=0.142, belly=0.108, hip=0.164, arm=1.0),
}


def torso(p, b):
    d = ellipsoid(p, (0, 0.010, 1.075), (b["shoulder"], b["chest"], 0.128))
    d = union(d, ellipsoid(p, (0, 0.004, 0.930), (b["waist"], b["belly"], 0.150)), 0.10)
    d = union(d, ellipsoid(p, (0, 0.006, 0.815), (b["hip"], b["belly"] + 0.012, 0.085)), 0.08)
    # Boyun kökü omuzlara doğru iner.
    return union(d, cone(p, (0, 0.018, 1.13), (0, 0.020, 1.195), 0.080, 0.058), 0.06)


def arms(p, b, end, r=(0.056, 0.047, 0.040), cuff=0.0):
    q = mirror(p)
    k = b["arm"]
    a = V([min(b["shoulder"] - 0.012, 0.166), SHOULDER[1], SHOULDER[2] - 0.004])
    d = cone(q, a, ELBOW, r[0] * k, r[1] * k)
    d = union(d, cone(q, ELBOW, WRIST, r[1] * k, r[2] * k), 0.02)
    along = (q - SHOULDER) @ ARM_DIR
    if cuff:
        ring = cone(q, SHOULDER + ARM_DIR * (end - 0.022), SHOULDER + ARM_DIR * (end - 0.004), r[2] * k + cuff, r[2] * k + cuff)
        d = union(d, ring, 0.006)
    return both(d, along - end, 0.004)


def shirt(p, b, sleeve=0.445, hem=0.785, puff=0.0, cuff=0.004, top=1.205):
    d = union(torso(p, b), arms(p, b, sleeve, (0.056 + puff, 0.048 + puff, 0.041 + puff * 0.8), cuff), 0.055) - 0.004 - puff * 0.6
    d = both(d, hem - p[..., 2], 0.006)
    return both(d, p[..., 2] - top, 0.006)


def inner_shirt(p, b):
    """Ceketin altındaki gömlek. Yalnızca önde, boyunda ve bilekte görünen kısmı modellenir, dikişlerden taşmaz."""
    q = mirror(p)
    front = np.maximum(q[..., 0] - 0.088, p[..., 1] + 0.01)
    wrist = 0.392 - (q - SHOULDER) @ ARM_DIR
    region = np.minimum(np.minimum(front, 1.135 - p[..., 2]), wrist)
    return both(shirt(p, b, hem=0.80, cuff=0.006), region, 0.003)


def band(p, b, low, high, thick):
    """Bel lastiği veya kemer."""
    d = torso(p, b) - thick
    return both(d, np.abs(p[..., 2] - (low + high) / 2) - (high - low) / 2, 0.006)


def jacket(p, b, opening=0.062, lapel=True, hem=0.745, sleeve=0.435, button=0.93):
    """Önü açık ceket. Yaka, açıklığın kenarında kabarır."""
    q = mirror(p)
    z = p[..., 2]
    # Kolsuz yelekte kol ağzı omuzda biter.
    body = torso(p, b) if sleeve < 0.05 else union(torso(p, b), arms(p, b, sleeve, (0.060, 0.052, 0.046), 0.0), 0.055)
    # Açıklık yakada geniş, düğmede dar, etekte yeniden açılır.
    width = np.where(z > button, opening * smooth(z, button, 1.17) ** 0.9 + 0.003, 0.003 + 0.05 * smooth(button - z, 0.0, 0.22))
    edge = q[..., 0] - width
    if lapel == "yaka":
        # Devrik yaka: açıklığın kenarında ikinci kat, üstte bir çentik.
        wide = 0.014 + 0.030 * smooth(z, button, 1.10)
        notch = np.maximum(np.abs(z - 1.128 - (edge - 0.02) * 0.5) - 0.005, 0.022 - edge)
        strip = np.maximum(np.maximum(edge - wide, -edge), np.maximum(button + 0.004 - z, p[..., 1] - 0.03))
        return both(both(body - 0.0215, np.maximum(strip, -notch), 0.003), z - 1.206, 0.004)
    # Açıklık yalnızca ön yarıdadır.
    d = cut(body - 0.013, np.maximum(edge, p[..., 1] - 0.012), 0.004)
    d = both(d, hem - z, 0.006)
    return both(d, z - 1.212, 0.006)


def collar_ring(p, r=0.062, thick=0.012, z=1.200, tilt=0.22, height=0.0):
    """Boyun çevresindeki bisiklet yaka veya boğazlı yaka."""
    q = p - V([0, 0.020, z])
    level = q[..., 2] - q[..., 1] * tilt
    radial = np.linalg.norm(q[..., :2] * V([1.0, 1.02]), axis=-1) - r
    return np.linalg.norm(np.stack([radial, np.maximum(np.abs(level) - height, 0)], axis=-1), axis=-1) - thick


def shirt_collar(p, b):
    """Gömlek yakası: önde göğse yatan iki sivri uç."""
    x, z = mirror(p)[..., 0], p[..., 2]
    stand = collar_ring(p, 0.060, 0.0065, 1.206, 0.26, 0.014)
    low = 1.146 + 0.95 * np.abs(x - 0.040)
    flap = np.maximum(np.maximum(0.005 - x + 0.35 * (1.205 - z), low - z), np.maximum(z - 1.214, p[..., 1] - 0.005))
    return union(stand, both(torso(p, b) - 0.017, flap, 0.004), 0.006)


def hood(p):
    """Sırta düşen kapüşon."""
    q = mirror(p)
    d = cone(q, (0.020, 0.105, 1.165), (0.078, 0.030, 1.190), 0.044, 0.028)
    d = union(d, ellipsoid(p, (0, 0.112, 1.130), (0.085, 0.036, 0.062)), 0.03)
    d = union(d, cone(q, (0.078, 0.030, 1.190), (0.036, -0.058, 1.165), 0.026, 0.016), 0.02)
    return d


def trousers(p, b, hem=0.092, width=1.0, flare=0.0, top=0.838):
    q = mirror(p)
    k = b["hip"] / 0.140
    d = both(torso(p, b) - 0.0015, p[..., 2] - top, 0.004)
    leg = cone(q, HIP + V([0.0, 0.004, -0.02]), KNEE, 0.080 * k * width, 0.058 * width)
    leg = union(leg, cone(q, KNEE, ANKLE, 0.057 * width, (0.046 + flare) * width), 0.03)
    # Bacak arası: iki paça birbirine karışmaz.
    leg = np.maximum(leg, 0.004 - q[..., 0])
    d = union(d, leg, 0.045)
    d = np.where(p[..., 2] < 0.70, np.maximum(d, 0.003 - q[..., 0]), d)
    return both(d, hem - p[..., 2], 0.005)


def shoe(p, part, boot=False):
    q = mirror(p)
    x = q[..., 0] - ANKLE[0] - 0.004
    y, z = q[..., 1], q[..., 2]
    toe = smooth(-y, -0.02, 0.13)
    s = np.stack([x, y, z], axis=-1)
    d = rounded_box(s, (0, -0.038, 0.042), (0.043, 0.112, 0.042), 0.030)
    # Buruna doğru alçalır.
    d = both(d, z - (0.092 - 0.036 * toe), 0.022)
    d = union(d, cone(s, (0, 0.022, 0.06), (0, 0.020, 0.150 if boot else 0.105), 0.046, 0.046 if boot else 0.043), 0.022)
    if part == "taban":
        d = rounded_box(s, (0, -0.039, 0.016), (0.0475, 0.118, 0.018), 0.014)
        return union(both(d, -z, 0.002), d + 0.003, 0)
    return np.maximum(d, 0.018 - z)


# Saç. Hepsi kafatasının dışına oturan bir kabuktan türetilir.


def skull(p, grow):
    return ellipsoid(p, (0, 0.016, 1.462), (0.146 + grow, 0.152 + grow, 0.148 + grow))


def strands(p, amount, count, crown=(0.0, 0.03), twist=0.0):
    """Tepeden aşağı inen tutamlar."""
    x, y = p[..., 0] - crown[0], p[..., 1] - crown[1]
    angle = np.arctan2(y, x) + twist * (1.62 - p[..., 2])
    fade = smooth(np.hypot(x, y), 0.015, 0.07)
    return amount * fade * (np.abs(np.sin(angle * count / 2)) ** 0.7 - 0.6)


def hairline(p, front=1.505, side=1.40, back=1.33, soften=0.02):
    """Saçın başladığı yükseklik: alında yüksek, ensede alçak."""
    y = p[..., 1]
    t = smooth(y, -0.105, -0.045)
    u = smooth(y, 0.02, 0.10)
    x = np.abs(p[..., 0])
    temple = 0.020 * smooth(x, 0.06, 0.12) * (1 - t)
    return (front - temple) * (1 - t) + (side * (1 - u) + back * u) * t


def cap(p, grow, line, amount=0.004, count=34, crown=(0.0, 0.03), twist=0.0):
    d = skull(p, grow) + strands(p, amount, count, crown, twist)
    d = both(d, line - p[..., 2], 0.014)
    # Yüzün önüne taşmaz.
    return d


def hair(style, p):
    q = mirror(p)
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    if style == "kisa":
        d = cap(p, 0.012, hairline(p, 1.512, 1.412, 1.345), 0.003, 40)
        top = ellipsoid(p, (0.0, 0.000, 1.585), (0.112, 0.132, 0.050)) + strands(p, 0.006, 24, (0.03, 0.07))
        return both(union(d, top, 0.04), skull(p, 0.040), 0.02)
    if style == "yandan":
        d = cap(p, 0.014, hairline(p, 1.508, 1.405, 1.335), 0.003, 40)
        # Ayrımdan karşı tarafa doğru yatan tutamlar.
        flow = 0.0045 * np.sin((y * 0.9 + 0.35 * x) * 120) * smooth(z, 1.50, 1.57)
        sweep = ellipsoid(p, (0.022, -0.018, 1.580), (0.126, 0.130, 0.056)) + flow
        return both(union(d, sweep, 0.04), skull(p, 0.036), 0.02) + 0.006 * np.exp(-(((x + 0.070) / 0.007) ** 2)) * smooth(-y, -0.06, 0.0)
    if style == "geri":
        d = cap(p, 0.016, hairline(p, 1.520, 1.408, 1.330), 0.0, 30)
        groove = 0.0035 * np.sin(x * 210) * smooth(z, 1.46, 1.55)
        return union(d, ellipsoid(p, (0, 0.000, 1.585), (0.112, 0.140, 0.044)), 0.03) + groove
    if style == "asker":
        return cap(p, 0.006, hairline(p, 1.520, 1.425, 1.365), 0.0)
    if style == "kivircik":
        d = cap(p, 0.016, hairline(p, 1.508, 1.415, 1.340), 0.0)
        rng = np.random.default_rng(4)
        for i in range(95):
            a, h = i * 2.399, 1 - (i + 0.5) / 95 * 1.05
            r = math.sqrt(max(0, 1 - h * h))
            c = V([0.146 * r * math.cos(a), 0.016 + 0.150 * r * math.sin(a), 1.470 + 0.146 * h])
            if c[2] < 1.40 or (c[1] < -0.07 and c[2] < 1.53):
                continue
            d = union(d, np.linalg.norm(p - c * V([1, 1, 1]) - rng.normal(0, 0.004, 3), axis=-1) - rng.uniform(0.024, 0.034), 0.008)
        return d
    if style == "afro":
        d = ellipsoid(p, (0, 0.038, 1.505), (0.212, 0.196, 0.186))
        bumps = 0.006 * np.sin(x * 95 + 2 * np.sin(z * 60)) * np.sin(y * 95 + 1) * np.sin(z * 95)
        d = d + bumps
        face = ellipsoid(p, (0, -0.150, 1.405), (0.124, 0.150, 0.118))
        return both(cut(d, face, 0.02), 1.335 - z, 0.03)
    if style == "kut":  # Çene hizasında küt
        d = skull(p, 0.024) + strands(p, 0.004, 44)
        drop = rounded_box(p, (0, 0.030, 1.400), (0.170, 0.138, 0.110), 0.075) + 0.0028 * np.sin(np.arctan2(y, x) * 30)
        d = union(d, drop, 0.04)
        face = rounded_box(p, (0, -0.170, 1.390), (0.108, 0.130, 0.118), 0.06)
        d = cut(d, face, 0.012)
        fringe = both(skull(p, 0.022) + strands(p, 0.004, 44), np.maximum(1.484 - z, y + 0.02), 0.01)
        return both(union(d, fringe, 0.012), 1.298 - z, 0.012)
    if style in ("uzun", "dalgali"):
        wave = 0.010 * np.sin(z * 62) * smooth(1.42 - z, 0, 0.1) if style == "dalgali" else 0.0
        d = skull(p, 0.022) + strands(p, 0.0045, 36, (0.02, 0.02))
        s = np.stack([x + wave * np.sign(x), y, z], axis=-1)
        back = rounded_box(s, (0, 0.092, 1.310), (0.150, 0.062, 0.190), 0.055) + 0.004 * np.sin(x * 130)
        d = union(d, back, 0.06)
        side = cone(np.stack([np.abs(s[..., 0]), y, z], axis=-1), (0.142, 0.010, 1.46), (0.140, 0.004, 1.22), 0.034, 0.026) + 0.003 * np.sin(y * 160)
        d = union(d, side, 0.03)
        face = rounded_box(p, (0, -0.180, 1.380), (0.112, 0.140, 0.132), 0.07)
        d = cut(d, face, 0.014)
        return both(d, 1.128 - z, 0.02)
    if style == "at-kuyrugu":
        d = cap(p, 0.015, hairline(p, 1.514, 1.408, 1.335), 0.0)
        d = d + 0.003 * np.sin(np.arctan2(z - 1.50, x) * 26) * smooth(y, -0.12, 0.02)
        tail = cone(p, (0, 0.170, 1.545), (0, 0.232, 1.470), 0.030, 0.044)
        tail = union(tail, cone(p, (0, 0.232, 1.470), (0, 0.212, 1.270), 0.044, 0.016), 0.03) + 0.003 * np.sin(x * 190)
        return union(d, tail, 0.012)
    if style == "topuz":
        d = cap(p, 0.015, hairline(p, 1.512, 1.410, 1.340), 0.0)
        d = d + 0.003 * np.sin(np.arctan2(y - 0.03, x) * 24) * smooth(z, 1.42, 1.50)
        bun = np.linalg.norm((p - V([0, 0.060, 1.655])) * V([1, 1, 1.12]), axis=-1) - 0.060
        bun = bun + 0.0045 * np.sin(np.arctan2(y - 0.06, x) * 5 + z * 90)
        return union(d, bun, 0.012)
    if style == "ense-topuzu":
        d = cap(p, 0.017, hairline(p, 1.510, 1.402, 1.335), 0.003, 40, (0.0, 0.05))
        bun = np.linalg.norm((p - V([0, 0.182, 1.400])) * V([1, 1.1, 1]), axis=-1) - 0.056
        return union(d, bun + 0.004 * np.sin(np.arctan2(z - 1.40, x) * 6), 0.014)
    if style == "daginik":
        d = cap(p, 0.018, hairline(p, 1.505, 1.392, 1.318), 0.005, 26, (0.02, 0.04), 4)
        rng = np.random.default_rng(12)
        for i in range(26):
            a = i * 2.399
            r = 0.02 + 0.0038 * i
            base = V([r * math.cos(a), 0.01 + r * math.sin(a), 1.600 - r * r * 2.4])
            lean = V([math.cos(a) * 0.052, math.sin(a) * 0.048 - 0.018, 0.018 - r * 0.20]) + rng.normal(0, 0.006, 3)
            d = union(d, cone(p, base, base + lean, 0.030, 0.012), 0.012)
        return d
    raise ValueError(style)


def headscarf(p):
    """Başörtüsü: yüz açık, kumaş boyunda toplanıp göğse iner."""
    z, y = p[..., 2], p[..., 1]
    d = union(skull(p, 0.026), ellipsoid(p, (0, 0.020, 1.415), (0.180, 0.140, 0.090)), 0.05)
    neck = cone(p, (0, 0.022, 1.400), (0, 0.016, 1.190), 0.128, 0.098)
    d = union(d, neck, 0.06)
    d = union(d, ellipsoid(p, (0, 0.004, 1.130), (0.150, 0.118, 0.080)), 0.05)
    folds = 0.0045 * np.sin((z * 1.0 + np.abs(p[..., 0]) * 0.65 + y * 0.2) * 115) * smooth(1.33 - z, 0, 0.06)
    d = d + folds
    face = ellipsoid(p, (0, -0.160, 1.412), (0.104, 0.120, 0.116))
    return cut(d, face, 0.010)


def beanie(p):
    d = skull(p, 0.022)
    d = union(d, ellipsoid(p, (0, 0.050, 1.590), (0.105, 0.110, 0.062)), 0.05)
    d = both(d, 1.500 - z_line(p) - p[..., 2], 0.006)
    return d + 0.0022 * np.sin(np.arctan2(p[..., 1] - 0.016, p[..., 0]) * 52)


def beanie_fold(p):
    d = np.abs(skull(p, 0.026)) - 0.011
    level = p[..., 2] - (1.512 - z_line(p))
    return both(d, np.abs(level) - 0.026, 0.010) + 0.0022 * np.sin(np.arctan2(p[..., 1] - 0.016, p[..., 0]) * 52)


def z_line(p):
    """Bere kenarı arkada alçalır."""
    return 0.055 * smooth(p[..., 1], -0.10, 0.12)


def beard(p, length):
    """Sakal çeneyi sarar, ağız çevresi açık kalır."""
    q = mirror(p)
    front = smooth(-p[..., 1], -0.01, 0.09)
    grow = 0.0025 + 0.0055 * front + 0.028 * length * smooth(1.36 - p[..., 2], 0, 0.08) * front
    d = head(p) - grow
    line = 1.330 + 0.082 * smooth(np.abs(p[..., 0]), 0.050, 0.138) + 0.050 * smooth(np.abs(p[..., 0]), 0.118, 0.140)
    d = both(d, p[..., 2] - line, 0.010)
    d = both(d, 1.262 - 0.035 * length - p[..., 2], 0.014)
    d = both(d, p[..., 1] - 0.020, 0.014)
    brush = cone(q, (0.004, -0.150, 1.3665), (0.046, -0.130, 1.350), 0.0085, 0.0075)
    brush = union(brush, cone(q, (0.046, -0.130, 1.350), (0.050, -0.122, 1.325), 0.0075, 0.010), 0.006)
    return union(d, brush, 0.012)


def moustache(p):
    q = mirror(p)
    return cone(q, (0.005, -0.151, 1.366), (0.040, -0.136, 1.354), 0.0095, 0.004)
