"""
3D-модель YRYS SATELLITE. Размеры — в params.py.

Компоновка взята с 3D-модели сайта (mission-control/src/components/Scene3D.tsx): три уровня на четырёх
шпильках, GPS сверху, антенна LoRa штырём вниз, стропы к четырём верхним углам, выключатель на боку, шильдик YRYS.

Каждая деталь — отдельный объект Part со своими телами. Одинаковые детали имеют общий ключ key и
складываются в одну строку спецификации.
"""
from __future__ import annotations
import hashlib
import math
import pickle
from pathlib import Path
from dataclasses import dataclass, field
import cadquery as cq
from params import *

FONT = font(True)
V = cq.Vector
Z1 = PLATE                    # верх дна
Z2 = Z_DECK2 + PLATE          # верх средней полки
Z3 = Z_DECK3 + PLATE          # верх верхней полки
ZC = H - PLATE                # низ крышки


@dataclass
class Part:
    key: str
    bodies: list                      # [(имя, Shape, цвет)]
    group: str                        # enclosure | upper | middle | lower | fasteners | wiring
    explode: tuple = (0, 0, 0)
    tag: str = ""                     # отличает экземпляры одной детали
    label: tuple | None = None        # точка выноски
    _shape: object = field(default=None, repr=False)

    @property
    def shape(self):
        if self._shape is None:
            s = [b[1] for b in self.bodies]
            self._shape = s[0] if len(s) == 1 else cq.Compound.makeCompound(s)
        return self._shape

    @property
    def name(self):
        return self.key + (f"_{self.tag}" if self.tag else "")


# ═══ Простые тела ═══════════════════════════════════════════════════════════
def box(cx, cy, z, w, d, h):
    return cq.Workplane("XY").box(w, d, h, centered=(True, True, False)).translate((cx, cy, z))

def bx(x0, x1, y0, y1, z0, z1):
    return cq.Workplane("XY").box(x1 - x0, y1 - y0, z1 - z0, centered=False).translate((x0, y0, z0))

def cyl(x, y, z, r, h):
    return cq.Workplane("XY").circle(r).extrude(h).translate((x, y, z))

def cyly(x, y, z, r, h):
    """Цилиндр вдоль +Y от точки y."""
    return cq.Workplane("XZ").circle(r).extrude(-h).translate((x, y, z))

def cylx(x, y, z, r, h):
    return cq.Workplane("YZ").circle(r).extrude(h).translate((x, y, z))

def hexp(x, y, z, af, h, hole=0.0, rot=0):
    w = cq.Workplane("XY").polygon(6, af / math.cos(math.pi / 6)).extrude(h)
    if hole:
        w = w.cut(cq.Workplane("XY").circle(hole / 2).extrude(h))
    return w.rotate((0, 0, 0), (0, 0, 1), rot).translate((x, y, z))

def slot(x, y, z, w, l, h, along="y"):
    s = cq.Workplane("XY").slot2D(l, w, 90 if along == "y" else 0).extrude(h)
    return s.translate((x, y, z))

def csk(x, y, z_face, up=True, depth=PLATE):
    """Отверстие под потайной винт M3: z_face — наружная поверхность, up — тело лежит выше неё."""
    k = 1 if up else -1
    hole = cyl(x, y, z_face - 1 if up else z_face - depth - 1, ROD_HOLE / 2, depth + 2)
    cone = cq.Workplane("XY").circle(CSK_D / 2).workplane(offset=k * 1.7).circle(ROD_HOLE / 2).loft().translate((x, y, z_face))
    return hole.union(cone)

def comp(*wps):
    return cq.Compound.makeCompound([s for w in wps for s in (w.vals() if isinstance(w, cq.Workplane) else [w])])

def solid(w):
    v = w.vals()
    return v[0] if len(v) == 1 else cq.Compound.makeCompound(v)

def quad(a, b):
    return [(a, b), (-a, b), (-a, -b), (a, -b)]

CORNERS = quad(ROD, ROD)
BOSSES = quad(BOSS_X, BOSS_Y)


# ═══ ПЕЧАТНЫЕ ДЕТАЛИ ════════════════════════════════════════════════════════
def lip(z, rear=True):
    """Бортик, который центрирует корпус на дне и крышку на корпусе. Прерван у бобышек и угловых колонн."""
    i = W / 2 - WALL - FIT
    segs = [bx(-36, 36, -i, -i + LIP_T, z, z + LIP_H),
            bx(-i, -i + LIP_T, -50, 50, z, z + LIP_H), bx(i - LIP_T, i, -50, 50, z, z + LIP_H)]
    if rear:
        segs.append(bx(-36, 36, i - LIP_T, i, z, z + LIP_H))
    r = segs[0]
    for s in segs[1:]:
        r = r.add(s)
    return r

def fuse(base, *others):
    for o in others:
        for s in o.vals():
            base = base.union(cq.Workplane(obj=s))
    return base

PDM_H = quad(22, 9)
INA_H = [(-10, 7.5), (10, 7.5)]
PROTO_H4 = quad(PROTO[0] / 2 - 3, PROTO[1] / 2 - 3)

def at(pos, holes):
    return [(pos[0] + a, pos[1] + b) for a, b in holes]

def strap_feet():
    y0 = BANK_POS[1] - BANK[1] / 2 - 0.5 - STRAP_T - STRAP_FOOT / 2
    y1 = BANK_POS[1] + BANK[1] / 2 + 0.5 + STRAP_T + STRAP_FOOT / 2
    return y0, y1

DUCT_FOOT_X = DUCT_X - DUCT_W / 2 - 4      # лапка короба смотрит к середине спутника

def base_plate():
    b = box(0, 0, 0, W, D, PLATE).edges("|Z").fillet(R_OUT)
    b = fuse(b, lip(Z1, rear=False))
    # бобышки под гайки шпилек
    for x, y in CORNERS:
        b = b.union(cyl(x, y, Z1, 6, 4))
    ys = strap_feet()
    for x in STRAP_X:
        for y in ys:
            b = b.union(cyl(x, y, Z1, STRAP_FOOT / 2, 3))
    for x, y in at(PDM_POS, PDM_H) + at(INA_POS, INA_H):
        b = b.union(cyl(x, y, Z1, 4, 5))
    # упоры, чтобы аккумулятор не ездил вдоль X
    x0, x1 = BANK_POS[0] - BANK[0] / 2 - 0.5, BANK_POS[0] + BANK[0] / 2 + 0.5
    for y in (-42, 6):
        b = b.union(bx(x0 - 2, x0, y - 4, y + 4, Z1, Z1 + 10)).union(bx(x1, x1 + 2, y - 4, y + 4, Z1, Z1 + 10))
    # отверстия
    for x, y in CORNERS:
        b = b.cut(cyl(x, y, -1, ROD_HOLE / 2, 12)).cut(hexp(x, y, -0.01, 5.8, 2.81))
    for x, y in BOSSES + [(-31, 67), (31, 67)]:
        b = b.cut(csk(x, y, 0))
    for x in STRAP_X:
        for y in ys:
            b = b.cut(cyl(x, y, 1, INSERT_D / 2, 6))
    for x, y in at(PDM_POS, PDM_H):
        b = b.cut(cyl(x, y, 3, INSERT_D / 2, 6))
    for x, y in at(INA_POS, INA_H):
        b = b.cut(cyl(x, y, 3, 3.5 / 2, 6))
    for s in (-1, 1):
        b = b.cut(csk(s * DUCT_FOOT_X, DUCT_Y, 0))
    b = b.cut(cyl(*SMA, -1, SMA_HOLE / 2, 5))
    # пары прорезей под стяжки
    for x, y in ((52, 22), (52, -38), (-20, -64), (24, -64)):
        b = b.cut(box(x - 3, y, -1, 2, 5, 5)).cut(box(x + 3, y, -1, 2, 5, 5))
    return solid(b)

def boss_col(x, y, z0, z1, taper_down=False):
    """Бобышка у передней/задней стенки; верхние имеют скос 45° снизу — печатаются без поддержек."""
    s = 1 if y > 0 else -1
    yi = D / 2 - WALL
    b = bx(x - BOSS_W / 2, x + BOSS_W / 2, min(s * (yi - BOSS_W), s * (yi + 0.5)), max(s * (yi - BOSS_W), s * (yi + 0.5)), z0, z1)
    if taper_down:
        t = (cq.Workplane("YZ").polyline([(s * (yi + 0.5), z0), (s * (yi - BOSS_W), z0), (s * (yi + 0.5), z0 - BOSS_W - 0.5)]).close()
             .extrude(BOSS_W).translate((x - BOSS_W / 2, 0, 0)))
        b = b.union(t)
    return b

def shell():
    z0, z1 = Z1, ZC
    i = W / 2 - WALL
    outer = box(0, 0, z0, W, D, z1 - z0).edges("|Z").fillet(R_OUT)
    inner = box(0, 0, z0 - 1, 2 * i, 2 * i, z1 - z0 + 2).edges("|Z").fillet(R_OUT - WALL)
    b = outer.cut(inner)
    # усиленные углы: перегородка под 45° превращает угол в полую колонну
    room = box(0, 0, z0, 2 * i + 0.4, 2 * i + 0.4, z1 - z0).edges("|Z").fillet(R_OUT - WALL)
    dist = (2 * i - CORNER_LEG) / math.sqrt(2)
    for a in (45, 135, 225, 315):
        web = bx(dist - WALL, dist, -30, 30, z0, z1).rotate((0, 0, 0), (0, 0, 1), a).intersect(room)
        b = b.union(web)
    for x, y in BOSSES:
        b = b.union(boss_col(x, y, z0, z0 + BOSS_H)).union(boss_col(x, y, z1 - BOSS_H, z1, True))
    for x, y in BOSSES:
        b = b.cut(cyl(x, y, z0 - 1, INSERT_D / 2, 7)).cut(cyl(x, y, z1 - 6, INSERT_D / 2, 7))
    # вырез под сервисную панель
    b = b.cut(bx(-SP_W / 2, SP_W / 2, i - 0.5, D / 2 + 1, z0 - 1, z0 + SP_H))
    # вентиляционные щели
    for k in range(VENT_N):
        y = (k - (VENT_N - 1) / 2) * VENT_PITCH
        s = cq.Workplane("YZ").slot2D(VENT_L, VENT_W, 90).extrude(W + 10).translate((-W / 2 - 5, y, VENT_Z))
        b = b.cut(s)
    # углубление под шильдик
    b = b.cut(bx(-BADGE_W / 2 - 0.2, BADGE_W / 2 + 0.2, -D / 2 - 1, -D / 2 + BADGE_T, BADGE_Z - BADGE_H / 2 - 0.2, BADGE_Z + BADGE_H / 2 + 0.2))
    return solid(b)

def cover():
    b = box(0, 0, ZC, W, D, PLATE).edges("|Z").fillet(R_OUT)
    b = fuse(b, lip(ZC - LIP_H))
    for x, y in CORNERS:
        b = b.union(cyl(x, y, ZC - 2, 6, 2.5))
    for x, y in CORNERS:
        b = b.cut(cyl(x, y, ZC - 5, ROD_HOLE / 2, 12))
    for x, y in BOSSES:
        b = b.cut(csk(x, y, H, up=False))
    return solid(b)

def deck(z, slots, windows, ribs=(), holes=(), tie=()):
    b = box(0, 0, z, DECK, DECK, PLATE).edges("|Z").fillet(R_OUT)
    for r in ribs:
        b = b.union(bx(*r, z + PLATE, z + PLATE + 4))
    for x, y in CORNERS:
        b = b.cut(cyl(x, y, z - 1, ROD_HOLE / 2, 5))
    for s in (-1, 1):   # проход жгута в короб и винт короба
        b = b.cut(box(s * DUCT_X, DUCT_Y - 1, z - 1, DUCT_W - 2 * DUCT_T, 7, 5))
        b = b.cut(cyl(s * DUCT_FOOT_X, DUCT_Y, z - 1, ROD_HOLE / 2, 5))
    for x, y in slots:
        b = b.cut(slot(x, y, z - 1, 2.8, 8, 5))
    for x, y in holes:
        b = b.cut(cyl(x, y, z - 1, ROD_HOLE / 2, 5))
    for x0, x1, y0, y1 in windows:
        w = bx(x0, x1, y0, y1, z - 1, z + 4).edges("|Z").fillet(2)
        b = b.cut(w)
    for x, y in tie:
        b = b.cut(box(x, y - 3, z - 1, 5, 2, 5)).cut(box(x, y + 3, z - 1, 5, 2, 5))
    return solid(b)

LORA_H = [(-12.5, 10), (-12.5, -10)]
IMU_H = [(-7.6, 5.4), (7.6, 5.4)]
SD_H = quad(16, 9.3)
GPS_H = quad(15, 10)
ANT_H = quad(14.5, 14.5)
SMALL_HOLES = [(-5, 3.2), (5, 3.2)]
MAG_HOLES = [(-6.4, 3.4), (6.4, 3.4)]

def deck2():
    sl = at(LORA_POS, LORA_H) + at(IMU_POS, IMU_H) + at((SD_POS[0] - 2, SD_POS[1]), SD_H)
    win = [(-2, 26, -36, -8), (30, 52, -36, -8), (-2, 26, 2, 36), (30, 52, 2, 36),
           (-30, -4, -58, -50),                                  # проход коаксиального кабеля к антенне
           (-46, -24, 23, 33), (-44, -28, -36, -26)]
    return deck(Z_DECK2, sl, win, holes=at(PROTO_POS, PROTO_H4), tie=((10, 55), (-15, -16), (58, 0)))

def deck3():
    sl = at(GPS_POS, GPS_H) + at(GPS_ANT_POS, ANT_H) + at(BME_POS, SMALL_HOLES) + at(BMP_POS, SMALL_HOLES) + at(MAG_POS, MAG_HOLES)
    win = [(-10, 10, -10, 10), (-18, 2, 33, 43), (-46, -24, -52, -34), (42, 58, 18, 40), (42, 58, -40, -18), (-58, -36, 14, 40)]
    # кабельный канал: от короба вдоль правой стороны и поперёк к датчикам
    ribs = [(25, 26.6, -8, 46), (37, 38.6, 6, 46), (37, 38.6, -30, -6), (-44, 14, -20.6, -19), (-44, -8, -30, -28.4), (8, 37, -30, -28.4)]
    return deck(Z_DECK3, sl, win, ribs, tie=((15, 55),))

def strap():
    """Скоба аккумулятора: подобрана под BANK, для другого аккумулятора перепечатывается только она."""
    y0, y1 = BANK_POS[1] - BANK[1] / 2 - 0.5, BANK_POS[1] + BANK[1] / 2 + 0.5
    zt = Z1 + BANK_PAD + BANK[2] + 0.5
    b = bx(-STRAP_W / 2, STRAP_W / 2, y0 - STRAP_T, y1 + STRAP_T, 6, zt + STRAP_T).edges("|X and >Z").fillet(3)
    b = b.cut(bx(-STRAP_W, STRAP_W, y0, y1, 5, zt))
    b = b.union(bx(-STRAP_W / 2, STRAP_W / 2, y0 - STRAP_T - STRAP_FOOT, y0 - 0.5, 6, 9)).union(
        bx(-STRAP_W / 2, STRAP_W / 2, y1 + 0.5, y1 + STRAP_T + STRAP_FOOT, 6, 9))
    for y in strap_feet():
        b = b.cut(cyl(0, y, 5, ROD_HOLE / 2, 6))
    return solid(b)

def service_panel():
    f = 0.25
    x, z1 = SP_W / 2 - f, Z1 + SP_H - f
    yi = D / 2 - WALL
    b = bx(-x, x, yi, D / 2, Z1, z1).union(bx(-x, x, yi - 10, yi + 0.5, Z1, Z1 + 8))
    for s in (-1, 1):
        b = b.cut(cyl(s * 31, 67, Z1 - 1, INSERT_D / 2, 7))
    b = b.cut(bx(SW_X - 4.4, SW_X + 4.4, yi - 1, D / 2 + 1, SP_Z - 6.7, SP_Z + 6.7))
    for ux in (USB1_X, USB2_X):
        b = b.cut(bx(ux - 4.8, ux + 4.8, yi - 1, D / 2 + 1, SP_Z - 2, SP_Z + 2))
        for dz in (-9.5, 9.5):
            b = b.cut(cyly(ux, yi - 1, SP_Z + dz, 1.4, 5))
    for tx, t in ((SW_X, "PWR"), (USB1_X, "CHG"), (USB2_X, "DATA")):
        # надписи читаются снаружи, со стороны +Y
        g = cq.Workplane("XZ", origin=(0, 0, 0)).text(t, 4, 0.8, font="Liberation Sans", fontPath=FONT, kind="bold")
        g = g.rotate((0, 0, 0), (0, 0, 1), 180).translate((tx, D / 2 - 0.4, SP_Z + 17.5))
        b = b.cut(g)
    return solid(b)

def duct():
    """Кабельный короб П-образного сечения с лапками на обоих концах. Симметричен: один чертёж на все три места."""
    w, d, t, h = DUCT_W, DUCT_D, DUCT_T, SPAN
    b = bx(-w / 2, w / 2, -d / 2, d / 2, 0, h).cut(bx(-w / 2 + t, w / 2 - t, -d / 2 - 1, d / 2 - t, -1, h + 1))
    for z in (0, h - 3):
        b = b.union(bx(w / 2 - 0.5, w / 2 + 8, -d / 2, d / 2, z, z + 3))
    b = b.cut(cyl(w / 2 + 4, 0, -1, ROD_HOLE / 2, h + 2))
    for z in (h * 0.25, h * 0.5, h * 0.75):
        for x in (-3, 3):
            b = b.cut(bx(x - 1, x + 1, d / 2 - t - 1, d / 2 + 1, z - 2.5, z + 2.5))
    return solid(b)

def gps_tray(z):
    b = box(0, 0, z, 35, 35, 2.5).edges("|Z").fillet(3)
    for s in (-1, 1):
        b = b.union(box(s * 13.4, 0, z + 2.5, 1.4, 12, 1.5)).union(box(0, s * 13.4, z + 2.5, 12, 1.4, 1.5))
    for x, y in ANT_H:
        b = b.cut(cyl(x, y, z - 1, 1.4, 5))
    return solid(b.translate((*GPS_ANT_POS, 0)))

def badge():
    y = -D / 2
    pl = bx(-BADGE_W / 2, BADGE_W / 2, y, y + BADGE_T, BADGE_Z - BADGE_H / 2, BADGE_Z + BADGE_H / 2)
    def tx(t, size, dz):
        return (cq.Workplane("XZ").text(t, size, BADGE_RISE, font="Liberation Sans", fontPath=FONT, kind="bold")
                .translate((0, y, BADGE_Z + dz)))
    line = bx(-44, 44, y - BADGE_RISE, y, BADGE_Z - 11.2, BADGE_Z - 9.6)
    return solid(pl), comp(tx("YRYS", 34, 9), line, tx("SATELLITE", 13, -20))


# ═══ ПОКУПНЫЕ ДЕТАЛИ ════════════════════════════════════════════════════════
class Mod:
    """Модуль на плате. Координаты деталей — от центра платы, z — от её верха."""
    def __init__(s, size, pos, z, color, holes=(), hole_d=2.8, t=PCB_T):
        s.pos, s.z, s.t = pos, z, t
        b = box(0, 0, 0, size[0], size[1], t)
        if min(size[:2]) > 8:
            b = b.edges("|Z").fillet(1)
        for x, y in holes:
            b = b.cut(cyl(x, y, -1, hole_d / 2, t + 2))
        s.b = {}
        s.order = []
        s.add("pcb", b.translate((0, 0, -t)), color)

    def add(s, name, w, color):
        w = w.translate((*s.pos, s.z + s.t))
        for v in w.vals():
            s.b.setdefault((name, color), []).append(v)
        return s

    def chip(s, x, y, w, d, h=1.0, name="chip"):
        """Микросхема с выводами по двум сторонам."""
        s.add(name, box(x, y, 0.1, w, d, h), "chip")
        n = max(2, int(d / 1.27))
        for i in range(n):
            yy = y + (i - (n - 1) / 2) * 1.27
            for k in (-1, 1):
                s.add(name + "_pins", box(x + k * (w / 2 + 0.4), yy, 0, 0.8, 0.4, 0.3), "steel")
        return s

    def smd(s, pts):
        for i, (x, y) in enumerate(pts):
            s.add("smd", box(x, y, 0, 1.6, 0.8, 0.6), "tan" if i % 2 else "chip")
        return s

    def header(s, x, y, n, along="x"):
        """Штыревой разъём 2,54 мм, штырями вверх. Возвращает точки штырей."""
        L = n * 2.54
        w, d = (L, 2.5) if along == "x" else (2.5, L)
        s.add("header", box(x, y, 0, w, d, 2.5), "chip")
        out = []
        for i in range(n):
            o = (i - (n - 1) / 2) * 2.54
            px, py = (x + o, y) if along == "x" else (x, y + o)
            s.add("pins", box(px, py, 2.5, 0.64, 0.64, 6), "gold")
            s.add("pins", box(px, py, -s.t - 1.2, 0.64, 0.64, 1.2), "gold")
            out.append((s.pos[0] + px, s.pos[1] + py, s.z + s.t + 2.5))
        return out

    def term(s, x, y, side=1, n=2):
        """Винтовая клемма 5,08 мм. Провода входят со стороны side·Y."""
        s.add("terminal", box(x, y, 0, 5.08 * n, 8, 10), "term")
        out = []
        for i in range(n):
            px = x + (i - (n - 1) / 2) * 5.08
            s.add("terminal_screws", cyl(px, y, 10, 1.7, 0.4), "steel")
            out.append((s.pos[0] + px, s.pos[1] + y + side * 4, s.z + s.t + 3.5))
        return out

    def bodies(s):
        return [(n, v[0] if len(v) == 1 else cq.Compound.makeCompound(v), c) for (n, c), v in s.b.items()]


def screw(x, y, z, d, L, head="pan", up=True):
    """Винт. z — плоскость под головкой (для потайного — наружная поверхность). up: головка сверху."""
    k = -1 if up else 1
    if head == "pan":
        hd, hh = (5.5, 2.0) if d == 3 else (4.5, 1.7)
        w = cq.Workplane("XY").circle(d / 2).extrude(k * L).union(cq.Workplane("XY").circle(hd / 2).extrude(-k * hh))
        w = w.cut(cq.Workplane("XY").workplane(offset=-k * hh).polygon(6, d * 0.75).extrude(k * hh * 0.55))
    else:
        w = cq.Workplane("XY").circle(d / 2).extrude(k * L)
        w = w.union(cq.Workplane("XY").circle(3.0).workplane(offset=k * 1.5).circle(d / 2).loft())
        w = w.cut(cq.Workplane("XY").polygon(6, 2.3).extrude(k * 1.0))
    return solid(w.translate((x, y, z)))


def wire(pts, r=0.65):
    path = cq.Workplane("XY").spline([V(*p) for p in pts], tangents=None)
    p0, p1 = V(*pts[0]), V(*pts[1])
    e = cq.Edge.makeSpline([V(*p) for p in pts])
    pl = cq.Plane(origin=p0, normal=e.tangentAt(0))
    return solid(cq.Workplane(pl).circle(r).sweep(cq.Workplane(obj=e)))


def dupont(pins, r=0.65):
    """Колодка Dupont на ряд штырей; внутри — отверстия под штыри."""
    xs, ys = [p[0] for p in pins], [p[1] for p in pins]
    z = pins[0][2]
    w = box((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, z, max(xs) - min(xs) + 2.44, max(ys) - min(ys) + 2.44, 14)
    for x, y, _ in pins:
        w = w.cut(box(x, y, z - 1, 0.7, 0.7, 8))
    return solid(w)


def build(cache=True) -> list[Part]:
    """Построить все детали. Результат кешируется, пока не изменились model.py и params.py."""
    here = Path(__file__).parent
    h = hashlib.sha1((here / "model.py").read_bytes() + (here / "params.py").read_bytes()).hexdigest()[:16]
    f = here / ".cache" / f"{h}.pkl"
    if cache and f.exists():
        return pickle.loads(f.read_bytes())
    parts = _build()
    if cache:
        f.parent.mkdir(exist_ok=True)
        for old in f.parent.glob("*.pkl"):
            old.unlink()
        f.write_bytes(pickle.dumps(parts))
    return parts


def _build() -> list[Part]:
    P: list[Part] = []
    add = lambda *a, **k: (P.append(Part(*a, **k)), P[-1])[1]
    EN = 270                                     # сдвиг корпуса вбок на разнесённом виде
    fasten = lambda key, shp, color, tag, ex: add(key, [(key, shp, color)], "fasteners", ex, tag)

    # ── корпус ──
    add("base", [("base", base_plate(), "gray")], "lower", (0, 0, 0), label=(66, -20, 3))
    add("shell", [("shell", shell(), "black")], "enclosure", (EN, 0, 0))
    add("cover", [("cover", cover(), "gray")], "enclosure", (EN, 0, 60))
    bp, bt = badge()
    add("badge", [("badge_plate", bp, "gray"), ("badge_letters", bt, "orange")], "enclosure", (EN, -70, 0))
    add("service_panel", [("service_panel", service_panel(), "orange")], "lower", (0, 90, 0))
    add("deck2", [("deck_middle", deck2(), "gray")], "middle", (0, 0, 110), label=(36, -56, Z2))
    add("deck3", [("deck_upper", deck3(), "gray")], "upper", (0, 0, 220), label=(58, -48, Z3))
    st = cq.Workplane(obj=strap())
    for i, x in enumerate(STRAP_X):
        add("strap", [("strap", solid(st.translate((x, 0, 0))), "orange")], "lower", (0, 0, 62), str(i + 1))
    du = cq.Workplane(obj=duct())
    left = solid(du.translate((-DUCT_X, DUCT_Y, Z1)))
    rot = du.rotate((0, 0, 0), (0, 1, 0), 180).translate((DUCT_X, DUCT_Y, SPAN))
    add("duct", [("duct", left, "orange")], "lower", (0, 0, 40), "lower_left")
    add("duct", [("duct", solid(rot.translate((0, 0, Z1))), "orange")], "lower", (0, 0, 40), "lower_right")
    add("duct", [("duct", solid(rot.translate((0, 0, Z2))), "orange")], "middle", (0, 0, 160), "upper_right")
    zt = Z3 + RISER_H
    add("gps_tray", [("gps_tray", gps_tray(zt), "orange")], "upper", (0, 0, 275))
    for i, (x, y) in enumerate(CORNERS):
        p = cyl(x, y, H, 8, 3).edges(">Z").chamfer(1).cut(cyl(x, y, H - 1, ROD_HOLE / 2, 6))
        add("lug_pad", [("lug_pad", solid(p), "orange")], "enclosure", (EN, 0, 80), str(i + 1))
    # теплоизоляция
    i0 = W / 2 - WALL
    zv = VENT_Z - VENT_L / 2 - 8
    fp = [bx(-54, 54, -i0, -i0 + FOAM_T, 28, 172), bx(-54, 54, i0 - FOAM_T, i0, 52, 172),
          bx(-i0, -i0 + FOAM_T, -54, 54, 8, zv), bx(i0 - FOAM_T, i0, -54, 54, 8, zv)]
    for n, w, ex in zip(("front", "rear", "left", "right"), fp, ((0, 0, 0), (0, 40, 0), (-0, 0, 0), (0, 0, 0))):
        add("foam_" + n, [("foam_" + n, solid(w), "foam")], "enclosure", (EN + ex[0], ex[1], -190), "")

    # ── нижний уровень: питание ──
    bx0, by0 = BANK_POS
    zb = Z1 + BANK_PAD
    add("bank_pad", [("pad", solid(box(bx0, by0, Z1, 80, 50, BANK_PAD)), "chip")], "lower", (0, 0, 14))
    xe = bx0 + BANK[0] / 2
    zc = zb + BANK[2] / 2
    ya, yc = by0 - 10, by0 + 10
    bank = box(bx0, by0, zb, *BANK).edges("|X").fillet(6)
    bank = bank.cut(bx(xe - 14, xe + 1, ya - 6.2, ya + 6.2, zc - 2.5, zc + 2.5)).cut(bx(xe - 8, xe + 1, yc - 4.6, yc + 4.6, zc - 1.7, zc + 1.7))
    leds = comp(*[cyl(bx0 - 3 + 3 * i, by0, zb + BANK[2], 0.7, 0.2) for i in range(4)])
    add("bank", [("power_bank", solid(bank), "bank"), ("leds", leds, "white")], "lower", (0, 0, 34))
    m = Mod(PDM, PDM_POS, Z1 + 5, "pcb_green", PDM_H, ROD_HOLE)
    t_out, t_sw, t_in = m.term(-12.5, 5.5), m.term(0, 5.5), m.term(12.5, 5.5)
    m.add("fuse", box(-6, -6, 0, 20, 5, 6), "chip").add("fuse_caps", comp_w(cylx(-15, -6, 6, 2.2, 5), cylx(-2, -6, 6, 2.2, 5)), "steel")
    m.add("fuse_glass", cylx(-10, -6, 6, 2.0, 8), "wwhite")
    m.add("cap", cyl(11, -5, 0, 4, 11), "blue").smd([(20, -3), (20, -5), (5, -2), (-20, -2)])
    add("pdm", m.bodies(), "lower", (0, 0, 40))
    m = Mod(INA, INA_POS, Z1 + 5, "pcb_purple", INA_H)
    h_ina = m.header(0, -9, 6)
    t_ina = m.term(0, 5)
    m.chip(-6, -2.5, 3, 3).add("shunt", box(5, -2.5, 0, 6.3, 3.2, 0.7), "chip").smd([(-10, -2), (-1, -4), (-1, -1)])
    add("ina219", m.bodies(), "lower", (0, 0, 40))
    # датчик температуры DS18B20 прижат к торцу аккумулятора
    xd = bx0 - BANK[0] / 2
    ds = cyl(0, 0, 0, 2.4, 4.7).intersect(bx(-3, 1.3, -3, 3, 0, 5)).translate((xd - 1.3, by0, 16))
    legs = [box(xd - 1.6, by0 + o, 7, 0.45, 0.45, 9) for o in (-1.27, 0, 1.27)]
    add("ds18b20", [("body", solid(ds), "chip"), ("leads", comp(*legs), "steel")], "lower", (-25, 0, 34))
    # выключатель и разъёмы на сервисной панели
    yo, yi = D / 2, D / 2 - WALL
    ex = (0, 125, 0)
    sw = bx(SW_X - 5.3, SW_X + 5.3, yo, yo + 1.6, SP_Z - 7.6, SP_Z + 7.6).union(bx(SW_X - 4.3, SW_X + 4.3, yi - 11, yo + 0.5, SP_Z - 6.5, SP_Z + 6.5))
    rk = cq.Workplane("YZ").polyline([(yo + 1.6, SP_Z - 5.5), (yo + 4.2, SP_Z - 5.5), (yo + 2.2, SP_Z), (yo + 2.2, SP_Z + 5.5), (yo + 1.6, SP_Z + 5.5)]).close().extrude(6).translate((SW_X - 3, 0, 0))
    tabs = comp(*[bx(SW_X - 2.4, SW_X + 2.4, yi - 17, yi - 11, SP_Z + dz - 0.4, SP_Z + dz + 0.4) for dz in (-3.5, 3.5)])
    add("switch", [("body", solid(sw), "chip"), ("rocker", solid(rk), "red"), ("tabs", tabs, "steel")], "lower", ex)
    for tag, ux in (("charge", USB1_X), ("data", USB2_X)):
        fl = bx(ux - 6, ux + 6, yi - 2, yi, SP_Z - 13, SP_Z + 13)
        for dz in (-9.5, 9.5):
            fl = fl.cut(cyly(ux, yi - 3, SP_Z + dz, 1.25, 4))
        fl = fl.union(bx(ux - 5.5, ux + 5.5, yi - 16, yi - 2, SP_Z - 6, SP_Z + 6))
        mt = bx(ux - 4.5, ux + 4.5, yi - 1, yo - 0.2, SP_Z - 1.6, SP_Z + 1.6).edges("|Y").fillet(1.5)
        mt = mt.cut(bx(ux - 4.1, ux + 4.1, yi + 0.0, yo + 1, SP_Z - 1.2, SP_Z + 1.2).edges("|Y").fillet(1.1)).cut(bx(ux - 9, ux + 9, yi - 3, yi, SP_Z - 5, SP_Z + 5))
        tg = bx(ux - 3.2, ux + 3.2, yi, yo - 0.8, SP_Z - 0.35, SP_Z + 0.35)
        add("usb_panel", [("body", solid(fl), "chip"), ("shell", solid(mt), "steel"), ("tongue", solid(tg), "chip")], "lower", ex, tag)
        for k, dz in enumerate((-9.5, 9.5)):
            s = cq.Workplane("XZ").circle(1.25).extrude(4.4).union(cq.Workplane("XZ").workplane(offset=0).circle(2.25).extrude(-1.7))
            fasten("scr_m25x5", solid(s.translate((ux, yo, SP_Z + dz))), "steel", f"usb_{tag}{k}", (0, 150, 0))
    # антенна LoRa
    sx, sy = SMA
    ex = (0, 0, -45)
    j = hexp(sx, sy, Z1, 8, 2).union(cyl(sx, sy, -8, 3.1, 13)).union(cyl(sx, sy, 5, 2.4, 8))
    add("sma", [("connector", solid(j), "brass"), ("nut", solid(hexp(sx, sy, -2.2, 8, 2.2, 6.2)), "brass")], "lower", (0, 0, -22))
    cup = cyl(sx, sy, -12, 4.6, 9.6).cut(cyl(sx, sy, -8.1, 3.12, 6))
    rub = cyl(sx, sy, -27, 4, 15).faces("<Z").chamfer(1.5)
    wh = cyl(sx, sy, -12 - WHIP_L, 1.1, WHIP_L - 15)
    add("antenna", [("sma_plug", solid(cup), "brass"), ("rubber", solid(rub), "chip"), ("whip", solid(wh), "chip")], "lower", ex)

    # ── средний уровень: управление и связь ──
    zp = Z2 + PROTO_H
    ex = (0, 0, 135)
    m = Mod(PROTO, PROTO_POS, zp, "pcb_green", PROTO_H4, ROD_HOLE)
    x0 = -29.0     # колонка разъёмов I2C (локально)
    i2c = m.header(x0, -8, 20, "y")
    h_sd, h_lora = m.header(-19, -29, 6, "y"), m.header(-19, -8, 8, "y")
    h_gps, h_ow = m.header(-19, 10, 4, "y"), m.header(-19, 21, 3, "y")
    t_p = m.term(-16, 36.5)
    pads = []
    for ix in range(2):
        for iy in range(30):
            pads.append(box(27.5 + ix * 2.54, (iy - 14.5) * 2.54, 0, 1.7, 1.7, 0.05))
    m.add("pads", comp_w(*pads), "gold")
    m.add("cap", cyl(-6, 34, 0, 3.2, 8), "blue").add("cap", cyl(2, 34, 0, 3.2, 8), "blue")
    m.smd([(-12, -30), (-12, -26), (-12, -10), (-12, -6), (-12, 10), (-12, 14)])
    off = (ESP_POS[0] - PROTO_POS[0], ESP_POS[1] - PROTO_POS[1])
    ey = -12.0 - PROTO_POS[1]
    epos = (ESP_POS[0], -12.0)
    for sx_ in (-1, 1):
        f = box(off[0] + sx_ * 11.43, ey - 1, 0, 2.5, 15 * 2.54, 8.5)
        for i in range(15):
            f = f.cut(box(off[0] + sx_ * 11.43, ey - 1 + (i - 7) * 2.54, 1.5, 0.7, 0.7, 8))
        m.add("socket", f, "chip")
    add("proto", m.bodies(), "middle", ex)
    ze = zp + PCB_T + 8.5 + 2.5
    m = Mod(ESP, epos, ze, "pcb_black", quad(12, 25.2), 2.6)
    for sx_ in (-1, 1):
        m.add("header", box(sx_ * 11.43, -1, -PCB_T - 2.5, 2.5, 15 * 2.54, 2.5), "chip")
        for i in range(15):
            y = -1 + (i - 7) * 2.54
            m.add("pins", box(sx_ * 11.43, y, -PCB_T - 8.5, 0.6, 0.6, 6), "gold").add("pins", cyl(sx_ * 11.43, y, 0, 0.7, 0.8), "gold")
    m.add("wroom_pcb", box(0, -14.75, 0, 18, 25.5, 0.8), "pcb_black").add("wroom_shield", box(0, -11.8, 0.8, 15.8, 17.6, 2.4).edges("|Z").fillet(1), "steel")
    for k in range(5):      # антенна Wi-Fi: меандр на плате модуля
        m.add("trace", box(-6 + k * 3, -24.3, 0.8, 0.6, 4, 0.05), "gold").add("trace", box(-4.5 + k * 3 if k < 4 else 6, -26.0 if k % 2 else -22.6, 0.8, 3.0 if k < 4 else 0.6, 0.6, 0.05), "gold")
    m.chip(-1, 7.5, 5, 5, name="usb_uart").add("ldo", box(5.5, 7, 0, 3.5, 6.5, 1.6), "chip")
    m.add("usb", box(0, 24.6, 0, 7.6, 5.6, 2.7), "steel")
    for bx_ in (-8, 8):
        m.add("button", box(bx_, 21, 0, 4, 3, 1.6), "steel").add("button_cap", cyl(bx_, 21, 1.6, 0.8, 0.6), "chip")
    m.smd([(-6, 13), (-3, 13), (1, 13), (4, 13), (-6, 2.5), (5, 1.8), (-1, 1.8)]).add("led", box(8, 14, 0, 1.6, 0.8, 0.7), "red")
    add("esp32", m.bodies(), "middle", (0, 0, 165))
    zs = Z2 + SMALL_H
    m = Mod(LORA, LORA_POS, zs, "pcb_blue", LORA_H)
    p_lora = m.header(12.6, 0, 8, "y")
    m.add("ra02_pcb", box(0.5, 0, 0, 17, 16, 0.8), "pcb_blue").add("ra02_shield", box(1.5, 0, 0.8, 12.5, 12.5, 2.2), "steel")
    m.add("ipex", cyl(-6.2, -5.5, 0.8, 1.3, 1.2), "gold").smd([(-12, 3), (-12, 0), (-12, -3)])
    for i in range(8):
        for s_ in (-1, 1):
            m.add("castellation", box(-6.5 + i * 2, s_ * 8.3, 0, 1, 0.6, 0.8), "gold")
    add("lora", m.bodies(), "middle", ex)
    m = Mod(IMU, IMU_POS, zs, "pcb_blue", IMU_H)
    p_imu = m.header(0, -6.2, 8)
    m.chip(0, 0.6, 4, 4, 0.9).smd([(-6, 0), (-6, -2), (6, 0), (6, -2), (0, 5)])
    add("imu", m.bodies(), "middle", ex)
    m = Mod(SD, SD_POS, zs, "pcb_blue", [(a - 2, b) for a, b in SD_H])
    p_sd = m.header(18.6, 0, 6, "y")
    m.add("socket", box(-10, 0, 0, 15, 13.8, 1.9), "steel").add("card", box(-19.0, 0, 0.6, 3.0, 11, 0.8), "chip")
    m.chip(3, -2, 4, 5).add("ldo", box(9, 4, 0, 3.5, 6, 1.6), "chip").smd([(3, 6), (8, -4), (8, -6), (12, -3)])
    add("sd", m.bodies(), "middle", ex)

    # ── верхний уровень: навигация и датчики воздуха ──
    ex = (0, 0, 245)
    m = Mod(GPS, GPS_POS, Z3 + SMALL_H, "pcb_blue", GPS_H)
    p_gps = m.header(0, -11, 4)
    m.add("neo6m", box(3, 1, 0, 16, 12.2, 2.4), "steel").add("battery", cyl(-10, 2, 0, 3.4, 1.6), "steel")
    m.add("ipex", cyl(-9, 8, 0, 1.3, 1.2), "gold").chip(-9, -5, 3, 3).smd([(13.5, 0), (13.5, 3), (-4, 9), (0, 10)])
    add("gps", m.bodies(), "upper", ex)
    za = zt + 2.5
    L, B, T = GPS_ANT
    gx, gy = GPS_ANT_POS
    add("gps_ant", [("pcb", solid(box(gx, gy, za, L, B, 0.8)), "pcb_blue"), ("ceramic", solid(box(gx, gy, za + 0.8, L, B, T).edges("|Z").chamfer(1)), "ceramic"),
                    ("patch", solid(box(gx, gy, za + 0.8 + T, 18, 18, 0.1).edges("|Z").chamfer(1.5)), "steel"), ("feed", solid(cyl(gx + 1.8, gy, za + 0.9 + T, 0.9, 0.4)), "gold")],
        "upper", (0, 0, 295))
    def small(key, pos, h, can, color):
        m = Mod(BME, pos, Z3 + h, color, SMALL_HOLES)
        p = m.header(0, -4.2, 4)
        m.add("sensor", box(0, 3.4, 0, *can), "steel").add("port", cyl(0.6, 3.9, can[2], 0.3, 0.05), "chip").smd([(-1.8, 0), (1.8, 0)])
        add(key, m.bodies(), "upper", ex)
        return p
    p_bme = small("bme280", BME_POS, BME_H, (2.5, 2.5, 0.93), "pcb_purple")
    p_bmp = small("bmp280", BMP_POS, BMP_H, (2.0, 2.5, 0.95), "pcb_blue")
    m = Mod(MAG, MAG_POS, Z3 + MAG_H, "pcb_blue", MAG_HOLES)
    p_mag = m.header(0, -4.8, 5)
    m.chip(0, 2.6, 3, 3).smd([(-3.4, -1), (3.4, -1), (0, -1.4)])
    add("mag", m.bodies(), "upper", ex)

    # ── крепёж ──
    def mount(holes, z_deck, h, size, ex, tag, z_pcb_t=PCB_T, below=True):
        """Стойка внутренняя резьба–внутренняя и два винта: сверху через плату, снизу через полку."""
        d, L, af = (3, 6, 5.5) if size == 3 else (2.5, 5, 5.0)
        ks = "scr_m3x6" if size == 3 else "scr_m25x5"
        zt_ = z_deck + PLATE
        for i, (x, y) in enumerate(holes):
            so = hexp(x, y, zt_, af, h, d)
            fasten(f"so_{'m3' if size == 3 else 'm25'}_{h:g}", solid(so), "nylon" if size != 3 else "brass", f"{tag}{i}", (0, 0, ex - 12))
            fasten(ks, screw(x, y, zt_ + h + z_pcb_t, d, L), "steel", f"{tag}{i}t", (0, 0, ex + 14))
            fasten(ks, screw(x, y, z_deck, d, L, up=False), "steel", f"{tag}{i}b", (0, 0, ex - 40))
    mount(at(PROTO_POS, PROTO_H4), Z_DECK2, PROTO_H, 3, 135, "proto")
    for pos, hs, tag in ((LORA_POS, LORA_H, "lora"), (IMU_POS, IMU_H, "imu"), ((SD_POS[0] - 2, SD_POS[1]), SD_H, "sd")):
        mount(at(pos, hs), Z_DECK2, SMALL_H, 2.5, 135, tag)
    mount(at(GPS_POS, GPS_H), Z_DECK3, SMALL_H, 2.5, 245, "gps")
    mount(at(GPS_ANT_POS, ANT_H), Z_DECK3, RISER_H, 2.5, 275, "ant", 2.5)
    mount(at(BME_POS, SMALL_HOLES), Z_DECK3, BME_H, 2.5, 245, "bme")
    mount(at(BMP_POS, SMALL_HOLES), Z_DECK3, BMP_H, 2.5, 245, "bmp")
    mount(at(MAG_POS, MAG_HOLES), Z_DECK3, MAG_H, 2.5, 245, "mag")
    for i, (x, y) in enumerate(at(PDM_POS, PDM_H)):
        fasten("scr_m3x6", screw(x, y, Z1 + 5 + PCB_T, 3, 6), "steel", f"pdm{i}", (0, 0, 54))
        fasten("ins_m3", ring(x, y, Z1 + 1, INSERT_D, 3, INSERT_L), "brass", f"pdm{i}", (0, 0, 20))
    for i, (x, y) in enumerate(at(INA_POS, INA_H)):
        fasten("scr_m25x5", screw(x, y, Z1 + 5 + PCB_T, 2.5, 5), "steel", f"ina{i}", (0, 0, 54))
        fasten("ins_m25", ring(x, y, Z1 + 1, 3.5, 2.5, INSERT_L), "brass", f"ina{i}", (0, 0, 20))
    for i, x in enumerate(STRAP_X):
        for j_, y in enumerate(strap_feet()):
            fasten("scr_m3x6", screw(x, y, 9, 3, 6), "steel", f"strap{i}{j_}", (0, 0, 80))
            fasten("ins_m3", ring(x, y, 2, INSERT_D, 3, INSERT_L), "brass", f"strap{i}{j_}", (0, 0, 12))
    for i, (x, y) in enumerate(BOSSES):
        fasten("scr_m3x8c", screw(x, y, 0, 3, 8, "csk", up=False), "steel", f"base{i}", (0, 0, -25))
        fasten("ins_m3", ring(x, y, Z1, INSERT_D, 3, INSERT_L), "brass", f"base{i}", (EN, 0, -12))
        fasten("scr_m3x8c", screw(x, y, H, 3, 8, "csk"), "steel", f"cover{i}", (EN, 0, 90))
        fasten("ins_m3", ring(x, y, ZC - INSERT_L, INSERT_D, 3, INSERT_L), "brass", f"cover{i}", (EN, 0, 25))
    for s in (-1, 1):
        fasten("scr_m3x8c", screw(s * 31, 67, 0, 3, 8, "csk", up=False), "steel", f"sp{s}", (0, 0, -25))
        fasten("ins_m3", ring(s * 31, 67, Z1, INSERT_D, 3, INSERT_L), "brass", f"sp{s}", (0, 90, -12))
        x = s * DUCT_FOOT_X
        fasten("scr_m3x10c", screw(x, DUCT_Y, 0, 3, 10, "csk", up=False), "steel", f"duct{s}", (0, 0, -25))
        fasten("nut_m3", solid(hexp(x, DUCT_Y, Z1 + 3, 5.5, 2.4, 3)), "steel", f"ductl{s}", (0, 0, 52))
    # верхние лапки коробов: слева — короб+полка, справа — короб+полка+короб
    fasten("scr_m3x10", screw(-DUCT_FOOT_X, DUCT_Y, Z2, 3, 10), "steel", "ductul", (0, 0, 125))
    fasten("scr_m3x12", screw(DUCT_FOOT_X, DUCT_Y, Z2 + 3, 3, 12), "steel", "ductur", (0, 0, 125))
    fasten("scr_m3x10", screw(DUCT_FOOT_X, DUCT_Y, Z3, 3, 10), "steel", "ducttop", (0, 0, 235))
    for z, t, e in ((Z_DECK2 - 3, "a", 95), (Z_DECK2 - 3, "b", 95), (Z_DECK3 - 3, "c", 205)):
        x = -DUCT_FOOT_X if t == "a" else DUCT_FOOT_X
        fasten("nut_m3", solid(hexp(x, DUCT_Y, z - 2.4, 5.5, 2.4, 3)), "steel", f"ductu{t}", (0, 0, e))
    # шпильки, гайки, шайбы, рым-гайки
    for i, (x, y) in enumerate(CORNERS):
        fasten("rod", solid(cyl(x, y, 0.3, ROD_D / 2, 209.7)), "brass", str(i), (0, 0, 0))
        fasten("nut_m3", solid(hexp(x, y, 0.3, 5.5, 2.4, 3)), "steel", f"rod{i}a", (0, 0, -15))
        fasten("nut_m3", solid(hexp(x, y, 7, 5.5, 2.4, 3)), "steel", f"rod{i}b", (0, 0, 18))
        for k, (z, e) in enumerate(((Z_DECK2, 110), (Z_DECK3, 220))):
            fasten("wash_m3", ring(x, y, z - 0.5, 7, 3.2, 0.5), "steel", f"r{i}{k}u", (0, 0, e - 10))
            fasten("nut_m3", solid(hexp(x, y, z - 2.9, 5.5, 2.4, 3)), "steel", f"r{i}{k}u", (0, 0, e - 18))
            fasten("wash_m3", ring(x, y, z + PLATE, 7, 3.2, 0.5), "steel", f"r{i}{k}o", (0, 0, e + 10))
            fasten("nut_m3", solid(hexp(x, y, z + PLATE + 0.5, 5.5, 2.4, 3)), "steel", f"r{i}{k}o", (0, 0, e + 18))
        fasten("wash_m3", ring(x, y, H + 3, 7, 3.2, 0.5), "steel", f"top{i}", (EN, 0, 98))
        z = H + 3.5
        a = 45 if x * y > 0 else -45                     # проушины смотрят на центр, туда идут стропы
        tor = cq.Workplane(obj=cq.Solid.makeTorus(5.2, 1.5, V(0, 0, 12.2), V(0, 1, 0)))
        ey_ = cyl(0, 0, 0, 3.8, 7.5).union(tor).cut(cyl(0, 0, -1, ROD_D / 2, 7.5)).rotate((0, 0, 0), (0, 0, 1), a).translate((x, y, z))
        fasten("eye_nut", solid(ey_), "steel", str(i), (EN, 0, 105))

    P += wiring(dict(i2c=i2c, sd=h_sd, lora=h_lora, gps=h_gps, ow=h_ow, tp=t_p, p_lora=p_lora, p_imu=p_imu, p_sd=p_sd, p_gps=p_gps,
                     p_bme=p_bme, p_bmp=p_bmp, p_mag=p_mag, h_ina=h_ina, t_ina=t_ina, t_out=t_out, t_sw=t_sw, t_in=t_in, xe=xe, ya=ya, yc=yc, zc=zc, xd=xd, by0=by0, ze=ze, epos=epos))
    return P


def ring(x, y, z, od, id_, h):
    return solid(cq.Workplane("XY").circle(od / 2).circle(id_ / 2).extrude(h).translate((x, y, z)))

def comp_w(*wps):
    return cq.Workplane(obj=wps[0].val()).newObject([v for w in wps for v in w.vals()])


# ═══ ПРОВОДКА ═══════════════════════════════════════════════════════════════
WCOL = ["red", "wblack", "yellow", "blue", "green", "wwhite", "violet", "orange"]

def wiring(c) -> list[Part]:
    """Жгуты. Маршрут — точки сплайна; номера ножек ESP32 нигде не заданы, это решает электронщик."""
    out = []
    dx, dy = DUCT_X, DUCT_Y
    def harness(key, a, b, via, lane, cols=None, housings=True):
        """Жгут между двумя колодками Dupont. lane — место жгута в коробе (dx, dy)."""
        bodies = []
        n = len(a)
        if housings:
            bodies += [("housing", comp(dupont(a), dupont(b)), "chip")]
        for i in range(n):
            o = (i - (n - 1) / 2) * 1.4
            pa, pb = a[i], b[i]
            pts = [(pa[0], pa[1], pa[2] + 14), (pa[0], pa[1], pa[2] + 18)]
            pts += [(x + (o + lane[0]) * ox, y + o * oy + (lane[1] if y == dy - 2.5 else 0), z + o * oz) for x, y, z, ox, oy, oz in via]
            pts += [(pb[0], pb[1], pb[2] + 18), (pb[0], pb[1], pb[2] + 14)]
            bodies.append((f"wire{i + 1}", wire(pts), (cols or WCOL)[i]))
        out.append(Part(key, bodies, "wiring"))
    port = lambda k: c["i2c"][4 * k:4 * k + 4]
    # верхние датчики: колонка I2C → правый короб → канал на верхней полке
    up = lambda ly: [(8, 44, 112, .6, 0, .6), (dx - 3, 45.5 - ly, 112, .4, 0, .6), (dx, dy - 2.5, 126, 1, 0, 0), (dx, dy - 2.5, 140, 1, 0, 0)]
    harness("w_bmp", port(4), c["p_bmp"], up(3.0) + [(32, 40, 150, 1, 0, 0), (34, 14, 158, .6, .5, 0), (44, -6, 176, .5, .3, .6)], (0, 2.8))
    harness("w_bme", port(3), c["p_bme"], up(2.3) + [(31, 36, 146, 1, 0, 0), (31, 0, 144, .8, 0, 0), (18, -24, 146, 0, .8, 0), (-4, -24.5, 144, 0, 1, 0), (-28, -24.5, 144.5, 0, 1, 0), (-46, -18, 160, 1, 0, .3)], (0, 2.3))
    harness("w_mag", port(2), c["p_mag"][:4], up(1.0) + [(33, 34, 144.5, 1, 0, 0), (32, 4, 145.0, 1, 0, 0), (24, -25, 146.0, 0, 1, 0), (10, -36, 158, 0, 1, .5)], (0, 1.0))
    harness("w_gps", c["gps"], c["p_gps"], up(-0.3) + [(30, 47, 156, 1, 0, 0), (12, 32, 172, .3, 1, .5)], (0, -0.3))
    # средний уровень
    harness("w_imu", port(1), c["p_imu"][:4], [(-14, -18, 106, 0, 1, .6), (-28, -11, 102, 0, 1, .6)], (0, 0))
    harness("w_lora", c["lora"], c["p_lora"], [(-4, -20, 110, 0, 1, .4), (-18, -28, 106, 0, 1, .4)], (0, 0))
    harness("w_sd", c["sd"], c["p_sd"], [(0, -12, 114, 0, 1, .4), (-10, 14, 110, 0, 1, .4)], (0, 0))
    # INA219 → правый нижний короб → колонка I2C
    harness("w_ina", c["h_ina"][:4], port(0), [(36, 34, 42, 1, 0, 0), (dx, dy - 2.5, 52, 1, 0, 0), (dx, dy - 2.5, 70, 1, 0, 0), (30, 47, 88, .6, 0, .8), (4, 47.5, 104, .4, 0, .8), (-16, 20, 112, .6, 0, .5), (-15, -24, 110, .6, 0, .5)], (0, 2))
    # DS18B20: левый нижний короб
    pts, bodies = c["ow"], [("housing", dupont(c["ow"]), "chip")]
    for i in range(3):
        o = (i - 1) * 1.4
        pb = pts[i]
        bodies.append((f"wire{i + 1}", wire([(c["xd"] - 1.6, c["by0"] + (i - 1) * 1.27, 7), (c["xd"] - 3, c["by0"] + 3 + o, 5.5), (c["xd"] - 5, 2 + o, 12), (-52 + o, 30, 30), (-dx + 1 + o, dy - 0.6, 46), (-dx + 1 + o, dy - 1, 71), (-26 + o, 48, 92), (-6 + o, 38, 108), (pb[0], pb[1], pb[2] + 18), (pb[0], pb[1], pb[2] + 14)]), ["red", "yellow", "wblack"][i]))
    out.append(Part("w_ds", bodies, "wiring"))
    # силовая линия 5 В: PDM → INA219 (разрыв плюса) и PDM → левый короб → макетная плата
    a, b = c["t_out"], c["tp"]
    pw = []
    for i, col in enumerate(("red", "wblack")):
        lx = -dx - 2.9 + i * 2.1
        pw.append((f"wire{i + 1}", wire([a[i], (a[i][0] - 1, a[i][1] + 1.6, a[i][2] + .5), (-33 - 1.5 * i, 48.4, 25), (lx, dy - 2, 40), (lx, dy - 2, 56), (lx + 1, dy - 2, 73), (-27, 52 + 2 * i, 90), (-2, 52 + 2 * i, 92), (b[i][0], b[i][1] + 5, b[i][2] + 2), b[i]], 0.9), col))
    out.append(Part("w_5v", pw, "wiring"))
    s, n = c["t_sw"], c["t_ina"]
    out.append(Part("w_sw", [
        ("wire1", wire([s[0], (s[0][0], 50.5, 14), (SW_X + 3, 51.5, 18), (SW_X, 53.0, SP_Z - 3.5), (SW_X, 55.5, SP_Z - 3.5)], 0.9), "red"),
        ("wire2", wire([(SW_X, 55.5, SP_Z + 3.5), (SW_X, 52.8, SP_Z + 3.7), (SW_X + 5, 50, 36), (8, 46, 36), (22, 48.5, 27), (n[0][0], n[0][1] + 1.4, n[0][2] + 1.5), n[0]], 0.9), "red"),
        ("wire3", wire([n[1], (n[1][0] - 1, n[1][1] + 1.4, n[1][2] + 1.5), (31.5, 48.4, 20), (22, 47.4, 28), (10, 47.5, 33), (0, 50.5, 24), (s[1][0], s[1][1] + 2.5, s[1][2] + 1.5), s[1]], 0.9), "orange")], "wiring"))
    # кабели USB
    xe, ya, yc, zc = c["xe"], c["ya"], c["yc"], c["zc"]
    pa = bx(xe, xe + 18, ya - 8, ya + 8, zc - 4, zc + 4).edges("|X").fillet(1.5)
    ma = bx(xe - 12, xe, ya - 6, ya + 6, zc - 2.25, zc + 2.25)
    ti = c["t_in"]
    x1 = xe + 18
    cab = wire([(x1, ya, zc), (x1 + 4, ya + 1, zc + 1), (x1 + 8, ya + 10, zc + 12), (60, 10, 38), (40, 30, 44), (14, 46, 34), (4, 50.4, 22), (3.0, 50.2, 16.2)], 1.5)
    tails = [(f"tail{i}", wire([(3.0 + (i - .5) * 1.6, 50.2, 16.2), ((ti[1 - i][0] + 3.0) / 2, 50, 13.6), (ti[1 - i][0], ti[1 - i][1] + 1.2, ti[1 - i][2]), (ti[1 - i][0], ti[1 - i][1], ti[1 - i][2])], 0.7), ("wblack", "red")[i]) for i in range(2)]
    out.append(Part("w_bank", [("plug", solid(pa), "chip"), ("plug_metal", solid(ma), "steel"), ("cable", cab, "wblack"), *tails], "wiring"))
    pc = bx(xe, xe + 17, yc - 5.5, yc + 5.5, zc - 3.2, zc + 3.2).edges("|X").fillet(2)
    mc = bx(xe - 6.5, xe, yc - 4.2, yc + 4.2, zc - 1.3, zc + 1.3).edges("|X").fillet(1.2)
    x1 = xe + 17
    yb = D / 2 - WALL - 16
    cab = wire([(USB1_X, yb, SP_Z), (USB1_X, yb - 3, SP_Z + 1.5), (10, 47, 44), (34, 36, 50), (58, 14, 34), (x1 + 8.5, 0, 20), (x1 + 4, yc, zc), (x1, yc, zc)], 1.5)
    out.append(Part("w_chg", [("plug", solid(pc), "chip"), ("plug_metal", solid(mc), "steel"), ("cable", cab, "wblack")], "wiring"))
    ex_, ey_ = c["epos"]
    zu = c["ze"] + PCB_T + 1.35
    y0 = ey_ + 27.4
    pm = bx(ex_ - 5.3, ex_ + 5.3, y0 + 1.0, y0 + 17, zu - 3.4, zu + 3.4).edges("|Y").fillet(1.5)
    cab = wire([(USB2_X, yb, SP_Z), (USB2_X + 1, yb - 4, SP_Z + 4), (31.5, 48.2, 46), (dx - 1.5, dy - 3, 60), (dx - 1.5, dy - 3.2, 73), (dx - 1, dy - 7, 84), (ex_, y0 + 24, zu - 3), (ex_, y0 + 20, zu), (ex_, y0 + 17, zu)], 1.5)
    out.append(Part("w_usb", [("plug", solid(pm), "chip"), ("cable", cab, "wblack")], "wiring"))
    # коаксиальные кабели
    lx, ly = LORA_POS[0] - 6.2, LORA_POS[1] - 5.5
    zl = Z2 + SMALL_H + PCB_T + 2.0
    out.append(Part("w_coax_lora", [("ipex", solid(cyl(lx, ly, zl, 1.4, 1.2)), "gold"),
        ("coax", wire([(lx, ly, zl + 1.2), (lx, ly - 1, zl + 5), (lx + 5, -48, zl + 6), (-22, -54, 76), (-16, -54.5, 64), (-6, -57, 34), (SMA[0], SMA[1], 20), (SMA[0], SMA[1], 13)], 0.7), "chip")], "wiring"))
    gx, gy = GPS_POS[0] - 9, GPS_POS[1] + 8
    zg = Z3 + SMALL_H + PCB_T + 1.2
    za = Z3 + RISER_H + 2.5 + 0.4
    out.append(Part("w_coax_gps", [("ipex", solid(cyl(gx, gy, zg, 1.4, 1.2)), "gold"),
        ("coax", wire([(gx, gy, zg + 1.2), (gx, gy - 1, zg + 5), (gx + 3, gy - 12, zg + 10), (-7, 22, za + 3), (-8, 17, za + 1.2), (-8, 12.5, za + 0.4)], 0.7), "chip")], "wiring"))
    return out
