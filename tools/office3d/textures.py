"""Döşenebilir özgün dokular. Hepsi sayısal gürültüden üretilir, dışarıdan görsel alınmaz."""
import bpy
import numpy as np


def noise(shape, cells, rng, octaves=1):
    """Kenarları birleşen yumuşak gürültü, 0 ile 1 arası."""
    total, weight = np.zeros(shape), 0.0
    for o in range(octaves):
        cy, cx = cells[0] * 2**o, cells[1] * 2**o
        grid = rng.random((cy, cx))
        y = np.arange(shape[0]) * cy / shape[0]
        x = np.arange(shape[1]) * cx / shape[1]
        y0, x0 = y.astype(int), x.astype(int)
        fy, fx = y - y0, x - x0
        fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
        a = grid[y0 % cy][:, x0 % cx]
        b = grid[y0 % cy][:, (x0 + 1) % cx]
        c = grid[(y0 + 1) % cy][:, x0 % cx]
        d = grid[(y0 + 1) % cy][:, (x0 + 1) % cx]
        total += ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) / 2**o
        weight += 1 / 2**o
    return total / weight


def mix(low, high, t):
    t = np.clip(t, 0, 1)[..., None]
    return np.array(low) / 255 * (1 - t) + np.array(high) / 255 * t


def grain(size, rng, low, high, stretch=44):
    """x yönünde uzayan ahşap damarı."""
    warp = noise((size, size), (5, 2), rng, 2)
    bands = noise((size, size), (stretch, 2), rng, 3)
    fine = noise((size, size), (size // 4, 6), rng, 1)
    rings = 0.5 + 0.5 * np.sin((np.arange(size)[:, None] / size * 9 + warp * 3.2) * 2 * np.pi)
    value = 0.50 * bands + 0.24 * rings + 0.26 * fine
    return mix(low, high, (value - 0.22) / 0.56)


def planks(size, rng):
    """Zemin parkesi: 2 m karede sekiz sıra."""
    rows = 8
    image = np.zeros((size, size, 3))
    h = size // rows
    source = [grain(size, rng, (168, 122, 78), (214, 172, 122)) for _ in range(3)]
    for row in range(rows):
        offset = int(rng.random() * size)
        cuts = sorted({0, int(size * (0.42 + rng.random() * 0.16))})
        for i, start in enumerate(cuts):
            end = cuts[i + 1] if i + 1 < len(cuts) else size
            src = source[rng.integers(3)]
            y0 = int(rng.integers(0, size - h))
            piece = np.roll(src, int(rng.integers(size)), axis=1)[y0 : y0 + h, start:end] * (0.90 + rng.random() * 0.17)
            piece = piece * np.array([1.0, 0.985 + rng.random() * 0.03, 0.95 + rng.random() * 0.08])
            edge = np.ones((h, end - start, 1))
            edge[:2] *= 0.62
            edge[:, :2] *= 0.62
            image[row * h : (row + 1) * h, start:end] = piece * edge
        image[row * h : (row + 1) * h] = np.roll(image[row * h : (row + 1) * h], offset, axis=1)
    return image


def terrazzo(size, rng):
    base = mix((226, 221, 210), (238, 234, 225), noise((size, size), (24, 24), rng, 3))
    colors = np.array([(203, 172, 150), (176, 188, 186), (214, 200, 172), (170, 168, 160), (250, 248, 242), (192, 198, 186)]) / 255
    yy, xx = np.mgrid[0:size, 0:size]
    for _ in range(int(size * size / 420)):
        cy, cx = rng.random(2) * size
        r = rng.uniform(1.2, 4.6) * size / 512
        angle, squeeze = rng.random() * np.pi, rng.uniform(0.45, 0.95)
        span = int(r + 2)
        ys = np.arange(int(cy) - span, int(cy) + span + 1)
        xs = np.arange(int(cx) - span, int(cx) + span + 1)
        dy, dx = np.meshgrid(ys - cy, xs - cx, indexing="ij")
        u, v = dx * np.cos(angle) + dy * np.sin(angle), (-dx * np.sin(angle) + dy * np.cos(angle)) / squeeze
        # Köşeli taş parçası: üç düzlemin kesişimi
        d = np.maximum.reduce([np.abs(u) + np.abs(v) * 0.35, np.abs(v) + np.abs(u) * 0.35]) - r
        cover = np.clip(0.5 - d, 0, 1)[..., None] * 0.85
        iy, ix = np.ix_(ys % size, xs % size)
        base[iy, ix] = base[iy, ix] * (1 - cover) + colors[rng.integers(len(colors))] * cover
    return base


def weave(size, rng, threads, low):
    """Kumaş dokusu. Renk köşe renginden gelir, doku yalnızca açıklık taşır."""
    t = np.arange(size) * threads / size * np.pi
    warp, weft = np.sin(t)[None, :] ** 2, np.sin(t)[:, None] ** 2
    check = ((np.arange(size) * threads // size)[None, :] + (np.arange(size) * threads // size)[:, None]) % 2
    value = np.where(check, warp, weft) * 0.7 + noise((size, size), (threads, threads), rng, 2) * 0.3
    value = low + (1 - low) * value
    return np.repeat(value[..., None], 3, axis=2)


def carpet(size, rng):
    value = 0.72 + 0.28 * noise((size, size), (size // 3, size // 3), rng, 1) * (0.75 + 0.25 * noise((size, size), (14, 14), rng, 3))
    return np.repeat(value[..., None], 3, axis=2)


def build(folder):
    rng = np.random.default_rng(9)
    images = {
        "mese": grain(512, rng, (190, 146, 98), (226, 190, 142)),
        "ceviz": grain(512, rng, (82, 50, 32), (134, 88, 58)),
        "parke": planks(1024, rng),
        "terrazzo": terrazzo(1024, rng),
        "kumas": weave(256, rng, 48, 0.74),
        "hali": carpet(512, rng),
    }
    for name, pixels in images.items():
        h, w = pixels.shape[:2]
        image = bpy.data.images.new(name, w, h)
        image.pixels.foreach_set(np.concatenate([np.clip(pixels, 0, 1), np.ones((h, w, 1))], axis=2).astype(np.float32).ravel())
        image.filepath_raw = str(folder / f"{name}.webp")
        image.file_format = "WEBP"
        image.save(quality=88)
    return {name: str(folder / f"{name}.webp") for name in images}
