"""AI Office mobilyaları. Her işlev bir Model döndürür. Masa birimlerinde oturan kişi başlangıç noktasındadır ve -y yönüne bakar."""
import math

from kit import Model, rounded_rect, shade

INK, WALL, TEAL = "#1b2b30", "#24414a", "#0b5a66"
CREAM, STONE, PAPER = "#f4efe5", "#cdc8bd", "#fbfaf6"
BRASS, STEEL, DARK = "#b8924c", "#9aa3a6", "#23292c"
LEAF, LEAF2, LEAF3 = "#4f7d4a", "#6b9a55", "#2f5d43"
SOIL = "#4a3527"
TONES = {
    "yazilim": "#2f7f91", "tasarim": "#cc6b4b", "pazarlama": "#dca23c", "yonetim": "#4f8062",
    "mudur": "#8a4038", "kontrol": "#70569a", "gorusme": "#41689f", "ortak": "#6f8f8c",
}
WHITE = "#ffffff"
TOP = 0.74  # Masa üst yüzü


def desk(width=1.5, depth=0.75):
    m = Model("masa")
    y = -(0.40 + depth / 2)
    m.box((width - 0.03, depth - 0.02, 0.032), (0, y, TOP - 0.016), WHITE, "mese", bevel=0.008, seg=3)
    # Metal çerçeve ve eğimli ayaklar
    for x in (-width / 2 + 0.12, width / 2 - 0.12):
        m.box((0.045, depth - 0.12, 0.03), (x, y, TOP - 0.05), DARK, bevel=0.006)
        for side in (-1, 1):
            m.tube([(x, y + side * (depth / 2 - 0.09), TOP - 0.05), (x, y + side * (depth / 2 - 0.04), 0.012)], 0.018, DARK, seg=10, steps=1)
            m.cyl(0.026, 0.014, (x, y + side * (depth / 2 - 0.04), 0), DARK, seg=14)
    m.box((width - 0.24, 0.03, 0.03), (0, y - depth / 2 + 0.12, TOP - 0.05), DARK)
    # Kablo oluğu
    m.box((width * 0.55, 0.11, 0.07), (0, y - depth / 2 + 0.14, TOP - 0.1), DARK, bevel=0.012)
    m.cyl(0.032, 0.006, (width * 0.36, y - depth / 2 + 0.09, TOP - 0.001), DARK, seg=18)
    return m


def divider(width, tone):
    """Karşılıklı masaların arasındaki keçe panel."""
    m = Model(f"panel-{tone}")
    m.box((width, 0.028, 0.36), (0, 0, TOP + 0.16), tone, "kumas", bevel=0.012, seg=3)
    for x in (-width / 2 + 0.3, width / 2 - 0.3):
        m.box((0.05, 0.05, 0.07), (x, 0, TOP + 0.005), DARK, bevel=0.008)
    return m


def drawers(tone):
    m = Model(f"keson-{tone}", detail=0.7)
    m.box((0.38, 0.5, 0.5), (0, 0, 0.30), CREAM, bevel=0.012, seg=3)
    for i, h in enumerate((0.13, 0.13, 0.2)):
        z = 0.53 - sum((0.13, 0.13, 0.2)[:i]) - h / 2 - i * 0.008
        m.box((0.355, 0.016, h - 0.008), (0, 0.255, z), tone if i == 0 else CREAM, bevel=0.005)
        m.box((0.12, 0.014, 0.012), (0, 0.268, z + h / 2 - 0.03), DARK, bevel=0.004)
    for x in (-0.15, 0.15):
        for y in (-0.2, 0.2):
            m.ball(0.024, (x, y, 0.024), DARK, seg=10)
    m.cushion((0.36, 0.46, 0.05), (0, 0, 0.575), tone, r=0.022, puff=0.01, cuts=5)
    return m


def office_chair(tone):
    m = Model(f"sandalye-{tone}")
    # Beş kollu taban ve tekerlekler
    for i in range(5):
        a = math.tau * i / 5 + 0.3
        c, s = math.cos(a), math.sin(a)
        m.tube([(0.03 * c, 0.03 * s, 0.115), (0.15 * c, 0.15 * s, 0.10), (0.27 * c, 0.27 * s, 0.066)], 0.02, DARK, seg=8, steps=3, taper=0.65)
        with m.at(0.275 * c, 0.275 * s, 0.028, rz=math.degrees(a) + 50):
            for side in (-1, 1):
                m.cyl(0.028, 0.017, (side * 0.012 - 0.0085, 0, 0), INK, seg=14, rot=(0, 90, 0))
    m.cyl(0.036, 0.06, (0, 0, 0.09), DARK, seg=16)
    m.cyl(0.019, 0.26, (0, 0, 0.14), STEEL, "metal", seg=14)
    m.box((0.2, 0.22, 0.03), (0, 0.02, 0.405), DARK, bevel=0.01)
    # Oturak ve kavisli sırt
    m.cushion((0.49, 0.47, 0.085), (0, 0.0, 0.452), tone, r=0.04, puff=0.012, curve=0.012, cuts=7)
    m.tube([(0, 0.12, 0.40), (0, 0.27, 0.42), (0, 0.315, 0.56), (0, 0.31, 0.72)], 0.021, DARK, seg=8, steps=4)
    with m.at(0, 0.272, 0.80, rx=98):
        m.cushion((0.45, 0.50, 0.06), (0, 0, 0), tone, r=0.028, puff=0.012, curve=0.05, cuts=7, top=0.86)
    # Kolçaklar
    for side in (-1, 1):
        m.tube([(side * 0.17, 0.05, 0.415), (side * 0.275, 0.05, 0.43), (side * 0.285, 0.055, 0.60)], 0.014, DARK, seg=8, steps=4)
        m.box((0.05, 0.22, 0.026), (side * 0.285, 0.03, 0.622), DARK, bevel=0.011, seg=3)
    return m


def meeting_chair(tone):
    """Ahşap ayaklı kabuk sandalye."""
    m = Model(f"toplanti-sandalyesi-{tone}")
    for x in (-1, 1):
        for y in (-1, 1):
            m.tube([(x * 0.13, y * 0.12, 0.42), (x * 0.215, y * 0.215, 0.0)], 0.017, WHITE, "mese", seg=10, steps=1, taper=0.7)
    m.box((0.3, 0.05, 0.02), (0, 0.12, 0.415), DARK)
    m.box((0.3, 0.05, 0.02), (0, -0.12, 0.415), DARK)
    m.cushion((0.48, 0.46, 0.06), (0, 0, 0.452), tone, r=0.028, puff=0.01, curve=0.02, cuts=9)
    with m.at(0, 0.235, 0.66, rx=102):
        m.cushion((0.48, 0.40, 0.045), (0, 0, 0), tone, r=0.02, puff=0.006, curve=0.075, cuts=9, top=0.82)
    m.tube([(0, 0.2, 0.44), (0, 0.262, 0.50), (0, 0.268, 0.58)], 0.03, DARK, seg=8, steps=4)
    return m


def monitor(width=0.60, height=0.35, name="monitor"):
    """Ekran yüzü ayrı çizilir. Ağın ortası masadaki ayaktır, ekran +y yönüne bakar."""
    m = Model(name, detail=0.6)
    m.slab(rounded_rect(0.24, 0.17, 0.03), 0.012, (0, -0.02, 0), DARK, bevel=0.004)
    m.box((0.05, 0.022, 0.24), (0, -0.045, 0.12), DARK, bevel=0.008)
    m.box((width, 0.026, height), (0, -0.012, 0.13 + height / 2), DARK, bevel=0.009, seg=3)
    m.box((width * 0.5, 0.03, height * 0.5), (0, -0.032, 0.13 + height / 2), INK, bevel=0.014, seg=3)
    return m


def laptop():
    m = Model("dizustu", detail=0.6)
    m.box((0.33, 0.23, 0.014), (0, 0.115, 0.008), "#b9bfc1", bevel=0.005, seg=3)
    m.box((0.28, 0.1, 0.002), (0, 0.082, 0.0158), DARK, bevel=0.0008)
    m.box((0.1, 0.06, 0.0015), (0, 0.19, 0.0158), "#a4abad", bevel=0.0006)
    with m.at(0, 0.0, 0.014, rx=16):
        m.box((0.33, 0.01, 0.215), (0, -0.004, 0.107), "#b9bfc1", bevel=0.004, seg=3)
        m.box((0.32, 0.002, 0.205), (0, 0.0015, 0.108), INK, bevel=0.0008)
    return m


def keyboard(tone="#e9e6de"):
    m = Model(f"klavye-{tone}", detail=0.55)
    m.box((0.40, 0.135, 0.014), (0, 0, 0.007), shade(tone, -0.25), bevel=0.005, seg=2)
    for row in range(4):
        keys = 13 if row < 3 else 7
        for k in range(keys):
            span = 0.372 / 13
            w = span * (0.86 if keys == 13 else (5.7 if k == 3 else 1.0))
            x = -0.186 + span * (k + 0.5) if keys == 13 else [-0.172, -0.143, -0.114, 0, 0.114, 0.143, 0.172][k]
            m.box((w, 0.024, 0.007), (x, -0.043 + row * 0.0285, 0.0165), "#e07a4f" if (row, k) == (0, 0) else tone, bevel=0.002, seg=1)
    m.cushion((0.062, 0.105, 0.032), (-0.29, 0.005, 0.014), tone, "mat", r=0.015, puff=0.004, cuts=4)
    return m


def desk_mat(tone):
    m = Model(f"altlik-{tone}", detail=0.6)
    m.slab(rounded_rect(0.82, 0.32, 0.02), 0.004, (-0.06, 0, 0), tone, "kumas", bevel=0.0015, seg=1)
    return m


# Küçük eşyalar


def mug(color):
    m = Model(f"kupa-{color}", detail=0.4)
    m.lathe([(0, 0), (0.034, 0), (0.039, 0.006), (0.041, 0.09), (0.0395, 0.093), (0.036, 0.09), (0.035, 0.075), (0, 0.074)], color=color, seg=20)
    m.cyl(0.0345, 0.002, (0, 0, 0.0745), "#4b2e1e", seg=18, bevel=0.0005)
    m.tube([(0.038, 0, 0.075), (0.068, 0, 0.068), (0.068, 0, 0.034), (0.039, 0, 0.022)], 0.0062, color, seg=8, steps=5)
    return m


def notebook(color):
    m = Model(f"defter-{color}", detail=0.4)
    m.box((0.15, 0.21, 0.014), (0, 0, 0.008), color, bevel=0.003)
    m.box((0.145, 0.2, 0.010), (0.004, 0, 0.008), PAPER, bevel=0.001, seg=1)
    m.box((0.008, 0.212, 0.0155), (0.055, 0, 0.008), INK, bevel=0.001, seg=1)
    m.tube([(-0.03, -0.085, 0.021), (-0.012, 0.075, 0.021)], 0.0045, BRASS, "metal", seg=8, steps=1)
    return m


def papers():
    m = Model("kagitlar", detail=0.45)
    for i, (x, y, r) in enumerate(((0, 0, 4), (0.02, 0.012, -7), (-0.012, 0.02, 12))):
        m.box((0.21, 0.297, 0.002), (x, y, 0.0015 + i * 0.0022), PAPER, bevel=0.0004, seg=1, rot=(0, 0, r))
    with m.at(-0.012, 0.02, 0.0072, rz=12):
        for i in range(7):
            m.box((0.15 if i % 3 else 0.09, 0.006, 0.0006), (-0.0 if i % 3 else -0.03, 0.1 - i * 0.026, 0), "#9fb0b3", bevel=0, seg=1)
        m.box((0.07, 0.05, 0.0006), (0.04, -0.105, 0), "#e07a4f", bevel=0, seg=1)
    return m


def pen_cup(color):
    m = Model(f"kalemlik-{color}", detail=0.35)
    m.lathe([(0, 0), (0.038, 0), (0.04, 0.004), (0.04, 0.098), (0.036, 0.098), (0.036, 0.01), (0, 0.01)], color=color, seg=18)
    for i, c in enumerate(("#d9533a", "#e9b23f", "#2f7f91", INK, "#f3f0e8")):
        a = i * 1.27
        m.tube([(0.014 * math.cos(a), 0.014 * math.sin(a), 0.012), (0.032 * math.cos(a), 0.032 * math.sin(a), 0.15 + 0.012 * (i % 3))], 0.0042, c, seg=6, steps=1)
    return m


def desk_lamp(color):
    m = Model(f"masa-lambasi-{color}", detail=0.5)
    m.cyl(0.075, 0.016, (0, 0, 0), color, seg=24)
    m.tube([(0, 0, 0.01), (0, -0.05, 0.22)], 0.008, BRASS, "metal", seg=8, steps=1)
    m.tube([(0, -0.05, 0.22), (0, 0.13, 0.40)], 0.008, BRASS, "metal", seg=8, steps=1)
    m.ball(0.014, (0, -0.05, 0.22), color, seg=12)
    with m.at(0, 0.14, 0.395, rx=28):
        m.lathe([(0.012, 0.05), (0.03, 0.045), (0.075, -0.045), (0.071, -0.045), (0.027, 0.036), (0, 0.036)], color=color, seg=24)
        m.ball(0.026, (0, 0, -0.008), "#fff1cf", "isikli", seg=12)
    return m


def book(m, size, at, color, rot=(0, 0, 0)):
    """Kapağı ve sayfaları ayrı görünen kitap. size: kalınlık, derinlik, yükseklik."""
    t, d, h = size
    with m.at(*at, rx=rot[0], ry=rot[1], rz=rot[2]):
        m.box((t, d, h), (0, 0, h / 2), color, bevel=0.002, seg=1)
        m.box((t * 0.72, 0.004, h * 0.985), (0, d / 2 - 0.0005, h / 2), PAPER, bevel=0, seg=1)
        m.box((t * 0.72, d * 0.96, 0.002), (0, 0.002, h + 0.0002), PAPER, bevel=0, seg=1)
        if h > 0.2:
            m.box((t * 0.6, 0.0015, 0.018), (0, -d / 2 - 0.0004, h * 0.78), shade(color, 0.55), bevel=0, seg=1)


BOOKS = ["#a8432f", "#2f7f91", "#dca23c", "#24414a", "#e9e2d2", "#4f8062", "#70569a", "#cf8a6a", "#7d9aa0", "#c9b48a", "#353c40"]


def book_stack():
    m = Model("kitap-yigini", detail=0.45)
    z = 0
    for i, c in enumerate(("#24414a", "#dca23c", "#e9e2d2", "#a8432f")):
        h = (0.032, 0.022, 0.028, 0.02)[i]
        with m.at(0, 0, z, rz=(0, 9, -6, 14)[i]):
            m.box((0.23 - i * 0.012, 0.16 - i * 0.006, h), (0, 0, h / 2), c, bevel=0.002, seg=1)
            m.box((0.225 - i * 0.012, 0.004, h * 0.72), (0, 0.0795 - i * 0.003, h / 2), PAPER, bevel=0, seg=1)
        z += h + 0.0006
    return m


def headphones(color):
    m = Model(f"kulaklik-{color}", detail=0.4)
    with m.at(0, 0, 0.03, rx=0):
        m.tube([(-0.075, 0.0, 0.0), (-0.07, 0.07, 0.004), (0, 0.115, 0.006), (0.07, 0.07, 0.004), (0.075, 0, 0)], 0.009, color, seg=8, steps=6)
        for side in (-1, 1):
            m.cyl(0.036, 0.03, (side * 0.075 - 0.015, -0.01, 0.004), color, seg=18, bevel=0.008, rot=(0, 90, 0))
            m.cyl(0.031, 0.012, (side * 0.055 - 0.006, -0.01, 0.004), INK, seg=18, bevel=0.005, rot=(0, 90, 0))
    return m


def photo_frame():
    m = Model("cerceve", detail=0.35)
    with m.at(0, 0, 0.003, rx=-14):
        m.box((0.13, 0.014, 0.17), (0, 0, 0.085), WHITE, "ceviz", bevel=0.003)
        m.box((0.105, 0.003, 0.145), (0, 0.0075, 0.085), PAPER, bevel=0, seg=1)
        m.box((0.08, 0.002, 0.10), (0, 0.0098, 0.088), "#8fb6bd", bevel=0, seg=1)
        m.ball((0.018, 0.0015, 0.018), (0.012, 0.0108, 0.112), "#f1c56a", seg=10)
        m.box((0.08, 0.002, 0.035), (0, 0.0108, 0.056), "#4f8062", bevel=0, seg=1)
    return m


def bottle(color):
    m = Model(f"sise-{color}", detail=0.35)
    m.lathe([(0, 0), (0.032, 0), (0.035, 0.005), (0.035, 0.15), (0.026, 0.178), (0.018, 0.19), (0.018, 0.2), (0, 0.2)], color=color, seg=20)
    m.cyl(0.021, 0.03, (0, 0, 0.198), DARK, seg=16)
    return m


def tablet():
    m = Model("tablet", detail=0.4)
    m.box((0.19, 0.26, 0.009), (0, 0, 0.0045), DARK, bevel=0.004, seg=3)
    m.box((0.17, 0.235, 0.001), (0, 0, 0.0092), "#dfeaec", bevel=0, seg=1)
    for i, c in enumerate(("#70569a", "#9fb0b3", "#9fb0b3", "#4f8062")):
        m.box((0.13 if i % 2 == 0 else 0.1, 0.014, 0.0006), (-0.005 if i % 2 == 0 else -0.02, 0.085 - i * 0.034, 0.01), c, bevel=0, seg=1)
    return m


# Role özel küçük eşyalar


def duck():
    m = Model("ordek", detail=0.35)
    y = "#f4c22f"
    m.ball((0.034, 0.045, 0.028), (0, 0, 0.026), y, seg=18)
    m.ball((0.014, 0.018, 0.012), (0, 0.044, 0.04), y, seg=12, rot=(35, 0, 0))
    m.ball(0.023, (0, -0.024, 0.066), y, seg=16)
    m.ball((0.012, 0.014, 0.005), (0, -0.048, 0.062), "#e3702a", seg=12)
    for side in (-1, 1):
        m.ball(0.0035, (side * 0.0125, -0.0425, 0.072), INK, seg=8)
        m.ball((0.008, 0.026, 0.017), (side * 0.033, 0.006, 0.032), shade(y, -0.06), seg=12)
    return m


def calculator():
    m = Model("hesap-makinesi", detail=0.4)
    with m.at(rx=6):
        m.box((0.10, 0.15, 0.016), (0, 0, 0.012), "#e9e2d2", bevel=0.005)
        m.box((0.08, 0.03, 0.002), (0, 0.048 * -1, 0.0205), "#7f9b84", bevel=0.0005, seg=1)
        for r in range(4):
            for c in range(4):
                m.box((0.016, 0.017, 0.006), (-0.03 + c * 0.02, -0.018 + r * 0.023, 0.021), "#e07a4f" if c == 3 else INK, bevel=0.002, seg=1)
    return m


def magnifier():
    m = Model("buyutec", detail=0.35)
    m.tube([(0.045 * math.cos(math.tau * i / 16), 0.045 * math.sin(math.tau * i / 16), 0.008) for i in range(17)], 0.006, BRASS, "metal", seg=8, steps=1, closed=True)
    m.cyl(0.042, 0.003, (0, 0, 0.0065), "#cfe3e6", "cam", seg=24, bevel=0.0005)
    m.tube([(0.05, 0, 0.008), (0.14, 0, 0.009)], 0.009, "#6b3f2a", seg=10, steps=1)
    return m


def swatches():
    m = Model("renk-kartelasi", detail=0.5)
    for i, c in enumerate(("#a8432f", "#cc6b4b", "#e09a5b", "#ecc36a", "#8fae7a", "#4f8062", "#2f7f91", "#41689f", "#70569a")):
        with m.at(0, 0.05, 0.002 + i * 0.0018, rz=-52 + i * 13):
            m.box((0.045, 0.17, 0.0014), (0, -0.085, 0), PAPER, bevel=0.0003, seg=1)
            for k in range(3):
                m.box((0.038, 0.04, 0.0006), (0, -0.145 + k * 0.045, 0.001), shade(c, k * 0.28), bevel=0, seg=1)
    return m


def padlock():
    m = Model("kilit", detail=0.35)
    m.box((0.07, 0.034, 0.06), (0, 0, 0.03), BRASS, "metal", bevel=0.01, seg=3)
    m.tube([(-0.022, 0, 0.055), (-0.022, 0, 0.082), (0, 0, 0.103), (0.022, 0, 0.082), (0.022, 0, 0.055)], 0.006, STEEL, "metal", seg=8, steps=5)
    m.cyl(0.007, 0.003, (0, 0.0165, 0.032), INK, seg=12, bevel=0.0005, rot=(-90, 0, 0))
    m.box((0.004, 0.003, 0.016), (0, 0.018, 0.022), INK, bevel=0, seg=1)
    return m


def cactus():
    m = Model("kaktus", detail=0.4)
    pot(m, 0.042, 0.06, "#cc6b4b")
    m.lathe([(0, 0.05), (0.02, 0.052), (0.027, 0.08), (0.027, 0.12), (0.018, 0.145), (0, 0.152)], color=LEAF, seg=12)
    m.tube([(0.02, 0, 0.09), (0.046, 0, 0.092), (0.048, 0, 0.122)], 0.011, LEAF, seg=10, steps=5)
    m.tube([(-0.02, 0, 0.075), (-0.042, 0, 0.078), (-0.044, 0, 0.1)], 0.01, LEAF2, seg=10, steps=5)
    m.ball(0.009, (0, 0, 0.156), "#e0708a", seg=10)
    return m


def megaphone():
    m = Model("megafon", detail=0.4)
    with m.at(0, 0, 0.05, ry=78):
        m.lathe([(0.016, -0.06), (0.02, -0.055), (0.022, 0.0), (0.056, 0.10), (0.06, 0.104), (0.052, 0.104), (0.016, 0.01), (0, 0.01)], color="#dca23c", seg=24)
        m.cyl(0.022, 0.03, (0, 0, -0.085), "#f4efe5", seg=18)
    m.box((0.02, 0.016, 0.05), (-0.02, 0, 0.026), INK, bevel=0.005)
    return m


def trophy():
    m = Model("kupa-odul", detail=0.4)
    m.box((0.08, 0.08, 0.035), (0, 0, 0.0175), INK, bevel=0.004)
    m.lathe([(0, 0.035), (0.026, 0.036), (0.01, 0.055), (0.01, 0.085), (0.04, 0.115), (0.05, 0.17), (0.046, 0.17), (0.036, 0.12), (0, 0.1)], color="#d6aa52", mat="metal", seg=24)
    for side in (-1, 1):
        m.tube([(side * 0.046, 0, 0.155), (side * 0.076, 0, 0.15), (side * 0.066, 0, 0.12), (side * 0.036, 0, 0.112)], 0.005, "#d6aa52", "metal", seg=8, steps=5)
    return m


def clapper():
    m = Model("klaket", detail=0.4)
    m.box((0.2, 0.014, 0.13), (0, 0, 0.065), INK, bevel=0.003)
    with m.at(-0.1, 0, 0.135, ry=-12):
        m.box((0.2, 0.014, 0.024), (0.1, 0, 0.012), PAPER, bevel=0.002)
        for i in range(4):
            m.box((0.022, 0.0155, 0.0225), (0.03 + i * 0.048, 0, 0.012), INK, bevel=0, seg=1, rot=(0, 25, 0))
    for i in range(3):
        m.box((0.17, 0.0005, 0.003), (0, 0.0074, 0.035 + i * 0.03), "#9fb0b3", bevel=0, seg=1)
    return m


def phone(color):
    m = Model(f"telefon-{color}", detail=0.35)
    m.box((0.074, 0.15, 0.009), (0, 0, 0.0045), color, bevel=0.004, seg=3)
    m.box((0.066, 0.138, 0.0008), (0, 0, 0.0092), INK, bevel=0, seg=1)
    return m


# Bitkiler


def pot(m, r, h, color, soil=True):
    m.lathe([(0, 0), (r * 0.74, 0), (r * 0.78, h * 0.03), (r, h * 0.94), (r * 1.0, h), (r * 0.9, h), (r * 0.88, h * 0.86), (0, h * 0.86)], color=color, seg=28)
    if soil:
        m.cyl(r * 0.885, 0.01, (0, 0, h * 0.855), SOIL, seg=22, bevel=0.002)


def small_plant(color="#f4efe5"):
    m = Model(f"kucuk-bitki-{color}", detail=0.4)
    pot(m, 0.05, 0.08, color)
    for i in range(15):
        a = i * 2.4
        with m.at(0.006 * math.cos(a), 0.006 * math.sin(a), 0.07, rz=math.degrees(a), rx=68 - i * 2.4):
            m.leaf(0.12 + 0.02 * (i % 3), 0.042, (LEAF, LEAF2, LEAF3)[i % 3], bend=1.3, fold=0.2, seg=5)
    return m


def monstera(color="#e9e2d2"):
    m = Model(f"deve-tabani-{color}", detail=0.8)
    pot(m, 0.2, 0.34, color)
    for i in range(13):
        a = i * 2.399
        h = 0.55 + 0.055 * i
        reach = 0.42 - 0.018 * i
        c, s = math.cos(a), math.sin(a)
        top = (reach * c, reach * s, h)
        m.tube([(0.03 * c, 0.03 * s, 0.28), (0.14 * c, 0.14 * s, h * 0.72), top], 0.008, LEAF3, seg=6, steps=5)
        with m.at(*top, rz=math.degrees(a) - 90, rx=8 + 3 * i):
            m.leaf(0.34 - 0.006 * i, 0.27, (LEAF, LEAF2, LEAF3)[i % 3], bend=1.25, fold=0.16, seg=8, tip=2.2, wave=0.10)
    return m


def snake_plant(color="#24414a"):
    m = Model(f"pasakilici-{color}", detail=0.7)
    pot(m, 0.15, 0.28, color)
    for i in range(16):
        a = i * 2.399
        r = 0.02 + 0.0055 * i
        with m.at(r * math.cos(a), r * math.sin(a), 0.22, rz=math.degrees(a) - 90, rx=84 - i * 0.9):
            m.leaf(0.66 - 0.022 * (i % 7) - i * 0.008, 0.065, (LEAF3, "#587f4d", LEAF)[i % 3], bend=0.10, fold=0.35, seg=6, tip=3.0)
    return m


def tree(color="#cdc8bd", height=1.75, indoor=True):
    """Kıvrımlı gövdeli yapraklı ağaç."""
    m = Model(f"agac-{color}-{height}", detail=1.0)
    base = 0.0
    if indoor:
        pot(m, 0.24, 0.42, color)
        base = 0.34
    crown = []
    trunk = [(0, 0, base), (0.035, 0.02, base + height * 0.25), (-0.02, 0.0, base + height * 0.48)]
    m.tube(trunk, 0.032, "#7a5c43", seg=8, steps=5, taper=0.7)
    start = trunk[-1]
    for i in range(7):
        a = i * 2.399 + 0.4
        reach = height * (0.24 - 0.015 * i)
        tip = (reach * math.cos(a), reach * math.sin(a), base + height * (0.60 + 0.052 * i))
        middle = ((start[0] + tip[0]) / 2 * 0.8, (start[1] + tip[1]) / 2 * 0.8, (start[2] + tip[2]) / 2 + 0.02)
        m.tube([start, middle, tip], 0.014, "#7a5c43", seg=6, steps=4, taper=0.45)
        crown.extend([middle, tip])
    n = 0
    for x, y, z in crown:
        for k in range(15):
            n += 1
            a = n * 2.399
            lift = m.random.uniform(-25, 70)
            r = m.random.uniform(0.02, 0.10) * height / 1.75
            with m.at(x + r * math.cos(a), y + r * math.sin(a), z + m.random.uniform(-0.08, 0.1), rz=math.degrees(a) - 90, rx=lift):
                m.leaf(m.random.uniform(0.13, 0.2) * height / 1.75, 0.085 * height / 1.75, (LEAF, LEAF2, LEAF3, "#5d8b4c")[n % 4], bend=0.9, fold=0.18, seg=4)
    return m


def planter(width, tone=CREAM):
    """Bitkili alçak bölücü."""
    m = Model(f"saksi-kutusu-{width}")
    m.box((width, 0.36, 0.62), (0, 0, 0.35), tone, bevel=0.014, seg=3)
    m.box((width - 0.06, 0.30, 0.05), (0, 0, 0.645), SOIL, bevel=0.004)
    m.box((width - 0.08, 0.28, 0.05), (0, 0, 0.025), DARK, bevel=0.004)
    slats = int(width / 0.055)
    for side in (-1, 1):
        for i in range(slats):
            m.box((0.03, 0.016, 0.52), (-width / 2 + 0.045 + i * (width - 0.09) / (slats - 1), side * 0.184, 0.35), WHITE, "mese", bevel=0.004, seg=1)
    count = int(width / 0.17)
    for c in range(count):
        x = -width / 2 + 0.12 + c * (width - 0.24) / max(1, count - 1)
        kind = c % 3
        for i in range(11 if kind != 1 else 8):
            a = i * 2.399 + c
            tilt = m.random.uniform(35, 74) if kind != 1 else m.random.uniform(72, 86)
            length = m.random.uniform(0.2, 0.34) if kind != 1 else m.random.uniform(0.3, 0.46)
            with m.at(x + 0.02 * math.cos(a), 0.04 * math.sin(a), 0.65, rz=math.degrees(a), rx=tilt):
                m.leaf(length, 0.085 if kind == 0 else 0.05, (LEAF, LEAF2, LEAF3)[(i + c) % 3], bend=1.3 if kind != 1 else 0.2, fold=0.22, seg=5)
    return m


# Depolama ve duvar


def bookcase(width=1.6, height=2.0, columns=2, rows=5, seed=1, back=None):
    m = Model(f"kitaplik-{width}-{height}-{seed}", seed, detail=0.9)
    depth, t = 0.32, 0.026
    r = m.random
    for i in range(columns + 1):
        m.box((t, depth, height), (-width / 2 + t / 2 + i * (width - t) / columns, 0, height / 2), WHITE, "mese", bevel=0.003, seg=1)
    m.box((width - 0.01, 0.012, height - 0.02), (0, -depth / 2 + 0.008, height / 2), back or "#e7dfd0", bevel=0, seg=1)
    step = (height - t) / rows
    for row in range(rows + 1):
        m.box((width, depth, t), (0, 0, t / 2 + row * step), WHITE, "mese", bevel=0.003, seg=1)
    cell = (width - t) / columns
    for row in range(rows):
        z = t + row * step
        for c in range(columns):
            left = -width / 2 + t + c * cell + 0.012
            right = left + cell - t - 0.024
            style = r.choice(("dolu", "dolu", "yari", "kutu", "bitki"))
            limit = right if style == "dolu" else left + (right - left) * r.uniform(0.45, 0.62)
            x = left
            if style != "kutu":
                while x < limit - 0.03:
                    w = r.uniform(0.018, 0.042)
                    h = min(step - 0.05, r.uniform(0.2, 0.3))
                    tilt = r.uniform(8, 13) if x + w > limit - 0.06 and style != "dolu" else 0
                    with m.at(x + w / 2, -0.02, z, rz=180):
                        book(m, (w, r.uniform(0.17, 0.22), h), (0, -0.03, 0), r.choice(BOOKS), (0, tilt, 0))
                    x += w + 0.0015
            if style == "kutu":
                for k in range(2):
                    bx = left + (right - left) * (0.26 + 0.48 * k)
                    m.box(((right - left) * 0.42, 0.24, step * 0.62), (bx, 0, z + step * 0.31), r.choice(("#cdb893", "#7d9aa0", "#e2d8c4")), "kumas", bevel=0.01)
                    m.box((0.07, 0.006, 0.03), (bx, 0.122, z + step * 0.36), PAPER, bevel=0.001, seg=1)
            elif style == "yari":
                m.lathe([(0, 0), (0.03, 0), (0.055, 0.05), (0.05, 0.1), (0.02, 0.14), (0.024, 0.17), (0.018, 0.17), (0.014, 0.14), (0, 0.13)],
                        (right - 0.1, 0.02, z), r.choice(("#cc6b4b", "#e9e2d2", "#2f7f91")), seg=20)
            elif style == "bitki":
                with m.at(right - 0.1, 0.03, z):
                    pot(m, 0.05, 0.075, CREAM)
                    for i in range(12):
                        with m.at(0, 0, 0.065, rz=i * 137.5, rx=60 - i * 3):
                            m.leaf(0.13, 0.05, (LEAF, LEAF2)[i % 2], bend=1.6, fold=0.2, seg=4)
    return m


def sideboard(width, tone, height=0.72):
    m = Model(f"alcak-dolap-{width}-{tone}")
    m.box((width, 0.42, height - 0.14), (0, 0, 0.12 + (height - 0.14) / 2), CREAM, bevel=0.008)
    m.box((width + 0.02, 0.44, 0.026), (0, 0, height - 0.006), WHITE, "mese", bevel=0.006)
    doors = max(2, round(width / 0.5))
    w = width / doors
    for i in range(doors):
        x = -width / 2 + w * (i + 0.5)
        m.box((w - 0.012, 0.016, height - 0.17), (x, 0.212, 0.12 + (height - 0.14) / 2), tone if i % 3 == 0 else CREAM, bevel=0.005)
        m.box((0.012, 0.018, 0.12), (x + (w / 2 - 0.05) * (1 if i % 2 == 0 else -1), 0.226, height * 0.62), DARK, bevel=0.004)
    for x in (-width / 2 + 0.1, width / 2 - 0.1):
        for y in (-0.14, 0.14):
            m.tube([(x, y, 0.13), (x, y, 0)], 0.016, DARK, seg=10, steps=1, taper=0.8)
    return m


def whiteboard(width=2.0, notes=True):
    """Duvara asılır. Yüzü +y yönündedir."""
    m = Model(f"tahta-{width}")
    m.box((width, 0.025, 1.12), (0, 0, 1.52), "#c9ced0", bevel=0.006)
    m.box((width - 0.05, 0.006, 1.07), (0, 0.0125, 1.52), "#fdfdfb", bevel=0.001, seg=1)
    m.box((width * 0.5, 0.07, 0.014), (0, 0.045, 0.96), "#c9ced0", bevel=0.004)
    for i, c in enumerate(("#a8432f", "#2f7f91", INK)):
        m.tube([(-0.2 + i * 0.14, 0.05, 0.976), (-0.09 + i * 0.14, 0.05, 0.976)], 0.008, c, seg=8, steps=1)
    if notes:
        columns = 4
        w = (width - 0.2) / columns
        for c in range(columns):
            x = width / 2 - 0.1 - w * (c + 0.5)
            m.box((w * 0.62, 0.001, 0.022), (x, 0.0165, 1.98), INK, bevel=0, seg=1)
            if c:
                m.box((0.004, 0.001, 0.95), (x + w / 2, 0.0162, 1.5), "#9fb0b3", bevel=0, seg=1)
            for k in range((4, 3, 2, 3)[c]):
                color = ("#f6d55c", "#f08a5d", "#9ad1c9", "#c7b1e6")[(c + k) % 4]
                px, pz = x + (0.055 if k % 2 else -0.055), 1.85 - k * 0.15
                m.box((0.095, 0.002, 0.095), (px, 0.0172, pz), color, bevel=0, seg=1, rot=(3, m.random.uniform(-6, 6), 0))
                m.box((0.06, 0.0008, 0.006), (px, 0.0196, pz + 0.018), shade(color, -0.45), bevel=0, seg=1)
                m.box((0.045, 0.0008, 0.006), (px - 0.007, 0.0196, pz), shade(color, -0.45), bevel=0, seg=1)
    return m


def diagram_board(width=1.7):
    m = Model("sema-tahtasi")
    m.box((width, 0.025, 1.12), (0, 0, 1.52), "#c9ced0", bevel=0.006)
    m.box((width - 0.05, 0.006, 1.07), (0, 0.0125, 1.52), "#fdfdfb", bevel=0.001, seg=1)
    boxes = [(-0.55, 1.8, "#2f7f91"), (0.0, 1.8, "#cc6b4b"), (0.55, 1.8, "#4f8062"), (-0.28, 1.42, "#dca23c"), (0.3, 1.42, "#70569a"), (0.0, 1.13, INK)]
    for x, z, c in boxes:
        m.box((0.3, 0.001, 0.15), (x, 0.0165, z), c, bevel=0, seg=1)
        m.box((0.284, 0.001, 0.134), (x, 0.0173, z), "#fdfdfb", bevel=0, seg=1)
        m.box((0.16, 0.001, 0.014), (x, 0.0181, z + 0.02), c, bevel=0, seg=1)
        m.box((0.1, 0.001, 0.01), (x, 0.0181, z - 0.02), "#9fb0b3", bevel=0, seg=1)
    for a, b in ((0, 3), (1, 3), (1, 4), (2, 4), (3, 5), (4, 5)):
        x1, z1, x2, z2 = boxes[a][0], boxes[a][1] - 0.075, boxes[b][0], boxes[b][1] + 0.075
        length = math.hypot(x2 - x1, z2 - z1)
        m.box((length, 0.001, 0.007), ((x1 + x2) / 2, 0.0165, (z1 + z2) / 2), "#5b6d72", bevel=0, seg=1, rot=(0, -math.degrees(math.atan2(z2 - z1, x2 - x1)), 0))
    m.box((width * 0.5, 0.07, 0.014), (0, 0.045, 0.96), "#c9ced0", bevel=0.004)
    return m


def mood_board(width=2.2):
    """Tasarım odasının mantar panosu."""
    m = Model("ilham-panosu")
    m.box((width, 0.03, 1.2), (0, 0, 1.55), WHITE, "ceviz", bevel=0.006)
    m.box((width - 0.07, 0.01, 1.13), (0, 0.012, 1.55), "#c79a6b", "kumas", bevel=0.001, seg=1)
    palette = ["#cc6b4b", "#e9e2d2", "#2f7f91", "#dca23c", "#24414a", "#e8b7a0", "#8fae7a", "#f4efe5"]
    items = [(-0.85, 1.83, 0.3, 0.36), (-0.5, 1.86, 0.26, 0.2), (-0.15, 1.8, 0.32, 0.42), (0.25, 1.88, 0.3, 0.2), (0.6, 1.84, 0.26, 0.32), (0.9, 1.88, 0.2, 0.22),
             (-0.88, 1.36, 0.24, 0.3), (-0.52, 1.42, 0.32, 0.44), (-0.12, 1.3, 0.3, 0.24), (0.26, 1.44, 0.34, 0.44), (0.64, 1.38, 0.24, 0.3), (0.92, 1.48, 0.2, 0.3)]
    for i, (x, z, w, h) in enumerate(items):
        c = palette[i % 8]
        tilt = m.random.uniform(-3, 3)
        with m.at(x, 0.019, z, ry=tilt):
            m.box((w, 0.003, h), (0, 0, 0), PAPER, bevel=0, seg=1)
            m.box((w * 0.86, 0.001, h * 0.66), (0, 0.0021, h * 0.09), c, bevel=0, seg=1)
            if i % 3 == 0:
                m.cyl(min(w, h) * 0.22, 0.001, (0, 0.0026, h * 0.1), palette[(i + 3) % 8], seg=24, bevel=0, rot=(-90, 0, 0))
            elif i % 3 == 1:
                m.slab([(-w * 0.3, 0), (w * 0.3, 0), (0, h * 0.4)], 0.001, (0, 0.0036, -h * 0.12), palette[(i + 5) % 8], bevel=0, rot=(90, 0, 0))
            else:
                for k in range(3):
                    m.box((w * 0.6, 0.001, h * 0.06), (0, 0.0028, h * (0.22 - 0.13 * k)), palette[(i + 2) % 8], bevel=0, seg=1)
            m.ball(0.008, (0, 0.006, h * 0.45), "#a8432f", seg=8)
    return m


def art(kind, w=0.7, h=0.95):
    """Özgün geometrik tablo. Yüzü +y yönündedir."""
    m = Model(f"tablo-{kind}", detail=0.8)
    m.box((w, 0.035, h), (0, 0, 0), WHITE, "ceviz" if kind % 2 else "mese", bevel=0.005)
    m.box((w - 0.05, 0.006, h - 0.05), (0, 0.0165, 0), PAPER, bevel=0, seg=1)

    def disc(x, z, r, c, layer, half=None):
        points = [(r * math.cos(a), r * math.sin(a)) for a in (([math.tau * i / 36 for i in range(36)]) if half is None else [math.radians(half + 180 * i / 24) for i in range(25)])]
        m.slab(points, 0.0008, (x, 0.0205 + layer * 0.0011, z), c, bevel=0, rot=(90, 0, 0))

    def bar(x, z, bw, bh, c, layer, r=0):
        m.box((bw, 0.0009, bh), (x, 0.0202 + layer * 0.0011, z), c, bevel=0, seg=1, rot=(0, r, 0))

    if kind == 0:  # Ufuk
        bar(0, -h * 0.18, w - 0.13, h * 0.46, "#24414a", 0)
        disc(0.06, h * 0.12, w * 0.24, "#cc6b4b", 1)
        bar(0, -h * 0.08, w - 0.13, h * 0.08, "#2f7f91", 2)
        bar(0, -h * 0.2, w - 0.13, h * 0.05, "#dca23c", 2)
    elif kind == 1:  # Kemerler
        for i, c in enumerate(("#24414a", "#cc6b4b", "#ecc36a", "#f4efe5")):
            disc(0, -h * 0.1, w * (0.38 - i * 0.09), c, i, 0)
            bar(0, -h * 0.24, w * (0.76 - i * 0.18), h * 0.28, c, i)
    elif kind == 2:  # Dizilim
        for r in range(4):
            for c in range(3):
                color = ("#2f7f91", "#dca23c", "#cc6b4b", "#24414a", "#8fae7a")[(r * 2 + c) % 5]
                x, z = (c - 1) * w * 0.25, (r - 1.5) * h * 0.2
                disc(x, z, w * 0.105, color, 1, (r + c) % 4 * 90) if (r + c) % 3 else disc(x, z, w * 0.1, color, 1)
    else:  # Kat planı
        for x, z, bw, bh in ((0, 0.36, 0.76, 0.012), (0, -0.36, 0.76, 0.012), (-0.375, 0, 0.012, 0.73), (0.375, 0, 0.012, 0.73), (-0.1, 0.05, 0.55, 0.012), (0.12, 0.2, 0.012, 0.3), (-0.05, -0.18, 0.012, 0.36)):
            bar(x * w, z * h, max(bw * w, 0.009), max(bh * h, 0.009), "#24414a", 1)
        disc(0.2 * w, -0.16 * h, w * 0.1, "#cc6b4b", 1)
        bar(-0.22 * w, 0.2 * h, w * 0.18, h * 0.12, "#2f7f91", 1)
    return m


def clock():
    m = Model("saat", detail=0.6)
    m.cyl(0.2, 0.035, (0, 0, 0), DARK, seg=48, bevel=0.008, rot=(-90, 0, 0))
    m.cyl(0.18, 0.003, (0, 0.034, 0), PAPER, seg=48, bevel=0.0005, rot=(-90, 0, 0))
    for i in range(12):
        a = math.tau * i / 12
        m.box((0.007, 0.002, 0.026 if i % 3 else 0.04), (0.152 * math.sin(a), 0.0385, 0.152 * math.cos(a)), INK, bevel=0, seg=1, rot=(0, math.degrees(a), 0))
    m.box((0.011, 0.003, 0.1), (0.031, 0.0405, 0.028), INK, bevel=0, seg=1, rot=(0, 48, 0))
    m.box((0.008, 0.003, 0.145), (-0.028, 0.0425, 0.062), INK, bevel=0, seg=1, rot=(0, -24, 0))
    m.cyl(0.012, 0.012, (0, 0.036, 0), "#cc6b4b", seg=16, bevel=0.002, rot=(-90, 0, 0))
    return m


def radiator(width=1.3):
    m = Model("radyator", detail=0.7)
    n = int(width / 0.062)
    for i in range(n):
        x = -width / 2 + 0.03 + i * (width - 0.06) / (n - 1)
        m.box((0.044, 0.075, 0.44), (x, 0, 0.36), PAPER, bevel=0.016, seg=3)
    for z in (0.19, 0.53):
        m.box((width - 0.02, 0.03, 0.03), (0, 0, z), PAPER, bevel=0.008)
    for x in (-width / 2 + 0.1, width / 2 - 0.1):
        m.box((0.03, 0.05, 0.15), (x, 0, 0.075), "#c9ced0", bevel=0.006)
    return m


# Aydınlatma


def pendant(color, r=0.24, drop=0.75):
    """Alt ucu başlangıç noktasındadır, kablosu yukarı uzar."""
    m = Model(f"sarkit-{color}-{r}", detail=0.6)
    m.lathe([(r, 0), (r * 0.98, 0.012), (r * 0.62, r * 0.62), (r * 0.2, r * 0.82), (0.03, r * 0.9), (0, r * 0.9)], color=color, seg=36)
    m.lathe([(r * 0.97, 0.002), (r * 0.58, r * 0.58), (r * 0.16, r * 0.76), (0, r * 0.76)], color="#f7e9c8", seg=36)
    m.ball(r * 0.27, (0, 0, r * 0.3), "#fff1cf", "isikli", seg=18)
    m.cyl(0.022, 0.05, (0, 0, r * 0.88), BRASS, "metal", seg=14)
    m.tube([(0, 0, r * 0.9), (0, 0, drop)], 0.0045, INK, seg=6, steps=1)
    return m


def linear_lamp(length=1.9, drop=0.8):
    m = Model("cizgi-lamba", detail=0.6)
    m.box((0.07, length, 0.055), (0, 0, 0.03), DARK, bevel=0.012, seg=3)
    m.box((0.045, length - 0.06, 0.012), (0, 0, 0.0), "#fff1cf", "isikli", bevel=0.003, seg=1)
    for y in (-length * 0.38, length * 0.38):
        m.tube([(0, y, 0.05), (0, y, drop)], 0.003, INK, seg=6, steps=1)
    return m


def floor_lamp():
    m = Model("ayakli-lamba", detail=0.8)
    m.cyl(0.15, 0.025, (0, 0, 0), INK, seg=32, bevel=0.006)
    m.tube([(0, 0, 0.02), (0, 0, 1.2), (0.03, 0, 1.55), (0.22, 0, 1.68), (0.38, 0, 1.6)], 0.012, BRASS, "metal", seg=10, steps=7)
    m.lathe([(0.17, -0.09), (0.165, -0.075), (0.09, 0.08), (0.03, 0.1), (0, 0.1)], (0.4, 0, 1.52), "#e9e2d2", seg=32)
    m.ball(0.055, (0.4, 0, 1.49), "#fff1cf", "isikli", seg=16)
    return m


# Dinlenme ve kahve


def sofa(width=2.1, tone="#5f8a86"):
    m = Model(f"kanepe-{tone}", detail=1.2)
    for x in (-width / 2 + 0.14, width / 2 - 0.14):
        for y in (-0.3, 0.3):
            m.tube([(x, y, 0.16), (x * 1.02, y * 1.08, 0)], 0.02, WHITE, "ceviz", seg=10, steps=1, taper=0.65)
    m.cushion((width, 0.82, 0.2), (0, 0, 0.24), shade(tone, -0.12), r=0.05, puff=0.0, cuts=9)
    n = 3 if width > 1.9 else 2 if width > 1.2 else 1
    inner = width - 0.4
    for i in range(n):
        x = -inner / 2 + inner / n * (i + 0.5)
        m.cushion((inner / n - 0.012, 0.62, 0.17), (x, -0.08, 0.405), tone, r=0.06, puff=0.025, cuts=9)
        with m.at(x, 0.27, 0.62, rx=78):
            m.cushion((inner / n - 0.014, 0.44, 0.17), (0, 0, 0), tone, r=0.07, puff=0.03, cuts=9)
    for side in (-1, 1):
        m.cushion((0.2, 0.84, 0.32), (side * (width / 2 - 0.1), 0, 0.45), tone, r=0.075, puff=0.01, cuts=9)
    with m.at(0, 0.37, 0.53, rx=84):
        m.cushion((width - 0.02, 0.56, 0.14), (0, 0, 0), shade(tone, -0.08), r=0.06, puff=0.0, cuts=9)
    if n > 1:
        for x, c, r in ((-inner / 2 + 0.2, "#dca23c", 14), (inner / 2 - 0.18, "#e9e2d2", -12)):
            with m.at(x, 0.08, 0.65, rx=62, rz=r):
                m.cushion((0.4, 0.4, 0.1), (0, 0, 0), c, r=0.045, puff=0.045, cuts=8)
    return m


def armchair(tone="#cc6b4b"):
    m = Model(f"berjer-{tone}")
    for x in (-0.26, 0.26):
        for y in (-0.24, 0.26):
            m.tube([(x, y, 0.24), (x * 1.14, y * 1.14, 0)], 0.018, WHITE, "ceviz", seg=10, steps=1, taper=0.65)
    m.cushion((0.72, 0.68, 0.16), (0, 0, 0.29), shade(tone, -0.1), r=0.06, puff=0.0, cuts=8)
    m.cushion((0.56, 0.56, 0.13), (0, -0.05, 0.415), tone, r=0.05, puff=0.025, cuts=8)
    with m.at(0, 0.28, 0.63, rx=76):
        m.cushion((0.70, 0.62, 0.14), (0, 0, 0), tone, r=0.06, puff=0.015, curve=0.09, cuts=9, top=0.84)
    for side in (-1, 1):
        with m.at(side * 0.345, 0.02, 0.46, rz=side * -3):
            m.cushion((0.12, 0.58, 0.26), (0, 0, 0), tone, r=0.055, puff=0.01, cuts=8)
    return m


def coffee_table():
    m = Model("sehpa")
    m.slab([(0.52 * math.cos(math.tau * i / 48) * 1.12, 0.34 * math.sin(math.tau * i / 48) * (1 + 0.12 * math.cos(math.tau * i / 48))) for i in range(48)], 0.03, (0, 0, 0.36), WHITE, "ceviz", bevel=0.01, seg=3)
    for a in (0.5, 2.6, 4.7):
        m.tube([(0.24 * math.cos(a), 0.16 * math.sin(a), 0.365), (0.36 * math.cos(a), 0.24 * math.sin(a), 0)], 0.02, WHITE, "ceviz", seg=10, steps=1, taper=0.65)
    for i, (x, y, r, c) in enumerate(((-0.24, 0.02, 12, "#2f7f91"), (-0.23, 0.025, -8, "#f4efe5"))):
        m.box((0.2, 0.27, 0.012), (x, y, 0.397 + i * 0.0125), c, bevel=0.002, seg=1, rot=(0, 0, r))
    m.lathe([(0, 0), (0.05, 0), (0.11, 0.045), (0.115, 0.06), (0.108, 0.06), (0.05, 0.012), (0, 0.012)], (0.22, 0.03, 0.39), "#cc6b4b", seg=28)
    for i, c in enumerate(("#d9533a", "#8fae4a", "#e9a23f")):
        m.ball(0.034, (0.22 + 0.04 * math.cos(i * 2.1), 0.03 + 0.04 * math.sin(i * 2.1), 0.435), c, seg=14)
    return m


def rug(w, d, base, line, name, round_=False):
    m = Model(f"hali-{name}", detail=0.9)
    if round_:
        for i, (k, c) in enumerate(((1, base), (0.9, line), (0.86, base), (0.5, line), (0.46, base))):
            m.slab([(w / 2 * k * math.cos(math.tau * a / 64), d / 2 * k * math.sin(math.tau * a / 64)) for a in range(64)], 0.012 + i * 0.0006, (0, 0, 0), c, "hali", bevel=0.004 if i == 0 else 0, seg=2)
        return m
    m.slab(rounded_rect(w, d, 0.05), 0.012, (0, 0, 0), base, "hali", bevel=0.004)
    for side in (-1, 1):
        m.box((w - 0.24, 0.04, 0.0012), (0, side * (d / 2 - 0.14), 0.0123), line, "hali", bevel=0)
        m.box((0.04, d - 0.32, 0.0012), (side * (w / 2 - 0.14), 0, 0.0123), line, "hali", bevel=0)
    return m


def bar_island(width=3.0):
    m = Model("kahve-adasi", detail=1.1)
    m.box((width - 0.1, 0.6, 0.86), (0, 0, 0.48), "#24414a", bevel=0.008)
    m.box((width - 0.2, 0.5, 0.08), (0, 0, 0.04), DARK, bevel=0.004)
    n = int((width - 0.14) / 0.05)
    for i in range(n):
        m.box((0.03, 0.018, 0.80), (-width / 2 + 0.085 + i * (width - 0.17) / (n - 1), -0.305, 0.49), WHITE, "mese", bevel=0.004, seg=1)
    m.box((width, 0.78, 0.045), (0, -0.05, 0.9325), "#efece4", "terrazzo", bevel=0.01, seg=3)
    for i in range(4):
        x = -width / 2 + 0.05 + (width - 0.1) / 4 * (i + 0.5)
        m.box(((width - 0.1) / 4 - 0.014, 0.014, 0.68), (x, 0.302, 0.5), "#2b4c56", bevel=0.004)
        m.box((0.16, 0.016, 0.014), (x, 0.314, 0.76), BRASS, "metal", bevel=0.004)
    with m.at(-width / 2 + 0.5, 0.04, 0.955):
        espresso(m)
    for i in range(3):
        for k in range(3 - i):
            m.lathe([(0, 0), (0.026, 0), (0.038, 0.045), (0.035, 0.045), (0.022, 0.005), (0, 0.005)], (-0.45 + k * 0.085 + i * 0.042, 0.12, 0.955 + i * 0.046), "#f4efe5", seg=18)
    # Pasta fanusu
    m.cyl(0.15, 0.018, (0.15, 0.02, 0.955), WHITE, "ceviz", seg=32)
    m.lathe([(0.135, 0.0), (0.135, 0.09), (0.09, 0.155), (0.02, 0.175), (0, 0.176)], (0.15, 0.02, 0.973), "#dfeef0", "cam", seg=32)
    for i in range(5):
        a = i * 1.257
        m.lathe([(0, 0), (0.024, 0), (0.032, 0.03), (0.03, 0.045), (0, 0.055)], (0.15 + 0.07 * math.cos(a), 0.02 + 0.07 * math.sin(a), 0.973), ("#b9793f", "#6b3f2a")[i % 2], seg=14)
    with m.at(0.62, 0.05, 0.955):
        pot(m, 0.055, 0.09, "#cc6b4b")
        for i in range(16):
            with m.at(0, 0, 0.08, rz=i * 137.5, rx=74 - i * 3):
                m.leaf(0.15, 0.05, (LEAF, LEAF2)[i % 2], bend=1.2, fold=0.2, seg=4)
    # Eviye ve batarya
    m.box((0.42, 0.34, 0.006), (1.1, 0.02, 0.9565), "#aeb6b8", "metal", bevel=0.002)
    m.box((0.37, 0.29, 0.004), (1.1, 0.02, 0.9585), "#5f686b", bevel=0.001, seg=1)
    m.tube([(1.1, 0.23, 0.95), (1.1, 0.23, 1.2), (1.1, 0.19, 1.27), (1.1, 0.09, 1.26), (1.1, 0.07, 1.19)], 0.012, BRASS, "metal", seg=10, steps=6)
    return m


def espresso(m):
    m.box((0.46, 0.36, 0.05), (0, 0, 0.035), "#c9ced0", "metal", bevel=0.01)
    m.box((0.44, 0.17, 0.30), (0, -0.09, 0.2), "#a8432f", bevel=0.02, seg=4)
    m.box((0.46, 0.34, 0.1), (0, 0, 0.38), "#a8432f", bevel=0.025, seg=4)
    m.box((0.38, 0.28, 0.012), (0, 0, 0.435), "#c9ced0", "metal", bevel=0.004)
    for x in (-0.11, 0.11):
        m.cyl(0.034, 0.05, (x, 0.09, 0.285), "#c9ced0", "metal", seg=20)
        m.tube([(x, 0.1, 0.295), (x, 0.22, 0.285)], 0.011, INK, seg=8, steps=1)
    for i in range(3):
        m.cyl(0.012, 0.008, (-0.05 + i * 0.05, 0.17, 0.385), PAPER, seg=14, bevel=0.002, rot=(-90, 0, 0))
    m.tube([(0.2, 0.12, 0.34), (0.22, 0.15, 0.24), (0.22, 0.17, 0.14)], 0.006, "#c9ced0", "metal", seg=8, steps=4)
    for k in range(4):
        m.lathe([(0, 0), (0.022, 0), (0.032, 0.04), (0.029, 0.04), (0, 0.006)], (-0.13 + k * 0.085, -0.04, 0.441), "#f4efe5", seg=16)
    for i in range(6):
        m.box((0.4, 0.006, 0.004), (0, 0.03 + i * 0.024, 0.062), DARK, bevel=0, seg=1)


def bar_stool(tone):
    m = Model(f"bar-taburesi-{tone}", detail=0.7)
    for i in range(4):
        a = math.tau * (i + 0.5) / 4
        m.tube([(0.1 * math.cos(a), 0.1 * math.sin(a), 0.63), (0.2 * math.cos(a), 0.2 * math.sin(a), 0)], 0.015, DARK, seg=8, steps=1, taper=0.8)
    m.tube([(0.165 * math.cos(math.tau * i / 24), 0.165 * math.sin(math.tau * i / 24), 0.22) for i in range(25)], 0.009, DARK, seg=6, steps=1, closed=True)
    m.cyl(0.165, 0.02, (0, 0, 0.625), WHITE, "mese", seg=28)
    m.lathe([(0, 0.645), (0.15, 0.645), (0.17, 0.665), (0.165, 0.69), (0.12, 0.702), (0, 0.7)], color=tone, mat="kumas", seg=28)
    return m


def fridge():
    m = Model("buzdolabi")
    c = "#e8dcc3"
    m.box((0.62, 0.6, 1.62), (0, 0, 0.86), c, bevel=0.055, seg=5)
    m.box((0.6, 0.006, 0.012), (0, 0.299, 1.18), shade(c, -0.35), bevel=0.001, seg=1)
    m.tube([(-0.23, 0.305, 1.27), (-0.23, 0.35, 1.29), (-0.23, 0.35, 1.45), (-0.23, 0.305, 1.47)], 0.011, "#c9ced0", "metal", seg=8, steps=4)
    m.tube([(-0.23, 0.305, 0.8), (-0.23, 0.35, 0.82), (-0.23, 0.35, 1.05), (-0.23, 0.305, 1.07)], 0.011, "#c9ced0", "metal", seg=8, steps=4)
    for x, z, k in ((0.08, 1.38, "#2f7f91"), (0.18, 1.33, "#dca23c"), (0.02, 0.98, "#a8432f")):
        m.box((0.08, 0.003, 0.1), (x, 0.3015, z), PAPER, bevel=0, seg=1, rot=(0, 5, 0))
        m.ball(0.01, (x, 0.304, z + 0.04), k, seg=8)
    m.box((0.5, 0.5, 0.05), (0, 0, 0.025), DARK, bevel=0.006)
    return m


def kitchen_counter(width=2.2):
    """Duvara dayalı tezgâh ve raf. Yüzü +y yönündedir."""
    m = Model("mutfak-tezgahi", detail=1.0)
    m.box((width, 0.55, 0.78), (0, 0, 0.47), "#e9e2d2", bevel=0.006)
    m.box((width, 0.5, 0.08), (0, -0.02, 0.04), DARK, bevel=0.004)
    m.box((width + 0.02, 0.6, 0.035), (0, 0.01, 0.878), WHITE, "mese", bevel=0.007)
    n = 4
    for i in range(n):
        x = -width / 2 + width / n * (i + 0.5)
        m.box((width / n - 0.012, 0.014, 0.74), (x, 0.277, 0.47), "#4f8062" if i in (0, 3) else "#e9e2d2", bevel=0.004)
        m.box((0.014, 0.016, 0.12), (x + 0.2 * (1 if i % 2 == 0 else -1), 0.29, 0.72), BRASS, "metal", bevel=0.004)
    for z in (1.42, 1.78):
        m.box((width, 0.24, 0.028), (0, -0.14, z), WHITE, "mese", bevel=0.005)
    r = m.random
    for z in (1.434, 1.794):
        x = -width / 2 + 0.12
        while x < width / 2 - 0.1:
            kind = r.choice(("kavanoz", "bardak", "kase", "bos"))
            if kind == "kavanoz":
                m.cyl(0.045, 0.13, (x, -0.13, z), r.choice(("#b9793f", "#6b3f2a", "#d9c7a0")), seg=18)
                m.cyl(0.047, 0.02, (x, -0.13, z + 0.13), WHITE, "mese", seg=18)
            elif kind == "bardak":
                m.lathe([(0, 0), (0.03, 0), (0.036, 0.08), (0.032, 0.08), (0, 0.01)], (x, -0.13, z), r.choice(("#cc6b4b", "#2f7f91", "#f4efe5", "#dca23c")), seg=18)
            elif kind == "kase":
                m.lathe([(0, 0), (0.03, 0), (0.068, 0.05), (0.062, 0.05), (0, 0.01)], (x, -0.13, z), r.choice(("#f4efe5", "#7d9aa0")), seg=20)
            x += r.uniform(0.12, 0.17)
    # Su ısıtıcı ve kesme tahtası
    m.lathe([(0, 0), (0.075, 0), (0.085, 0.02), (0.06, 0.16), (0.05, 0.17), (0, 0.18)], (0.55, 0, 0.896), "#24414a", seg=24)
    m.tube([(0.61, 0, 1.04), (0.69, 0, 1.03), (0.69, 0, 0.95), (0.635, 0, 0.93)], 0.009, INK, seg=8, steps=5)
    m.box((0.24, 0.018, 0.34), (-0.6, -0.22, 1.07), WHITE, "ceviz", bevel=0.006, rot=(-8, 0, 0))
    return m


# Toplantı


def meeting_table(width=1.15, length=2.75, wood="mese", name="kontrol"):
    m = Model(f"toplanti-masasi-{name}", detail=1.1)
    outline = []
    for i in range(48):
        a = math.tau * i / 48
        c, s = math.cos(a), math.sin(a)
        k = 5
        outline.append((width / 2 * math.copysign(abs(c) ** (2 / k), c), length / 2 * math.copysign(abs(s) ** (2 / k), s)))
    m.slab(outline, 0.036, (0, 0, TOP - 0.036), WHITE, wood, bevel=0.014, seg=3)
    for y in (-length * 0.27, length * 0.27):
        m.lathe([(0, 0), (0.27, 0), (0.275, 0.01), (0.25, 0.022), (0.09, 0.04), (0.07, 0.09), (0.065, 0.62), (0.13, 0.70), (0, 0.70)], (0, y, 0), DARK, seg=32)
    m.box((0.16, 0.34, 0.006), (0, 0, TOP + 0.001), DARK, bevel=0.002)
    return m


def tv_stand(width=1.5):
    """Ekran yüzü ayrı çizilir. Yüzü +y yönündedir."""
    m = Model("ekran-ayagi", detail=0.8)
    h = width * 9 / 16
    m.box((width + 0.03, 0.05, h + 0.03), (0, 0, 1.38), DARK, bevel=0.012, seg=3)
    for x in (-0.24, 0.24):
        m.tube([(x, -0.05, 1.5), (x, -0.05, 0.05)], 0.022, DARK, seg=10, steps=1)
        m.box((0.05, 0.6, 0.035), (x, -0.05, 0.055), DARK, bevel=0.012, seg=3)
        for y in (-0.32, 0.22):
            m.cyl(0.03, 0.03, (x - 0.015, y, 0.03), INK, seg=14, rot=(0, 90, 0))
    m.box((0.6, 0.24, 0.02), (0, -0.02, 0.62), WHITE, "mese", bevel=0.006)
    m.box((0.3, 0.05, 0.05), (0, 0.02, 0.655), INK, bevel=0.012, seg=3)
    return m


# Departmana özel


def server_rack():
    m = Model("sunucu-kabini", detail=0.9)
    m.box((0.62, 0.72, 1.86), (0, 0, 0.98), "#2a3134", bevel=0.012)
    m.box((0.54, 0.012, 1.74), (0, 0.357, 0.98), "#12181a", bevel=0.002, seg=1)
    z = 0.18
    i = 0
    while z < 1.75:
        h = (0.085, 0.13, 0.085, 0.045)[i % 4]
        m.box((0.51, 0.018, h - 0.008), (0, 0.366, z + h / 2), ("#39444a", "#4a575d", "#323c41", "#59676d")[i % 4], bevel=0.003, seg=1)
        if h > 0.1:
            for k in range(6):
                m.box((0.06, 0.006, 0.09), (-0.2 + k * 0.066, 0.378, z + h / 2), "#1d2427", bevel=0.002, seg=1)
        for k in range(3 if h > 0.05 else 5):
            m.box((0.012, 0.006, 0.008), (0.235 - k * 0.022, 0.377, z + h / 2), ("#7be0a0", "#6fd3e6", "#f3c25a")[(i + k) % 3], "isikli", bevel=0, seg=1)
        z += h
        i += 1
    m.box((0.6, 0.6, 0.05), (0, 0, 1.935), "#1d2427", bevel=0.01)
    for x in (-0.25, 0.25):
        for y in (-0.28, 0.28):
            m.cyl(0.03, 0.05, (x, y, 0), INK, seg=12)
    return m


def drafting_table():
    m = Model("cizim-masasi")
    for x in (-0.48, 0.48):
        m.tube([(x, -0.3, 0), (x, 0.05, 0.84)], 0.022, WHITE, "mese", seg=10, steps=1)
        m.tube([(x, 0.34, 0), (x, 0.0, 0.84)], 0.022, WHITE, "mese", seg=10, steps=1)
        m.box((0.03, 0.42, 0.03), (x, 0.02, 0.32), WHITE, "mese", bevel=0.006)
    m.box((1.0, 0.03, 0.05), (0, 0.02, 0.32), WHITE, "mese", bevel=0.006)
    with m.at(0, 0.0, 0.9, rx=-24):
        m.box((1.25, 0.82, 0.03), (0, 0, 0), WHITE, "mese", bevel=0.006)
        m.box((1.2, 0.04, 0.02), (0, 0.40, 0.024), DARK, bevel=0.005)
        m.box((0.84, 0.594, 0.002), (0.05, -0.02, 0.017), PAPER, bevel=0, seg=1, rot=(0, 0, 2))
        for x, y, w, d in ((0.05, 0.16, 0.62, 0.006), (0.05, -0.18, 0.62, 0.006), (-0.26, -0.01, 0.006, 0.34), (0.36, -0.01, 0.006, 0.34), (-0.02, 0.03, 0.006, 0.26), (0.17, -0.04, 0.36, 0.006)):
            m.box((w, d, 0.001), (x, y, 0.0188), "#2f7f91", bevel=0, seg=1, rot=(0, 0, 2))
        m.box((0.7, 0.045, 0.004), (0.0, 0.27, 0.02), "#dca23c", bevel=0.001, seg=1, rot=(0, 0, -4))
    return m


def plan_tubes():
    """Rulo kâğıt sepeti."""
    m = Model("rulo-sepeti", detail=0.6)
    m.lathe([(0, 0), (0.15, 0), (0.17, 0.4), (0.158, 0.4), (0.14, 0.02), (0, 0.02)], color="#c79a6b", mat="kumas", seg=24)
    for i, (x, y, c) in enumerate(((0.05, 0.03, PAPER), (-0.05, 0.04, "#9ad1c9"), (0.0, -0.06, "#e9e2d2"), (-0.07, -0.04, "#e8b7a0"), (0.08, -0.05, PAPER))):
        m.tube([(x * 0.7, y * 0.7, 0.03), (x * 1.5, y * 1.5, 0.66 + 0.07 * (i % 3))], 0.026, c, seg=12, steps=1)
    return m


def easel():
    m = Model("sovale", detail=0.8)
    for a, b in (((-0.34, 0.12, 0), (-0.05, 0, 1.62)), ((0.34, 0.12, 0), (0.05, 0, 1.62)), ((0, -0.5, 0), (0, -0.02, 1.55))):
        m.tube([a, b], 0.017, WHITE, "ceviz", seg=8, steps=1)
    m.box((0.76, 0.05, 0.03), (0, 0.13, 0.66), WHITE, "ceviz", bevel=0.005)
    with m.at(0, 0.09, 1.08, rx=-6):
        m.box((0.7, 0.028, 0.8), (0, 0, 0), PAPER, bevel=0.004)
        shapes = (("#cc6b4b", -0.12, 0.12, 0.17), ("#2f7f91", 0.14, -0.05, 0.2), ("#dca23c", -0.1, -0.2, 0.11))
        for i, (c, x, z, r) in enumerate(shapes):
            m.cyl(r, 0.0012, (x, 0.0148 + i * 0.0012, z), c, seg=36, bevel=0, rot=(-90, 0, 0))
        m.box((0.02, 0.001, 0.62), (0.02, 0.0192, 0), "#24414a", bevel=0, seg=1, rot=(0, 28, 0))
    return m


def photo_set():
    """Pazarlama çekim köşesi: kavisli fon, ürün kaidesi, softbox ve kamera."""
    m = Model("cekim-kosesi", detail=1.3)
    c = "#eab9a2"
    bm_points = [(0.0, -0.78, 2.05), (0.0, -0.78, 0.45), (0.0, -0.66, 0.12), (0.0, -0.36, 0.012), (0.0, 0.62, 0.012)]
    from kit import smooth_path

    path = smooth_path(bm_points, 7)
    for a, b in zip(path, path[1:]):
        dy, dz = b.y - a.y, b.z - a.z
        length = math.hypot(dy, dz)
        m.box((1.7, length + 0.004, 0.008), (0, (a.y + b.y) / 2, (a.z + b.z) / 2), c, bevel=0, seg=1, rot=(math.degrees(math.atan2(dz, dy)), 0, 0))
    m.tube([(-0.95, -0.8, 2.07), (0.95, -0.8, 2.07)], 0.03, "#e9e2d2", seg=12, steps=1)
    for x in (-0.95, 0.95):
        m.tube([(x, -0.8, 0), (x, -0.8, 2.1)], 0.016, DARK, seg=8, steps=1)
        m.box((0.05, 0.5, 0.03), (x, -0.8, 0.015), DARK, bevel=0.006)
    m.cyl(0.2, 0.42, (-0.12, -0.2, 0.012), PAPER, seg=40, bevel=0.008)
    m.cyl(0.15, 0.24, (0.26, -0.08, 0.012), "#cc6b4b", seg=36, bevel=0.008)
    with m.at(-0.12, -0.2, 0.432):
        m.lathe([(0, 0), (0.05, 0), (0.055, 0.01), (0.055, 0.15), (0.03, 0.19), (0.022, 0.2), (0.022, 0.23), (0, 0.23)], color=TEAL, seg=28)
        m.cyl(0.026, 0.04, (0, 0, 0.225), BRASS, "metal", seg=20)
    m.box((0.12, 0.12, 0.12), (0.26, -0.08, 0.312), "#dca23c", bevel=0.006, rot=(0, 0, 24))
    return m


def softbox():
    m = Model("softbox", detail=0.7)
    for i in range(3):
        a = math.tau * i / 3
        m.tube([(0, 0, 0.42), (0.38 * math.cos(a), 0.38 * math.sin(a), 0.01)], 0.011, DARK, seg=8, steps=1)
    m.tube([(0, 0, 0.1), (0, 0, 1.6)], 0.014, DARK, seg=8, steps=1)
    with m.at(0, 0, 1.62, rx=62):
        m.lathe([(0.06, 0.0), (0.09, 0.02), (0.36, 0.26), (0.37, 0.28), (0.35, 0.28), (0, 0.27)], color=INK, seg=4, rot=(0, 0, 45))
        m.lathe([(0, 0.281), (0.345, 0.281), (0.345, 0.285), (0, 0.285)], color="#fff6e2", mat="isikli", seg=4, rot=(0, 0, 45))
        m.cyl(0.06, 0.12, (0, 0, -0.1), DARK, seg=18)
    return m


def tripod_camera():
    m = Model("kamera", detail=0.7)
    for i in range(3):
        a = math.tau * i / 3 + math.pi / 2
        m.tube([(0.03 * math.cos(a), 0.03 * math.sin(a), 1.12), (0.4 * math.cos(a), 0.4 * math.sin(a), 0.0)], 0.013, DARK, seg=8, steps=1, taper=0.75)
    m.cyl(0.04, 0.09, (0, 0, 1.1), DARK, seg=16)
    m.box((0.17, 0.1, 0.12), (0, 0, 1.26), INK, bevel=0.014, seg=3)
    m.box((0.07, 0.07, 0.035), (0, 0, 1.335), INK, bevel=0.01, seg=3)
    m.cyl(0.048, 0.1, (0, -0.05, 1.26), "#30383b", seg=28, rot=(90, 0, 0))
    m.cyl(0.04, 0.004, (0, -0.148, 1.26), "#5d7f95", "metal", seg=28, bevel=0.001, rot=(90, 0, 0))
    m.cyl(0.012, 0.01, (0.055, 0, 1.318), "#a8432f", seg=12)
    return m


def planner_wall():
    """Yönetim odasının yıllık planı."""
    m = Model("yillik-plan")
    m.box((2.3, 0.022, 1.15), (0, 0, 1.55), "#24414a", bevel=0.006)
    colors = ["#4f8062", "#dca23c", "#cc6b4b", "#2f7f91", "#70569a"]
    for row in range(4):
        z = 1.94 - row * 0.255
        for col in range(3):
            x = 0.76 - col * 0.76
            m.box((0.72, 0.004, 0.23), (x, 0.012, z), "#f4efe5", bevel=0, seg=1)
            m.box((0.2, 0.001, 0.02), (x + 0.23, 0.0148, z + 0.09), INK, bevel=0, seg=1)
            for d in range(24):
                dx, dz = x + 0.31 - (d % 8) * 0.088, z + 0.045 - (d // 8) * 0.058
                filled = m.random.random() < 0.3
                m.box((0.072, 0.001, 0.044), (dx, 0.0148, dz), m.random.choice(colors) if filled else "#dcd5c6", bevel=0, seg=1)
    return m


def filing_cabinet(tone):
    m = Model(f"dosya-dolabi-{tone}", detail=0.8)
    m.box((0.46, 0.55, 1.28), (0, 0, 0.66), tone, bevel=0.01)
    for i in range(4):
        z = 0.2 + i * 0.31
        m.box((0.43, 0.014, 0.295), (0, 0.277, z), shade(tone, 0.12), bevel=0.006)
        m.box((0.14, 0.02, 0.018), (0, 0.29, z + 0.05), BRASS, "metal", bevel=0.005)
        m.box((0.09, 0.003, 0.035), (0, 0.285, z + 0.1), PAPER, bevel=0, seg=1)
    m.box((0.42, 0.5, 0.04), (0, 0, 0.02), DARK, bevel=0.004)
    return m


def executive_desk():
    m = Model("mudur-masasi", detail=1.2)
    y = -0.86
    m.box((2.0, 0.92, 0.045), (0, y, TOP - 0.0225), WHITE, "ceviz", bevel=0.012, seg=3)
    m.box((0.04, 0.82, 0.69), (-0.92, y, 0.35), WHITE, "ceviz", bevel=0.006)
    m.box((0.46, 0.8, 0.6), (0.72, y, 0.395), WHITE, "ceviz", bevel=0.008)
    m.box((0.42, 0.7, 0.09), (0.72, y, 0.045), DARK, bevel=0.004)
    for i in range(3):
        m.box((0.42, 0.014, 0.182), (0.72, y + 0.404, 0.6 - i * 0.192), WHITE, "ceviz", bevel=0.005)
        m.box((0.14, 0.018, 0.014), (0.72, y + 0.417, 0.665 - i * 0.192), BRASS, "metal", bevel=0.004)
    n = 30
    for i in range(n):
        m.box((0.034, 0.02, 0.5), (-0.88 + i * 1.8 / (n - 1), y - 0.37, 0.44), WHITE, "ceviz", bevel=0.005, seg=1)
    m.box((1.84, 0.012, 0.52), (0, y - 0.355, 0.44), "#3a2a20", bevel=0, seg=1)
    m.box((0.95, 0.5, 0.004), (-0.08, y + 0.16, TOP + 0.002), "#24414a", "kumas", bevel=0.0015, seg=1)
    return m


def globe():
    m = Model("kure", detail=0.6)
    m.cyl(0.1, 0.02, (0, 0, 0), WHITE, "ceviz", seg=28)
    m.tube([(0, 0, 0.02), (0, 0, 0.06)], 0.012, BRASS, "metal", seg=10, steps=1)
    m.tube([(0.16 * math.cos(math.radians(a)), 0, 0.21 + 0.16 * math.sin(math.radians(a))) for a in range(-110, 81, 10)], 0.006, BRASS, "metal", seg=8, steps=1)
    m.ball(0.14, (0, 0, 0.21), "#5f98a6", seg=32)
    r = m.random
    for i in range(16):
        a, b = r.uniform(0, math.tau), r.uniform(-1.0, 1.1)
        size = r.uniform(0.02, 0.055)
        p = (0.1405 * math.cos(b) * math.cos(a), 0.1405 * math.cos(b) * math.sin(a), 0.21 + 0.1405 * math.sin(b))
        with m.at(*p, rz=math.degrees(a), ry=90 - math.degrees(b)):
            m.ball((size, size * r.uniform(0.5, 1.1), 0.003), (0, 0, 0), "#c9b077", seg=12)
    return m


def tissue_tray():
    """Toplantı masası için su sürahisi ve bardaklar."""
    m = Model("surahi", detail=0.5)
    m.slab(rounded_rect(0.34, 0.2, 0.03), 0.012, (0, 0, 0), WHITE, "ceviz", bevel=0.004)
    m.lathe([(0, 0), (0.045, 0), (0.05, 0.01), (0.05, 0.1), (0.028, 0.16), (0.034, 0.2), (0.03, 0.2), (0.02, 0.16), (0, 0.15)], (-0.08, 0, 0.012), "#cfe5ea", "cam", seg=24)
    m.cyl(0.046, 0.09, (-0.08, 0, 0.016), "#9cc8d3", "cam", seg=24)
    for x, y in ((0.03, 0.045), (0.105, 0.03), (0.06, -0.045)):
        m.lathe([(0, 0), (0.026, 0), (0.031, 0.085), (0.028, 0.085), (0.023, 0.006), (0, 0.006)], (x, y, 0.012), "#dcebee", "cam", seg=18)
    return m


# Dış mekân


def bench():
    m = Model("bank", detail=0.8)
    for y in (-0.16, 0, 0.16):
        m.box((1.5, 0.13, 0.045), (0, y, 0.45), WHITE, "mese", bevel=0.01)
    for x in (-0.55, 0.55):
        m.box((0.09, 0.42, 0.42), (x, 0, 0.215), "#c9c4b8", bevel=0.012)
    return m


def shrub(size=0.5):
    m = Model(f"cali-{size}", detail=0.7)
    n = 90
    for i in range(n):
        a = i * 2.399
        t = (i + 0.5) / n
        up = math.acos(1 - t)  # Yarım küre
        x, y, z = size * math.sin(up) * math.cos(a), size * math.sin(up) * math.sin(a), size * 0.85 * math.cos(up)
        with m.at(x * 0.72, y * 0.72, z * 0.72, rz=math.degrees(a) - 90, rx=90 - math.degrees(up)):
            m.leaf(size * 0.46, size * 0.24, (LEAF, LEAF2, LEAF3, "#5d8b4c")[i % 4], bend=0.7, fold=0.2, seg=4)
    m.ball((size * 0.6, size * 0.6, size * 0.5), (0, 0, size * 0.12), LEAF3, seg=14)
    return m
