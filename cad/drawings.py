"""
Комплект чертежей A3: PDF (один файл и по листам), DXF, DWG.
Запуск: python drawings.py [номер листа ...]
DWG делает программа dxf2dwg из LibreDWG. Путь к ней — в переменной DXF2DWG; без неё DWG пропускается.
"""
import math
import os
import shutil
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
import multiprocessing as mp
from pathlib import Path
from reportlab.pdfgen import canvas
import model
from bom import B, NO, PRINTED, mass_table, key_of, MODKEY
from params import *
from sheet import Sheet, View, A3, X0, X1, Y0, Y1, TBH, num, tw
import cadquery as cq

OUT = Path(__file__).parent / "out" / "drawings"
P = model.build()
BY = {p.name: p for p in P}
ROWS, TOTAL, CG = mass_table(P)
MASS = {r["key"]: r["unit"] for r in ROWS}
m1 = lambda k: num(MASS[k], 0 if MASS[k] >= 20 else 1)
i2 = W / 2 - WALL
EXT = [p for p in P if (p.group == "enclosure" and not p.key.startswith("foam")) or p.key in ("base", "service_panel", "switch", "usb_panel", "antenna", "sma", "eye_nut")
       or p.name.startswith(("scr_m3x8c", "scr_m3x10c", "wash_m3_top", "scr_m25x5_usb"))]
FAST = ("rod", "scr", "nut", "wash", "eye_nut", "so_", "ins")
is_fast = lambda p: p.key.startswith(FAST)
T = "TBD"

# углы и шаг штриховки: соседние детали различаются
HATCH = {"shell": (45, 2.2), "base": (135, 2.2), "cover": (135, 2.2), "deck2": (45, 1.6), "deck3": (45, 1.6), "strap": (45, 1.2), "bank": (135, 3.5), "bank_pad": (45, 0.8),
         "gps_tray": (45, 1.2), "duct": (135, 1.2), "service_panel": (45, 1.4), "badge": (135, 1.0), "lug_pad": (45, 1.0), "gps_ant": (135, 1.0)}
def hatch_of(p):
    if p.key.startswith("foam"): return (60, 4.5)
    return HATCH.get(p.key, (135, 0.9))

def sec(s, parts, pt, view, at, k, center):
    cut = [(p.shape, *hatch_of(p)) for p in parts if not is_fast(p)]
    d0 = pt; n = {"front": 1, "top": 2, "bottom": 2, "left": 0, "right": 0, "rear": 1}[view]
    sg = {"front": 1, "top": -1, "bottom": 1, "left": 1, "right": -1, "rear": -1}[view]
    un = []
    for p in parts:
        if is_fast(p):
            b = p.shape.BoundingBox(); lo, hi = [(b.xmin, b.xmax), (b.ymin, b.ymax), (b.zmin, b.zmax)][n]
            c = (lo + hi) / 2
            if sg * (c - pt[n]) >= -0.01: un.append(p.shape)
    return s.section(cut, pt, view, at, k, center, un)

def cutmark(s, v, a, b, vert, letter, ln=8):
    """Обозначение секущей плоскости: a — вдоль линии от, до; b — положение."""
    for q, d in ((a[0], -1), (a[1], 1)):
        p1 = v.p(b, q) if vert else v.p(q, b)
        p2 = (p1[0], p1[1] + d * ln) if vert else (p1[0] + d * ln, p1[1])
        s.line(p1, p2, "FRAME")
        yield p2

def holes_table(s, x, y, rows, title="Таблица отверстий / Hole table", w=(13, 18, 18, 42)):
    s.text((x, y + 2.2), title, 2.9, bold=True)
    return s.table(x, y, list(w), [("№", "X", "Y", "Отверстие")] + rows, 2.4, 4.4, aligns=["c", "r", "r", "l"])

def label_holes(s, v, rows, dx=2.4, dy=1.6):
    for no, x, y, _ in rows:
        fx, fy = float(str(x).replace(",", ".")), float(str(y).replace(",", "."))
        q = v.p(fx, fy)
        s.text((q[0] + dx, q[1] + dy), no, 2.0, layer="DIM", bold=True)

def spread(s, items, x, hi, lo, gap, r=4.2):
    """Столбец номеров позиций: каждый у своей детали, но не ближе gap друг к другу."""
    items = sorted(items, key=lambda t: -t[0][1]); ys, y = [], hi + gap
    for t, _ in items: y = min(y - gap, t[1]); ys.append(y)
    for i in range(len(ys) - 1, -1, -1): ys[i] = max(ys[i], lo); lo = ys[i] + gap
    for (t, n), y in zip(items, ys): s.balloon(t, (x, y), n, r)

def H_(prefix, pts, desc):
    return [(f"{prefix}{i + 1}", num(x, 2), num(y, 2), desc) for i, (x, y) in enumerate(pts)]


# ═══ СБОРОЧНЫЕ ЧЕРТЕЖИ ══════════════════════════════════════════════════════
def s01():
    s = Sheet("YRYS-00-01", "Спутник. Общий вид", "Satellite. General views", "1:2", "см. спецификацию", num(TOTAL, 0))
    sh = [p.shape for p in EXT]
    k, yc = 0.5, 213
    c = {"right": 60, "front": 160, "left": 262, "rear": 360}
    V = {n: s.view(sh, n, (x, yc), k, hidden=False, center=(0, 100)) for n, x in c.items()}
    for n, t in (("right", "Вид справа / Right"), ("front", "Вид спереди / Front"), ("left", "Вид слева / Left"), ("rear", "Вид сзади / Rear")):
        V[n].title(t, 66)
    f = V["front"]
    f.dimv(0, H, -75, -44, shift=12); f.dimh(-75, 75, 0, -57, shift=-20)
    zt = BY["eye_nut_0"].shape.BoundingBox().zmax
    f.dimv(H, zt, 75, 44, xb=60, txt=""); s.text((f.at[0] + 46, f.p(0, (H + zt) / 2)[1] - 1), f"{num(zt - H)} TBD", 2.8, layer="DIM"); f.dimv(-12 - WHIP_L, 0, 0, 44, xb=75, txt=num(WHIP_L + 12), suf=" TBD")
    f.dimv(BADGE_Z - BADGE_H / 2, BADGE_Z + BADGE_H / 2, 56, 44)
    f.dimh(-BADGE_W / 2, BADGE_W / 2, BADGE_Z - BADGE_H / 2, -23)
    for q, z, l in ((f, 100, "B"), (f, 160, "D"), (f, 30, "C")):
        for i, p2 in enumerate(cutmark(s, q, (-81, 81), z, False, l, 5)):
            s.arrow((p2[0], p2[1] - 5), -90, 2.5); s.line(p2, (p2[0], p2[1] - 3), "THIN")
            s.text((p2[0] + (-2.6 if i == 0 else 2.6), p2[1] - 1.5), l, 3.5, "c", bold=True)
    l = V["left"]
    y0 = -(VENT_N - 1) / 2 * VENT_PITCH
    l.dimh(-VENT_PITCH * 3, VENT_PITCH * 3, VENT_Z - 14, 10, txt=f"{VENT_N - 1}×{num(VENT_PITCH)}={num(VENT_PITCH * (VENT_N - 1))}")
    l.dimv(0, VENT_Z, -75, 44, xb=27); s.text((l.at[0] + 2.5, l.at[1] + 5), f"{VENT_N} щелей", 2.5); s.text((l.at[0] + 2.5, l.at[1] + 1), f"{num(VENT_W)}×{num(VENT_L)}, 2 стенки", 2.5)
    l.cl(0, VENT_Z, rx=36, ry=20)
    r = V["rear"]
    r.dimh(-SP_W / 2, SP_W / 2, 3, -57, shift=-10); r.dimv(3, 3 + SP_H, -SP_W / 2, -43)
    r.dimv(0, SP_Z, 60, 43, xb=22)
    for v in V.values():
        v.cl(0, 100, ry=108)
    s.note(25, 60, ["1. Габарит 150×150×200 — без рым-гаек, антенны и букв шильдика (0,6 мм).", "2. TBD — размер покупного изделия, уточнить после измерения.",
                    f"3. Масса {num(TOTAL, 0)} г расчётная: печатные детали — по объёму, модули — типовые.", f"4. Центр тяжести (расчёт): X {num(CG[0])}; Y {num(CG[1])}; Z {num(CG[2])} мм от дна.",
                    "5. Разрезы: A–A — лист 3, B–B и C–C — лист 4, D–D — лист 5."])
    return s

def s02():
    s = Sheet("YRYS-00-02", "Спутник. Виды сверху, снизу, изометрия", "Satellite. Top, bottom, isometric", "1:1 (1:2; 1:2,5)", "см. спецификацию", num(TOTAL, 0))
    sh = [p.shape for p in EXT]
    t = s.view(sh, "top", (122, 190), 1, hidden=False)
    t.title("Вид сверху / Top   M 1:1", 86)
    t.dimh(-75, 75, -75, -103); t.dimh(-ROD, ROD, -ROD, -94); t.dimh(-BOSS_X, BOSS_X, -BOSS_Y, -85)
    t.dimv(-75, 75, -75, -96); t.dimv(-ROD, ROD, -ROD, -88); t.dimv(-BOSS_Y, BOSS_Y, BOSS_X, 98)
    for x, y in model.CORNERS: t.cl(x, y, 10)
    for x, y in model.BOSSES: t.cl(x, y, 5)
    s.leader(t.p(*[ROD + 5.6, ROD + 5.6]), (204, 262), "подвес, 4 шт.", 2.8)
    s.leader(t.p(75 - 1.75, -75 + 1.75), (t.at[0] + 82, t.at[1] - 78), f"4×R{num(R_OUT)}", 2.8)
    for i, p2 in enumerate(cutmark(s, t, (-79, 79), 0, False, "A", 5)):
        s.arrow((p2[0], p2[1] + 6), 90, 3); s.line(p2, (p2[0], p2[1] + 4), "THIN"); s.text((p2[0], p2[1] - 5), "A", 4.5, "c", bold=True)
    b = s.view(sh, "bottom", (268, 216), 0.5, hidden=False)
    b.title("Вид снизу / Bottom   M 1:2", 60)
    s.leader(b.m((SMA[0], SMA[1], 0)), (274, 265), f"Антенна SMA: X {num(SMA[0])}; Y {num(SMA[1])}\nотв. Ø{num(SMA_HOLE)} TBD", 2.6)
    v = s.view([p.shape for p in EXT if p.key != "antenna"], "iso", (360, 142), 0.4, hidden=False, center=(0, 65))
    v.title("Изометрия / Isometric   M 1:2,5", 84, "антенна не показана")
    s.table(25, 74, [62, 62], [("Параметр", "Значение"), ("Корпус, мм", f"{num(W)}×{num(D)}×{num(H)}"), ("Стенка корпуса / дно, крышка, полки, мм", f"{num(WALL)} / {num(PLATE)}"),
        ("Внутренний объём, мм", f"{num(2 * i2)}×{num(2 * i2)}×{num(H - 2 * PLATE)}"), ("Высота отсеков (низ / середина / верх), мм", f"{num(Z_DECK2 - PLATE)} / {num(Z_DECK3 - Z_DECK2 - PLATE)} / {num(H - 2 * PLATE - Z_DECK3)}"),
        ("Шпильки, шаг, мм", f"4×M3, {num(2 * ROD)}×{num(2 * ROD)}"), ("Масса, г (расчёт)", num(TOTAL, 0)), ("Центр тяжести X; Y; Z, мм", f"{num(CG[0])}; {num(CG[1])}; {num(CG[2])}"), ("Материал корпуса", "PETG, FDM-печать")], 2.4, 5)
    return s

def s03():
    s = Sheet("YRYS-00-03", "Разрез A–A продольный", "Longitudinal section A–A", "1:1", "см. спецификацию", num(TOTAL, 0))
    v = sec(s, [p for p in P if p.group != "wiring"], (0, 0, 0), "front", (122, 138), 1, (0, 100))
    v.title("A–A", 138)
    v.cl(0, 100, ry=118)
    zs = [0, 3, Z_DECK2, Z_DECK2 + 3, Z_DECK3, Z_DECK3 + 3, H - 3, H]
    for a, b in zip(zs[1:-1:2], zs[2::2]): v.dimv(a, b, 62 if a > 3 else 75, 86, xb=62 if b < 190 else 75)
    v.dimv(Z_DECK2, Z_DECK2 + 3, 62, 86); v.dimv(Z_DECK3, Z_DECK3 + 3, 62, 86)
    v.dimv(0, Z_DECK2, 75, 95, xb=62); v.dimv(Z_DECK2, Z_DECK3, 62, 95); v.dimv(0, 200, 75, 104)
    v.dimh(-75, 75, 0, -112); v.dimh(-75, -i2, 60, -106, txt=num(WALL)) ; v.dimh(-ROD, ROD, 0.3, -106)
    q = lambda x, z: v.p(x, z)
    L = [("lug_pad", q(-55, 201.5)), ("cover", q(-68, 198.5)), ("bme280", q(-51, 157)), ("deck3", q(-60, 139.5)), ("foam_side", q(-69.5, 120)), ("shell", q(-73.7, 104)), ("imu", q(-40, 79)), ("deck2", q(-55, 70.5)), ("rod", q(-55, 50)), ("strap", q(-34, 28)), ("bank", q(-20, 15)), ("base", q(-63, 1.5))]
    R = [("eye_nut", q(55, 214)), ("gps_ant", q(8, 171)), ("gps_tray", q(12, 167.2)), ("bmp280", q(51, 157)), ("esp32", q(36, 95)), ("proto", q(20, 80.8)), ("duct", q(36, 60)), ("bank_pad", q(10, 3.5)), ("nut_m3", q(55, 8.2))]
    spread(s, [(t, NO[k]) for k, t in L], 30, 275, 26, 10)
    spread(s, [(t, NO[k]) for k, t in R], 246, 275, 68, 10)
    keys = sorted({k for k, _ in L} | {k for k, _ in R}, key=lambda k: NO[k])
    s.table(262, 280, [11, 74, 58], [("№", "Наименование", "Name")] + [(NO[k], B[k][0], B[k][1]) for k in keys], 2.4, 5, aligns=["c", "l", "l"])
    s.note(262, 156, ["1. Плоскость A–A проходит через центр спутника, Y = 0.", "2. Шпильки, винты, гайки и стойки не рассечены (ISO 128).", "3. Провода и жгуты не показаны — см. лист 12.",
                     "4. Полки держатся на гайках: их высоту можно менять,", "    когда будут измерены настоящие модули.", "5. Высота аккумулятора до 40 мм проходит без изменений", "    корпуса — перепечатать только скобы поз. 7."])
    return s

def s04():
    s = Sheet("YRYS-00-04", "Разрезы B–B и C–C поперечные", "Transverse sections B–B, C–C", "1:1", "см. спецификацию", num(TOTAL, 0))
    ps = [p for p in P if p.group != "wiring" and p.key != "antenna"]
    a = sec(s, ps, (0, 0, 100), "top", (112, 180), 1, (0, 0)); a.title("B–B   (Z = 100), средний уровень", 91)
    b = sec(s, ps, (0, 0, 30), "top", (312, 180), 1, (0, 0)); b.title("C–C   (Z = 30), нижний уровень", 91)
    for v in (a, b):
        v.cl(0, 0, 80); v.dimh(-75, 75, -75, -84)
    b.dimv(-75, 75, -75, -86); a.dimh(-i2, i2, 0, -93); a.dimh(i2, 75, 20, 80); a.dimh(-i2, -i2 + FOAM_T, 40, 80)
    bl = lambda v, items, x: spread(s, [(v.p(*t), NO[k]) for k, t in items], x, 250, 98, 12)
    bl(a, [("foam_rear", (45, 69)), ("duct", (42, 56)), ("proto", (57, 36)), ("esp32", (45, 5)), ("shell", (73.7, -20)), ("foam_side", (69, -30)), ("rod", (55, -55)), ("foam_front", (40, -69))], 202)
    bl(a, [("sd", (-50, 28)), ("imu", (-44, -2)), ("lora", (-40, -31)), ("deck2", (-58, -52))], 31)
    s.balloon(b.p(-22, 66), (226, 264), NO["switch"])
    bl(b, [("service_panel", (33, 74)), ("usb_panel", (22, 62)), ("duct", (30.2, 56)), ("ina219", (43, 40)), ("pdm", (12, 30)), ("strap", (14, -5)), ("bank", (30, -30)), ("sma", (0, -60))], 401)
    s.note(25, 60, ["1. B–B: вид сверху на среднюю полку поз. 4.", "    MicroSD поз. 26, IMU поз. 17 и LoRa поз. 23 — слева.", "2. C–C: вид сверху на платформу питания поз. 1.", "3. Провода не показаны.", "4. Все детали отстоят от стенок корпуса: корпус",
                    "    снимается вверх, не задевая электронику."])
    s.text((130, 56), "Номера позиций — по спецификации, листы 10–11.", 2.6)
    return s

def module_rows(level):
    ks = {"lower": ["bank", "pdm", "ina219", "ds18b20"], "middle": ["proto", "esp32", "lora", "imu", "sd"], "upper": ["gps", "gps_ant", "bme280", "bmp280", "mag"]}[level]
    rows = []
    for k in ks:
        p = BY[k]
        pcb = p.bodies[0][1].BoundingBox()
        c = ((pcb.xmin + pcb.xmax) / 2, (pcb.ymin + pcb.ymax) / 2, pcb.zmin)
        rows.append((NO[k], B[k][0], num(c[0]), num(c[1]), num(c[2]), f"{num(pcb.xlen)}×{num(pcb.ylen)}×{num(p.shape.BoundingBox().zlen)}"))
    return rows

def s05():
    s = Sheet("YRYS-00-05", "Разрез D–D. Координаты модулей", "Section D–D. Module positions", "1:1", "см. спецификацию", num(TOTAL, 0))
    ps = [p for p in P if p.group != "wiring" and p.key != "antenna"]
    a = sec(s, ps, (0, 0, 160), "top", (112, 180), 1, (0, 0)); a.title("D–D   (Z = 160), верхний уровень", 87)
    a.cl(0, 0, 80); a.dimh(-75, 75, -75, -84); a.dimv(-75, 75, -75, -86)
    a.dimv(-VENT_PITCH * 3, VENT_PITCH * 3, 75, 84, txt=f"{VENT_N - 1}×{num(VENT_PITCH)}={num(VENT_PITCH * 6)}")
    s.leader(a.p(75, 27 + 2), (196, 262), f"щели {num(VENT_W)} мм,\nслева и справа", 2.6)
    s.leader(a.p(-51, -4), (a.at[0] - 40, a.at[1] - 15), "BME280", 2.6, dot=True); s.leader(a.p(51, -4), (a.at[0] + 24.5, a.at[1] - 7), "BMP280", 2.6, dot=True) 
    s.leader(a.p(0, -45), (a.at[0] + 14, a.at[1] - 60), "Магнитометр", 2.6, dot=True)
    s.leader(a.p(-15, 38), (a.at[0] - 12.5, a.at[1] + 20.5), "GPS NEO-6M", 2.6, dot=True)
    rows = [("№", "Модуль", "X", "Y", "Z низа", "Габарит модели")]
    for l in ("lower", "middle", "upper"): rows += module_rows(l)
    y = s.table(226, 272, [10, 74, 14, 14, 18, 50], rows, 2.4, 5.2, aligns=["c", "l", "r", "r", "r", "c"])
    s.text((226, 275), "Координаты центров плат, мм (ноль — центр дна корпуса)", 2.9, bold=True)
    s.note(226, y - 8, ["1. Габариты модулей типовые, все — TBD до измерения.", "2. Магнитометр: до силового короба слева сзади > 100 мм; шпильки алюминиевые,", "    сталь рядом с ним не ставить. Калибровать в собранном спутнике.",
                       "3. BME280 — у левых щелей, BMP280 — у правых: оба видят наружный воздух.", "4. IMU — на средней полке, ближе всего к центру тяжести."])
    return s

def layout(no, ru, en, deck, level, z, names, slots, extra=()):
    s = Sheet(no, ru, en, "1:1", "см. спецификацию", "—", "Схема размещения / Layout")
    ps = [p for p in P if p.group != "wiring" and p.name in names or p.key == deck]
    v = s.view([p.shape for p in ps if p.key != "antenna"], "top", (112, 180), 1, hidden=False)
    v.title(ru.split(". ")[-1], 87); v.cl(0, 0, 74)
    return s, v

def fas(tags):
    return [p.name for p in P if p.group == "fasteners" and any(p.tag.startswith(t) for t in tags)]

def s06():
    names = ["bank", "strap_1", "strap_2", "pdm", "ina219", "ds18b20", "service_panel", "switch", "usb_panel_charge", "usb_panel_data", "sma", "duct_lower_left", "duct_lower_right"] + fas(["pdm", "ina", "strap", "usb"])
    s, v = layout("YRYS-00-06", "Размещение электроники. Нижний уровень", "Electronics layout. Lower level: power", "base", "lower", 0, names, ())
    bx, by = BANK_POS
    v.dimh(bx - 46, bx + 46, by - 30, -86, suf=" TBD"); v.dimv(by - 30, by + 30, bx - 46, -84, suf=" TBD")
    v.dimh(STRAP_X[0], STRAP_X[1], model.strap_feet()[0], -94)
    a, b = model.strap_feet(); v.dimv(a, b, STRAP_X[1], 84)
    s.leader(v.m((SMA[0], SMA[1], 9)), (v.at[0] + 42, v.at[1] - 80), f"SMA: X {num(SMA[0])}; Y {num(SMA[1])}", 2.6, dot=True)
    s.leader(v.p(0, -12), (205, 182), "Аккумулятор 10 000 мА·ч", 2.8, dot=True)
    s.leader(v.p(38, 42), (205, 232), "INA219", 2.8, dot=True); s.leader(v.p(5, 40), (205, 221), "Модуль распределения питания", 2.8, dot=True)
    s.leader(v.p(22, 62), (205, 254), "USB-C: данные", 2.8, dot=True); s.leader(v.p(2, 66), (205, 262), "USB-C: зарядка", 2.8, dot=True); s.leader(v.p(-22, 66), (205, 270), "Выключатель питания", 2.8, dot=True)
    s.leader(v.p(-57.6, -18), (205, 150), "DS18B20", 2.8, dot=True); s.leader(v.p(36, 60), (205, 243), "Кабельный короб", 2.8, dot=True)
    y = holes_table(s, 310, 268, H_("F", [(x, y) for x in STRAP_X for y in (a, b)], "M3, скоба") + H_("P", model.at(PDM_POS, model.PDM_H), "M3, питание TBD") + H_("N", model.at(INA_POS, model.INA_H), "M2,5, INA219 TBD") , "Точки крепления", (12, 18, 18, 46))
    label_holes(s, v, H_("F", [(x, y) for x in STRAP_X for y in (a, b)], "") + H_("P", model.at(PDM_POS, model.PDM_H), "") + H_("N", model.at(INA_POS, model.INA_H), ""), 3, 2)
    rows = [("№", "Модуль", "X", "Y", "Z низа", "Габарит модели")] + module_rows("lower")
    s.table(205, 130, [10, 74, 14, 14, 18, 50], rows, 2.4, 5.2, aligns=["c", "l", "r", "r", "r", "c"])
    s.note(205, 98, ["Аккумулятор: измерить корпус, затем поправить BANK в params.py.", "Предел без изменения корпуса: длина ≤ 92 (упоры на дне), ширина ≤ 60, высота ≤ 40 мм.", "Плоские банки 145–150 мм в корпус не проходят."], 2.6)
    s.note(25, 74, ["1. Силовые провода идут через левый короб,", "    сигнальные и USB — через правый.", "2. Прорези в дне — под кабельные стяжки 2,5 мм."], 2.6)
    return s

def s07():
    names = ["proto", "esp32", "lora", "imu", "sd"] + fas(["proto", "lora", "imu", "sd"]) + ["scr_m3x10_ductul"]
    s, v = layout("YRYS-00-07", "Размещение электроники. Средний уровень", "Electronics layout. Middle level: control, radio", "deck2", "middle", 0, names, ())
    g = [("G", model.at(PROTO_POS, model.PROTO_H4), "M3, макетная плата TBD"), ("L", model.at(LORA_POS, model.LORA_H), "M2,5, LoRa TBD"), ("I", model.at(IMU_POS, model.IMU_H), "M2,5, IMU TBD"), ("S", model.at((SD_POS[0] - 2, SD_POS[1]), model.SD_H), "M2,5, MicroSD TBD")]
    R = [r for a, b, c in g for r in H_(a, b, c)]
    px, py = PROTO_POS; w, d = PROTO
    v.dimh(px - w / 2, px + w / 2, -d / 2, -76, suf=" TBD"); v.dimv(-d / 2, d / 2, px + w / 2, 72, suf=" TBD")
    v.dimh(px - w / 2 + 3, px + w / 2 - 3, -d / 2 + 3, -69); v.dimh(-62, 62, -56, -84); v.dimv(-62, 62, -56, -74); v.dimv(-ROD, ROD, -ROD, -67)
    s.leader(v.p(36, -20), (205, 210), "ESP32 DevKit", 2.8, dot=True); s.leader(v.p(55, 38), (205, 226), "Макетная плата", 2.8, dot=True)
    s.leader(v.p(-46, 28), (60, 258), "MicroSD", 2.8, dot=True); s.leader(v.p(-46, -1), (205, 194), "IMU: акселерометр + гироскоп", 2.8, dot=True); s.leader(v.p(-36, -31), (205, 164), "LoRa SX1278 (Ra-02)", 2.8, dot=True)
    s.leader(v.p(-17, -54), (205, 146), "проход коаксиала к антенне", 2.8, dot=True)
    holes_table(s, 306, 268, R, "Точки крепления", (12, 18, 18, 52)); label_holes(s, v, R, 2.8, 1.8)
    s.table(205, 130, [10, 74, 14, 14, 18, 50], [("№", "Модуль", "X", "Y", "Z низа", "Габарит модели")] + module_rows("middle"), 2.4, 5.2, aligns=["c", "l", "r", "r", "r", "c"])
    s.note(205, 94, ["Под модулями — пазы 2,8×8 мм: подходят платы с другим шагом отверстий.", "IMU крепится жёстко, без мягких прокладок."], 2.6)
    s.note(25, 74, ["1. ESP32 стоит в гнёздах макетной платы и вынимается", "    без пайки.", "2. Разъём ESP32 обращён назад, к правому коробу."], 2.6)
    return s

def s08():
    names = ["gps", "gps_ant", "gps_tray", "bme280", "bmp280", "mag"] + fas(["gps", "ant", "bme", "bmp", "mag"]) + ["scr_m3x10_ducttop"]
    s, v = layout("YRYS-00-08", "Размещение электроники. Верхний уровень", "Electronics layout. Upper level: navigation, air sensors", "deck3", "upper", 0, names, ())
    g = [("G", model.at(GPS_POS, model.GPS_H), "M2,5, GPS TBD"), ("A", model.at(GPS_ANT_POS, model.ANT_H), "M2,5, площадка антенны"), ("H", model.at(BME_POS, model.SMALL_HOLES), "M2,5, BME280 TBD"), ("B", model.at(BMP_POS, model.SMALL_HOLES), "M2,5, BMP280 TBD"), ("M", model.at(MAG_POS, model.MAG_HOLES), "M2,5, магнитометр TBD")]
    R = [r for a, b, c in g for r in H_(a, b, c)]
    v.dimh(BME_POS[0], 0, 0, -72, yb=-20); v.dimh(0, BMP_POS[0], -20, -72, yb=0); v.dimv(MAG_POS[1], 0, 0, 72, xb=20); v.dimh(-62, 62, -56, -84); v.dimv(0, GPS_POS[1], 20, 72, xb=0)
    v.dimv(-62, 62, -56, -74); v.dimv(-ROD, ROD, -ROD, -67)
    s.leader(v.p(4, 4), (205, 200), "Антенна GPS керамическая, вверх", 2.8, dot=True); s.leader(v.p(-14, 41), (205, 250), "GPS NEO-6M", 2.8, dot=True)
    s.leader(v.p(-51, 3), (64, 257), "BME280: T, влажность", 2.8, dot=True); s.leader(v.p(54, 0), (205, 184), "BMP280: давление", 2.8, dot=True); s.leader(v.p(3, -45), (205, 150), "Магнитометр", 2.8, dot=True)
    s.leader(v.p(32, 20), (205, 218), "Кабельный канал 10×4", 2.8, dot=True)
    holes_table(s, 306, 268, R, "Точки крепления", (12, 18, 18, 52)); label_holes(s, v, R, 2.8, 1.8)
    s.table(205, 130, [10, 74, 14, 14, 18, 50], [("№", "Модуль", "X", "Y", "Z низа", "Габарит модели")] + module_rows("upper"), 2.4, 5.2, aligns=["c", "l", "r", "r", "r", "c"])
    s.note(205, 94, [f"Антенна GPS — на стойках {num(RISER_H)} мм, над ней только пластик крышки.", "Датчики воздуха подняты на 15 мм, к середине щелей (Z = 164)."], 2.6)
    s.note(25, 74, ["1. Магнитометр — на переднем краю, дальше всего", "    от силовых проводов.", "2. Провода датчиков лежат в канале полки."], 2.6)
    return s

def s09():
    s = Sheet("YRYS-00-09", "Спутник. Разнесённый вид", "Satellite. Exploded assembly", "1:3", "см. спецификацию", num(TOTAL, 0))
    ps = [p for p in P if p.group != "wiring"]
    k = 1 / 3
    v = s.view([p.shape.translate(cq.Vector(*p.explode)) for p in ps], "iso", (118, 193), k, hidden=False, center=(110, 220))
    def tip(name, d=(0, 0, 0)):
        p = BY[name]; b = p.shape.BoundingBox()
        c = p.label or (b.center.x, b.center.y, b.center.z)
        return v.m([c[i] + p.explode[i] + d[i] for i in range(3)])
    L = ["gps_ant", "gps_tray", "gps", "bme280", "deck3", "sd", "imu", "lora", "deck2", "switch", "service_panel", "strap_1", "pdm", "bank", "ds18b20", "base", "sma", "antenna"]
    R = ["bmp280", "mag", "eye_nut_3", "lug_pad_4", "cover", "duct_upper_right", "esp32", "proto", "rod_1", "shell", "badge", "ina219", "bank_pad", "foam_front", "foam_right"]
    def col(names, x):
        spread(s, [(tip(n), NO[key_of(BY[n])]) for n in names], x, 281, 16, 9.6, 3.9)
    col(L, 27); col(R, 222)
    keys = sorted({key_of(BY[n]) for n in L + R}, key=lambda q: NO[q])
    s.table(234, 281, [10, 78, 74, 12], [("№", "Наименование", "Name", "Кол.")] + [(NO[q], B[q][0], B[q][1], next(r["qty"] for r in ROWS if r["key"] == q)) for q in keys], 2.3, 4.55, aligns=["c", "l", "l", "c"])
    s.note(234, 118, ["Порядок сборки:", "1. На дно поз. 1: втулки, разъём SMA, питание, шпильки, короба.", "2. Средняя полка поз. 4 с электроникой, гайки снизу и сверху.", "3. Верхняя полка поз. 5 с датчиками и GPS.",
                      "4. Проверка питания и связи без корпуса.", "5. Корпус поз. 2 с теплоизоляцией надеть сверху, 4 винта снизу.", "6. Крышка поз. 3: 4 винта, подкладки, рым-гайки. Антенна — последней."], 2.7, title="")
    return s

def bom_sheet(no, rows, part):
    s = Sheet(no, f"Спецификация. Часть {part}", f"Bill of materials. Part {part}", "—", "—", num(TOTAL, 0), "Спецификация / BOM")
    data = [("№", "Наименование", "Name", "Кол.", "Размеры, мм", "Материал", "1 шт., г", "Всего, г", "Изготовление / Method")]
    for r in rows:
        ap = "" if r["calc"] else "≈"
        data.append((r["no"], r["ru"], r["en"], r["qty"], r["dims"], r["mat"], ap + num(r["unit"], 1 if r["unit"] >= 1 else 2), ap + num(r["unit"] * r["qty"], 1), r["how"]))
    y = s.table(22, 281, [10, 88, 72, 12, 46, 40, 20, 20, 78], data, 2.4, 5.35, aligns=["c", "l", "l", "c", "c", "l", "r", "r", "l"])
    return s, y

def s10():
    s, y = bom_sheet("YRYS-00-10", ROWS[:39], 1)
    s.note(24, 58, ["Продолжение — лист 11. «≈» — типовая масса покупного изделия,", "TBD до взвешивания. Без знака — расчёт по объёму модели.", "Типы модулей предложены, состав ещё не утверждён."], 2.6)
    return s

def s11():
    s, y = bom_sheet("YRYS-00-11", ROWS[39:], 2)
    s.line((22, y - 7), (408, y - 7), "THIN"); s.text((24, y - 5.4), f"Итого расчётная масса спутника: {num(TOTAL, 0)} г (без парашюта, строп и оболочки)", 3.2, bold=True)
    pr = sum(r["unit"] * r["qty"] for r in ROWS if r["key"] in PRINTED); by = sum(r["unit"] * r["qty"] for r in ROWS if not r["calc"])
    hw = TOTAL - pr - by
    s.note(24, y - 16, [f"печатные детали — {num(pr, 0)} г (PETG {num(RHO['PETG'], 2)} г/см³), масса по слайсеру;", f"покупные модули и провода — ≈ {num(by, 0)} г, TBD;", f"крепёж и теплоизоляция — {num(hw, 0)} г.",
                        "", "Плотности: алюминий 2,7; латунь 8,5; сталь A2 7,9; нейлон 1,14; XPS 0,035 г/см³.", "Резьба в модели упрощена до гладкого цилиндра: масса крепежа чуть завышена."], 2.7, "В том числе")
    return s

def s12():
    s = Sheet("YRYS-00-12", "Схема электрических соединений", "Electrical wiring and connection diagram", "—", "—", "—", "Схема / Diagram")
    def blk(x, y, w, h, t, sub="", no=None):
        s.rect(x, y, w, h, "OUTLINE")
        s.text((x + w / 2, y + h - 5), t, min(3.2, 3.2 * (w - 2) / tw(t, 3.2, True)), "c", bold=True)
        if sub: s.text((x + w / 2, y + h - 9), sub, 2.2, "c")
        if no: s.text((x + 1.2, y + 1.4), f"поз. {no}", 2.0)
    def wire(pts, layer="WIRE"): s.poly(pts, layer)
    def dot(p): s.circle(p, 0.8, "WIRE", 0)
    # питание
    blk(28, 232, 46, 30, "Аккумулятор", "10 000 мА·ч, 5 В", NO["bank"])
    blk(100, 226, 62, 40, "Модуль питания PDM", "предохранитель, фильтр", NO["pdm"])
    blk(100, 188, 26, 20, "S1", "выключатель", NO["switch"]); blk(136, 188, 26, 20, "INA219", "", NO["ina219"])
    blk(28, 190, 30, 20, "X1", "USB-C зарядка", NO["usb_panel"])
    wire([(74, 250), (100, 250)]); wire([(74, 240), (100, 240)]); s.text((87, 251.2), "+5V", 2.4, "c"); s.text((87, 241.2), "GND", 2.4, "c"); s.text((87, 234.5), "W1", 2.4, "c", bold=True)
    wire([(43, 210), (43, 232)]); s.text((45, 220), "W2, зарядка", 2.4)
    wire([(108, 226), (108, 208)]); s.text((106.5, 216), "SW+", 2.2, "r")
    wire([(126, 198), (136, 198)]); s.text((131, 199.2), "W4", 2.2, "c", bold=True); s.text((134.8, 194.3), "VIN+", 1.9, "r")
    wire([(154, 208), (154, 226)]); s.text((155.5, 216), "VIN–, к выходу PDM", 2.2)
    # ESP32
    ex, ey, ew, eh = 196, 104, 62, 162
    blk(ex, ey, ew, eh, "ESP32 DevKit", "на макетной плате", NO["esp32"])
    wire([(162, 254), (ex, 254)]); wire([(162, 244), (ex, 244)]); s.text((179, 255.2), "+5V", 2.4, "c"); s.text((179, 245.2), "GND", 2.4, "c"); s.text((179, 239), "W5", 2.4, "c", bold=True)
    s.text((ex + 1.5, 253), "5V / VIN", 2.2); s.text((ex + 1.5, 243), "GND", 2.2)
    blk(28, 150, 30, 20, "X2", "USB-C данные", NO["usb_panel"])
    wire([(58, 160), (ex, 160)]); s.text((100, 161.4), "W3: USB D+, D–, GND, VBUS — к разъёму USB платы", 2.4); s.text((ex + 1.5, 159), "USB", 2.2)
    # 1-Wire
    blk(100, 112, 40, 20, "DS18B20", "у аккумулятора", NO["ds18b20"])
    for y, n in ((128, "VDD"), (122, "DQ"), (116, "GND")):
        wire([(140, y), (ex, y)]); s.text((141, y + 0.8), n, 2.0); s.text((ex + 1.5, y - 1), {"VDD": "3V3", "DQ": "1-Wire: GPIO TBD", "GND": "GND"}[n], 2.2)
    s.text((168, 129.2), "W7", 2.4, "c", bold=True)
    s.rect(156, 123.2, 3, 3.6, "WIRE"); s.line((157.5, 126.8), (157.5, 128), "WIRE"); s.line((157.5, 123.2), (157.5, 122), "WIRE"); dot((157.5, 128)); dot((157.5, 122)); s.text((160, 124), "R1 TBD", 2.0)
    # правые интерфейсы
    xr = ex + ew
    # I2C шина
    s.text((264, 262.5), "Шина I²C", 3, bold=True)
    nets = [("3V3", 258), ("GND", 254), ("SDA", 250), ("SCL", 246)]
    for n, y in nets:
        wire([(xr, y), (404, y)]); s.text((xr - 1.5, y - 0.9), {"SDA": "SDA: GPIO TBD", "SCL": "SCL: GPIO TBD"}.get(n, n), 2.2, "r"); s.text((xr + 1.5, y + 0.6), n, 1.9)
    for i, (k, t, w) in enumerate((("bme280", "BME280", "W12"), ("bmp280", "BMP280", "W13"), ("mag", "Магнитометр", "W14"), ("imu", "IMU", "W8"), ("ina219", "INA219", "W6"))):
        x = 271 + i * 27
        blk(x, 210, 25, 17, t, "", NO[k])
        for j, (n, y) in enumerate(nets):
            xx = x + 5 + j * 5
            wire([(xx, 227), (xx, y)]); dot((xx, y))
        s.text((x + 21.5, 233), w, 2.2, bold=True)
    # UART
    blk(330, 175, 40, 32, "GPS NEO-6M", "", NO["gps"]); blk(384, 182, 20, 16, "Антенна", "GPS", NO["gps_ant"])
    for i, (n, e) in enumerate((("VCC", "питание по маркировке TBD"), ("GND", "GND"), ("TXD", "UART RX: GPIO TBD"), ("RXD", "UART TX: GPIO TBD"))):
        y = 198 - i * 5
        wire([(xr, y), (330, y)]); s.text((331.2, y - 0.9), n, 2.0); s.text((xr - 1.5, y - 0.9), "3V3 / 5V: TBD" if i == 0 else e, 2.2, "r")
    s.text((294, 199.2), "W11 — UART", 2.4, "c", bold=True); wire([(370, 190), (384, 190)]); s.text((377, 191.2), "W16", 2.2, "c", bold=True)
    # SPI
    s.text((264, 171), "Шина SPI", 3, bold=True)
    spi = [("3V3", 167), ("GND", 163), ("SCK", 159), ("MOSI", 155), ("MISO", 151)]
    for n, y in spi:
        wire([(xr, y), (394, y)]); s.text((xr - 1.5, y - 0.9), n if n in ("3V3", "GND") else f"{n}: GPIO TBD", 2.2, "r"); s.text((xr + 1.5, y + 0.6), n, 1.9)
    blk(284, 112, 44, 22, "LoRa SX1278", "433 МГц", NO["lora"]); blk(350, 112, 44, 22, "MicroSD", "", NO["sd"])
    for x0 in (302, 366):
        for j, (n, y) in enumerate(spi):
            xx = x0 + j * 5; wire([(xx, 134), (xx, y)]); dot((xx, y))
    wire([(xr, 146), (288, 146), (288, 134)]); s.text((xr - 1.5, 145.1), "LoRa NSS: GPIO TBD", 2.2, "r"); wire([(xr, 142), (292, 142), (292, 134)]); s.text((xr - 1.5, 141.1), "LoRa RST: GPIO TBD", 2.2, "r"); wire([(xr, 138), (296, 138), (296, 134)]); s.text((xr - 1.5, 137.1), "LoRa DIO0: GPIO TBD", 2.2, "r")
    wire([(xr, 108), (342, 108), (342, 140), (355, 140), (355, 134)]); s.text((xr - 1.5, 107.1), "SD CS: GPIO TBD", 2.2, "r")
    s.text((330, 128), "W10", 2.4, bold=True); s.text((396, 128), "W9", 2.4, bold=True)
    blk(284, 80, 44, 16, "Антенна 433 МГц", "через разъём SMA", NO["antenna"]); wire([(306, 112), (306, 96)]); s.text((308, 103), "W15, коаксиал", 2.2)
    s.note(26, 100, ["1. Номера выводов ESP32 не назначены: каждый «GPIO TBD» выбирает электронщик по паспорту платы.", "2. Напряжение питания каждого модуля проверить по его маркировке. Логика ESP32 — 3,3 В.",
                     "3. I²C: до сборки проверить, что адреса модулей не совпадают (BME280 и BMP280!).", "4. X2 и линию 5 В не включать одновременно, пока не проверена защита платы от встречного питания.",
                     "5. Внешний аккумулятор может отключаться при малом токе — проверить на стенде до полёта.", "6. Не включать LoRa без антенны.", "7. Сечение силовых проводов и номинал предохранителя — TBD, после измерения тока.", "8. R1 — подтяжка линии DQ, номинал по паспорту DS18B20."], 2.5)
    return s


# ═══ ЧЕРТЕЖИ ДЕТАЛЕЙ ════════════════════════════════════════════════════════
PR = "Чертёж детали / Part"
def part_sheet(no, key, scale, ru=None, en=None):
    qty = next(r["qty"] for r in ROWS if r["key"] == key)
    s = Sheet(no, ru or f"{B[key][0]} (поз. {NO[key]})" + (f", {qty} шт." if qty > 1 else ""), en or B[key][1], scale, "PETG", m1(key), PR)
    return s

PRINT = f"Печать FDM: слой {num(LAYER)} мм, {PRINT_LIGHT[0]} периметра, заполнение {PRINT_LIGHT[1]} % — предварительно"

def s13():
    s = part_sheet("YRYS-01-01", "base", "1:1"); sh = BY["base"].shape
    v = s.view([sh], "top", (118, 172), 1)
    e = s.view([sh], "front", (118, 268), 1, center=(0, 6))
    e.dimv(0, 3, 75, 82); e.dimv(0, 13, 38, 90, xb=75); e.dimv(0, 7, -50, -82, xb=-75)
    a, b = model.strap_feet()
    R = (H_("A", model.CORNERS, f"Ø{num(ROD_HOLE)} скв.; снизу гнездо S5,8 гл. 2,8") + H_("B", model.BOSSES, f"Ø{num(ROD_HOLE)}, зенк. Ø{num(CSK_D)} снизу") + H_("C", [(-31, 67), (31, 67)], f"Ø{num(ROD_HOLE)}, зенк. Ø{num(CSK_D)} снизу")
         + H_("D", [(-model.DUCT_FOOT_X, DUCT_Y), (model.DUCT_FOOT_X, DUCT_Y)], f"Ø{num(ROD_HOLE)}, зенк. Ø{num(CSK_D)} снизу") + H_("F", [(x, y) for x in STRAP_X for y in (a, b)], f"Ø{num(INSERT_D)} гл. 5, втулка M3 TBD")
         + H_("P", model.at(PDM_POS, model.PDM_H), f"Ø{num(INSERT_D)} гл. 5, втулка M3 TBD") + H_("N", model.at(INA_POS, model.INA_H), "Ø3,5 гл. 5, втулка M2,5 TBD") + H_("S", [SMA], f"Ø{num(SMA_HOLE)} скв., SMA TBD"))
    v.cl(0, 0, 79)
    v.dimh(-75, 75, -75, -96); v.dimh(-ROD, ROD, -ROD, -88); v.dimh(-BOSS_X, BOSS_X, -BOSS_Y, -81); v.dimv(-75, 75, -75, -93); v.dimv(-ROD, ROD, -ROD, -86); v.dimv(-BOSS_Y, BOSS_Y, -BOSS_X, -80)
    v.dimv(-50, 50, 72.2, 82); v.dimh(BANK_POS[0] - 46.5, BANK_POS[0] + 46.5, 2, 81, yb=2, suf=" TBD")
    s.leader(v.p(73.2, -73.2), (206, 92), f"4×R{num(R_OUT)}", 2.8); s.leader(v.p(71.2, 30), (206, 214), f"бортик {num(LIP_T)}×{num(LIP_H)}", 2.8); s.leader(v.p(52 + 4, -36), (206, 105), "8 прорезей 2×5\nпод стяжки", 2.6)
    holes_table(s, 232, 278, R, w=(11, 16, 16, 92)); label_holes(s, v, R, 2.6, 2.4)
    s.note(232, 148, ["1. Размеры и координаты — от центра дна.", "2. Бобышки: под шпильки Ø12×4, под скобы Ø9×3, под платы Ø8×5 мм.", "3. Втулки вплавить паяльником; диаметр отверстий уточнить", "    по купленным втулкам на пробной детали.", "4. " + PRINT + ".", "5. Печатать плоскостью вниз, без поддержек."], 2.6)
    return s

def s14():
    s = part_sheet("YRYS-01-02", "shell", "1:2", "Корпус (поз. 2). Виды", "Body shell. Views"); sh = BY["shell"].shape
    f = s.view([sh], "front", (80, 218), 0.5, center=(0, 100)); f.title("Спереди / Front", 59)
    l = s.view([sh], "left", (196, 218), 0.5, center=(0, 100)); l.title("Слева / Left", 59)
    r = s.view([sh], "rear", (318, 218), 0.5, center=(0, 100)); r.title("Сзади / Rear", 59)
    t = s.view([sh], "top", (80, 108), 0.5); t.title("Сверху / Top", -56)
    f.dimv(3, 197, -75, -46); f.dimh(-75, 75, 3, -56)
    f.dimh(-BADGE_W / 2 - .2, BADGE_W / 2 + .2, BADGE_Z - BADGE_H / 2, -23); f.dimv(BADGE_Z - BADGE_H / 2 - .2, BADGE_Z + BADGE_H / 2 + .2, 56, 46); f.dimv(3, BADGE_Z, 56, 53, xb=20)
    s.leader(f.p(40, BADGE_Z + 20), (f.at[0] + 14, f.at[1] + 40), f"углубление {num(BADGE_T)}", 2.6)
    l.dimv(3, VENT_Z, 75, 46, xb=-27); l.dimh(-27, 27, VENT_Z - 12, 10, txt=f"{VENT_N - 1}×{num(VENT_PITCH)}={num(VENT_PITCH * 6)}"); l.dimv(VENT_Z - VENT_L / 2, VENT_Z + VENT_L / 2, 27, -46)
    s.text((l.at[0], l.at[1] - 2), f"{VENT_N} щелей {num(VENT_W)}×{num(VENT_L)}", 2.6, "c"); s.text((l.at[0], l.at[1] - 6), "на левой и правой стенке", 2.6, "c")
    r.dimh(-SP_W / 2, SP_W / 2, 3, -56); r.dimv(3, 3 + SP_H, -SP_W / 2, -46)
    t.dimv(-75, 75, -75, -46); t.dimv(-BOSS_Y, BOSS_Y, -BOSS_X, -52) ; t.dimh(-BOSS_X, BOSS_X, -BOSS_Y, -46); t.cl(0, 0, 80)
    s.leader(t.p(73.2, 73.2), (130, 150), f"4×R{num(R_OUT)}", 2.6); s.leader(t.p(BOSS_X + 1.5, BOSS_Y - 1.5), (130, 141), f"8 отв. Ø{num(INSERT_D)} гл. 6 — втулка M3 TBD\n(4 сверху, 4 снизу)", 2.6)
    s.leader(t.p(65.5, -62), (130, 92), "полые угловые колонны —\nусиление рёбер, см. лист 15", 2.6)
    s.note(232, 142, ["1. Стенка 2,5 мм. Разрезы и сечения — лист 15.", "2. Печатать стоя, шильдиком вбок, без поддержек внутри:", "    верхние бобышки имеют скос 45°.", "3. Верхний край выреза сзади — мост 75 мм: нужна", "    поддержка или предварительный тест.",
                      "4. Высота печати 194 мм — проверить поле принтера.", "5. " + PRINT + ".", "6. После печати проверить посадку на дно поз. 1:", "    зазор бортика 0,3 мм на сторону."], 2.7)
    return s

def s15():
    s = part_sheet("YRYS-01-03", "shell", "1:1 (2:1)", "Корпус (поз. 2). Разрезы", "Body shell. Sections"); sh = BY["shell"].shape
    v = s.section([(sh, 45, 2)], (0, 0, 100), "top", (112, 190), 1); v.title("E–E   (Z = 100)", 86)
    v.cl(0, 0, 80); v.dimh(-75, 75, -75, -92); v.dimh(-i2, i2, -i2 + 0.0, -84); v.dimv(-75, 75, -75, -86); v.dimh(-75, -i2, 0, 80)
    d = (2 * i2 - CORNER_LEG) / math.sqrt(2)
    c = d / math.sqrt(2)
    s.leader(v.p(c, -c), (150, 142), f"4 перегородки 45°\nt = {num(WEB_T)}", 2.6)
    # местный вид угла 2:1
    cb = cq.Workplane("XY").box(30, 30, 20).translate((66, 66, 100)).val()
    q = s.section([(sh.intersect(cb), 45, 2)], (0, 0, 100), "top", (262, 238), 2, center=(66, 66)); q.title("Угол, M 2:1", 38)
    q.dimh(i2 - CORNER_LEG, i2, i2, 28); q.dimh(i2, 75, 60, -34)
    s.leader(q.p(73.2, 73.2), (296, 262), f"R{num(R_OUT)}", 2.8)
    # сечение бобышки 2:1
    cb2 = cq.Workplane("XY").box(14, 20, 34).translate((BOSS_X, -68, 184)).val()
    w = s.section([(sh.intersect(cb2), 45, 2)], (BOSS_X, 0, 0), "right", (366, 236), 2, center=(-68, 184)); w.title("Бобышка F–F, M 2:1", 40)
    w.dimv(197 - BOSS_H, 197, -i2 + BOSS_W, 34); w.dimv(191, 197, -BOSS_Y + 2, 24); w.dimh(-75, -BOSS_Y, 197, 32); w.dimh(-i2, -i2 + BOSS_W, 185, -40)
    w.cl(-BOSS_Y, 192, ry=8)
    s.leader(w.p(-BOSS_Y + 2, 194), (380, 188), f"Ø{num(INSERT_D)} TBD", 2.8)
    # продольный разрез
    z = s.section([(sh, 45, 2)], (0, 0, 0), "front", (262, 128), 0.5, center=(0, 100))  # разрез G–G занимает место над основной надписью
    s.text((262, 181), "G–G   (Y = 0), M 1:2", 3.4, "c", bold=True)
    z.dimv(VENT_Z - VENT_L / 2, VENT_Z + VENT_L / 2, 75, 44); z.dimv(3, 3 + SP_H, SP_W / 2, 44, xb=75); z.dimh(-SP_W / 2, SP_W / 2, 48, -8)
    s.note(322, 174, ["1. E–E — поперечный разрез корпуса.", "2. Полая колонна в углу жёстче сплошного", "    угла той же массы; перегородка — ребро.", "3. Скос 45° под верхней бобышкой обязателен:", "    он заменяет поддержки."], 2.5)
    return s

def s16():
    s = part_sheet("YRYS-01-04", "cover", "1:1"); sh = BY["cover"].shape
    v = s.view([sh], "top", (118, 172), 1); e = s.view([sh], "front", (118, 268), 1, center=(0, 196.5))
    e.dimv(197, 200, 75, 82); e.dimv(193, 200, 36, 90, xb=75); e.dimv(195, 197, -61, -82, xb=-75)
    v.cl(0, 0, 79); v.dimh(-75, 75, -75, -96); v.dimh(-ROD, ROD, -ROD, -88); v.dimh(-BOSS_X, BOSS_X, -BOSS_Y, -81); v.dimv(-75, 75, -75, -93); v.dimv(-ROD, ROD, -ROD, -86); v.dimv(-BOSS_Y, BOSS_Y, -BOSS_X, -80)
    v.dimh(-36, 36, 70.2, 80); v.dimv(-50, 50, 72.2, 82)
    R = H_("A", model.CORNERS, f"Ø{num(ROD_HOLE)} скв., шпилька M3") + H_("B", model.BOSSES, f"Ø{num(ROD_HOLE)}, зенк. Ø{num(CSK_D)} сверху")
    holes_table(s, 232, 278, R, w=(11, 16, 16, 80)); label_holes(s, v, R, 2.6, 2.4)
    s.leader(v.p(73.2, -73.2), (206, 92), f"4×R{num(R_OUT)}", 2.8); s.leader(v.p(71.2, 30), (206, 208), f"бортик снизу {num(LIP_T)}×{num(LIP_H)}", 2.8); s.leader(v.p(ROD + 4.2, ROD - 4.2), (206, 218), "4 бобышки Ø12×2 снизу", 2.8)
    s.note(232, 194, ["1. Над антенной GPS (центр крышки) не ставить металл", "    и не клеить фольгу.", "2. Печатать наружной стороной вниз, без поддержек.", "3. " + PRINT + ".", "4. Нагрузку подвеса принимают шпильки, а не пластик:", "    рым-гайки накручены на них сквозь крышку."], 2.7) 
    return s

def deck_sheet(no, key, z, groups, wins, extra):
    s = part_sheet(no, key, "1:1"); sh = BY[key].shape
    v = s.view([sh], "top", (118, 172), 1); zc = z + (PLATE + 4 * (key == "deck3")) / 2
    e = s.view([sh], "front", (118, 264), 1, center=(0, zc))
    e.dimv(z, z + 3, 62, 72)
    v.cl(0, 0, 68); h = DECK / 2
    v.dimh(-h, h, -h, -82); v.dimh(-ROD, ROD, -ROD, -74); v.dimv(-h, h, -h, -80); v.dimv(-ROD, ROD, -ROD, -72)
    R = [r for a, b, c in groups for r in H_(a, b, c)]
    y = holes_table(s, 213, 278, R, w=(11, 16, 16, 60)); label_holes(s, v, R, 2.2, 2.2)
    s.text((320, 280.2), "Окна и проходы / Windows", 2.9, bold=True)
    s.table(320, 278, [10, 34, 34], [("№", "X от … до", "Y от … до")] + [(f"W{i + 1}", f"{num(a)} … {num(b)}", f"{num(c)} … {num(d)}") for i, (a, b, c, d) in enumerate(wins)], 2.4, 4.4, aligns=["c", "c", "c"])
    for i, (a, b, c, d) in enumerate(wins):
        q = v.p((a + b) / 2, (c + d) / 2); s.text((q[0], q[1] - 1), f"W{i + 1}", 2.6, "c", layer="DIM", bold=True)
    s.leader(v.p(h - 1.75, -h + 1.75), (190, 100), f"4×R{num(R_OUT)}", 2.8)
    s.leader(v.p(-DUCT_X, DUCT_Y + 2.4), (70, 246), f"2 прохода {num(DUCT_W - 2 * DUCT_T)}×7", 2.6)
    s.note(320, 214, extra, 2.5)
    return s, v

def s17():
    g = [("A", model.CORNERS, f"Ø{num(ROD_HOLE)}, шпилька"), ("D", [(-model.DUCT_FOOT_X, DUCT_Y), (model.DUCT_FOOT_X, DUCT_Y)], f"Ø{num(ROD_HOLE)}, короб"), ("G", model.at(PROTO_POS, model.PROTO_H4), f"Ø{num(ROD_HOLE)}, плата TBD"),
         ("L", model.at(LORA_POS, model.LORA_H), "паз 2,8×8, LoRa TBD"), ("I", model.at(IMU_POS, model.IMU_H), "паз 2,8×8, IMU TBD"), ("S", model.at((SD_POS[0] - 2, SD_POS[1]), model.SD_H), "паз 2,8×8, MicroSD TBD")]
    wins = [(-2, 26, -36, -8), (30, 52, -36, -8), (-2, 26, 2, 36), (30, 52, 2, 36), (-30, -4, -58, -50), (-46, -24, 23, 33), (-44, -28, -36, -26)]
    s, v = deck_sheet("YRYS-01-05", "deck2", Z_DECK2, g, wins, ["1. Толщина 3 мм. Радиус углов окон 2 мм.", "2. Пазы вытянуты вдоль Y: модуль можно", "    сдвинуть на ±2,6 мм.", "3. W5 — проход коаксиального кабеля.", "4. Парные прорези 5×2 — под стяжки.", "5. Печатать плашмя, без поддержек.", "6. Высоту полки задают гайки на шпильках:", f"    низ полки Z = {num(Z_DECK2)} мм."])
    return s

def s18():
    g = [("A", model.CORNERS, f"Ø{num(ROD_HOLE)}, шпилька"), ("D", [(-model.DUCT_FOOT_X, DUCT_Y), (model.DUCT_FOOT_X, DUCT_Y)], f"Ø{num(ROD_HOLE)}, короб"), ("G", model.at(GPS_POS, model.GPS_H), "паз 2,8×8, GPS TBD"),
         ("K", model.at(GPS_ANT_POS, model.ANT_H), "паз 2,8×8, площадка"), ("H", model.at(BME_POS, model.SMALL_HOLES), "паз 2,8×8, BME280 TBD"), ("B", model.at(BMP_POS, model.SMALL_HOLES), "паз 2,8×8, BMP280 TBD"), ("M", model.at(MAG_POS, model.MAG_HOLES), "паз 2,8×8, магнитометр TBD")]
    wins = [(-10, 10, -10, 10), (-18, 2, 33, 43), (-46, -24, -52, -34), (42, 58, 18, 40), (42, 58, -40, -18), (-58, -36, 14, 40)]
    s, v = deck_sheet("YRYS-01-06", "deck3", Z_DECK3, g, wins, ["1. Толщина 3 мм, рёбра канала 1,6×4 мм.", "2. Ширина кабельного канала 10,4 мм", "    вдоль Y и 7,8 мм вдоль X.", "3. Радиус углов окон 2 мм.", "4. Печатать рёбрами вверх, без поддержек.", f"5. Низ полки Z = {num(Z_DECK3)} мм."])
    v.dimh(26.6, 37, 30, 70); v.dimv(-28.4, -20.6, -44, -67)
    return s

def s19():
    s = part_sheet("YRYS-01-07", "service_panel", "1:1 (2:1)"); sh = BY["service_panel"].shape
    v = s.view([sh], "rear", (114, 200), 2, center=(0, 25.4)); v.title("Снаружи / Outside   M 2:1", 58)
    x = SP_W / 2 - 0.25
    v.dimh(-x, x, 3, -66); v.dimv(3, 47.75, -x, -86)
    v.dimh(-USB2_X, -USB1_X, SP_Z - 9.5, -58) ; v.dimh(-USB1_X, -SW_X, SP_Z - 6.7, -58, yb=SP_Z - 6.7); v.dimh(-SW_X, x, SP_Z - 6.7, -58, yb=3) 
    v.dimv(SP_Z - 9.5, SP_Z + 9.5, -USB2_X, -80, suf=" TBD"); v.dimv(3, SP_Z, x, 85, xb=-SW_X)
    s.leader(v.p(-SW_X + 4.4, SP_Z + 5), (203, 246), "вырез 8,8×13,4\nвыключатель TBD", 2.8); s.leader(v.p(-USB1_X + 3, SP_Z + 2), (v.p(-USB1_X, 0)[0] + 11, v.at[1] + 14), "2 выреза\n9,6×4 TBD", 2.8); s.leader(v.p(-USB1_X + 1, SP_Z - 9.5 - 1), (203, 150), "4 отв. Ø2,8 TBD", 2.8)
    v.cl(-SW_X, SP_Z, 9); v.cl(-USB1_X, SP_Z, 13); v.cl(-USB2_X, SP_Z, 13)
    l = s.section([(sh, 45, 2)], (31, 0, 0), "right", (300, 200), 2, center=(68.7, 25.4)); l.title("Разрез по отверстию M 2:1", 58)
    l.dimh(62.5, 75, 3, -56); l.dimh(i2, 75, 47.75, 52); l.dimv(3, 11, 62.5, -22); l.dimh(67, 75, 3, -64); l.dimv(3, 9, 69, 24)
    s.leader(l.p(65.0, 7), (268, 176), f"2 отв. Ø{num(INSERT_D)}\nвтулка M3 TBD", 2.8)
    t = s.view([sh], "bottom", (110, 112), 1, center=(0, -68.75)); t.dimh(-31, 31, -67, -14); t.title("Снизу / Bottom   M 1:1", 12)
    s.note(28, 82, ["1. Вырезы сделаны под типовые изделия. До печати измерить", "    купленные выключатель и разъёмы, поправить params.py.", "2. Надписи PWR, CHG, DATA — гравировка 0,4 мм.", "3. Печатать наружной стороной вниз."], 2.7)
    return s

def s20():
    s = Sheet("YRYS-01-08", f"Скоба (поз. {NO['strap']}, 2 шт.), короб (поз. {NO['duct']}, 3 шт.)", "Battery bracket, cable duct", "1:1", "PETG", f"{m1('strap')}; {m1('duct')}", PR)
    sh = BY["strap_1"].shape; y0 = BANK_POS[1]
    v = s.view([sh], "right", (90, 235), 1, center=(y0, 17)); v.title("Скоба / Bracket", 30)
    a, b = model.strap_feet()
    v.dimh(a, b, 9, -26); v.dimh(y0 - 30.5, y0 + 30.5, 9, -19, suf=" TBD"); bb = sh.BoundingBox(); v.dimh(bb.ymin, bb.ymax, 6, -33)
    v.dimv(6, bb.zmax, bb.ymax, 50); v.dimv(6, bb.zmax - STRAP_T, y0 + 30.5, 58, suf=" TBD"); v.dimv(6, 9, bb.ymin, -48)
    t = s.view([sh], ((0, 0, 1), (0, 1, 0)), (90, 180), 1, center=(y0, -STRAP_X[0]))
    t.dimv(-STRAP_W / 2 - STRAP_X[0], STRAP_W / 2 - STRAP_X[0], bb.ymax, 50); s.leader(t.p(b + 1.2, -STRAP_X[0] - 1.2), (150, 164), f"2 отв. Ø{num(ROD_HOLE)}", 2.8)
    t.cl(a, -STRAP_X[0], 5); t.cl(b, -STRAP_X[0], 5)
    s.note(28, 146, ["1. Внутренний размер = аккумулятор + 0,5 мм на сторону (TBD).", "2. Печатать на боку: слои идут вдоль нагрузки.", "3. Отверстия под винт M3×6 во втулки дна.", "4. Держит аккумулятор: печатать сплошной, 100 %."], 2.7, "Скоба")
    d = cq.Workplane(obj=model.duct()).val()
    f = s.view([d], "front", (250, 225), 1, center=(4, SPAN / 2)); f.title("Короб / Duct: спереди", 44)
    r = s.view([d], "right", (300, 225), 1, center=(0, SPAN / 2)); r.title("справа", 44)
    k = s.view([d], "rear", (355, 225), 1, center=(-4, SPAN / 2)); k.title("сзади", 44)
    u = s.view([d], "top", (250, 153), 2, center=(4, 0)); u.title("сверху, M 2:1", 21)
    f.dimv(0, SPAN, -7, -20); f.dimh(-7, 15, 0, -40); f.dimv(0, 3, 15, 20)
    k.dimv(0, SPAN * 0.25, 7, 24, xb=4); k.dimv(SPAN * 0.25, SPAN * 0.5, 4, 24); k.dimv(SPAN * 0.5, SPAN * 0.75, 4, 24); s.leader(k.p(-3, SPAN * .75), (382, 262), "6 прорезей\n2×5", 2.6)
    u.dimh(-7, 7, -5, -18); u.dimv(-5, 5, -7, -30); u.dimh(7, 11, 0, 14, yb=0); u.dimh(-5, 5, 3, 14); s.leader(u.p(11 + 1.2, -1.2), (285, 139), f"Ø{num(ROD_HOLE)} скв.", 2.8)
    s.leader(u.p(-6, 1), (212, 165), f"t = {num(DUCT_T)}", 2.6)
    s.note(28, 112, ["1. Деталь симметрична по высоте: одна и та же для трёх мест.", "2. Высота 66 мм = расстояние между платформами.", "3. Печатать задней стенкой вниз."], 2.7, "Короб")
    return s

def s21():
    s = Sheet("YRYS-01-09", f"Площадка антенны ({NO['gps_tray']}), подкладка ({NO['lug_pad']}, 4 шт.), шильдик ({NO['badge']})", "GPS tray, load pad, logo badge", "2:1 (1:1)", "PETG", f"{m1('gps_tray')}; {m1('lug_pad')}; {m1('badge')}", PR)
    sh = BY["gps_tray"].shape; z = sh.BoundingBox().zmin
    v = s.view([sh], "top", (78, 208), 2); v.title("Площадка антенны GPS   M 2:1", 62)
    e = s.view([sh], "front", (78, 257), 2, center=(0, z + 2))
    e.dimv(z, z + 2.5, 17.5, 45); e.dimv(z, z + 4, 6, 53, xb=17.5)
    v.cl(0, 0, 18.5); v.dimh(-17.5, 17.5, -17.5, -50); v.dimh(-14.5, 14.5, -14.5, -43); v.dimv(-17.5, 17.5, -17.5, -48); v.dimv(-14.5, 14.5, -14.5, -41)
    v.dimv(-12.7, 12.7, 6, 42, suf=" TBD"); s.leader(v.p(14.5 + 1, -14.5 - 1), (128, 170), "4 отв. Ø2,8", 2.8); s.leader(v.p(16.6, -16.6), (128, 160), "4×R3", 2.8)
    pd = BY["lug_pad_1"].shape; x0, y0 = model.CORNERS[0]
    q = s.view([pd], "top", (200, 215), 2, center=(x0, y0)); q.title("Подкладка подвеса M 2:1", 55); q.cl(x0, y0, 10)
    w = s.section([(pd, 45, 1.6)], (x0, y0, 0), "front", (200, 248), 2, center=(x0, H + 1.5))
    q.dimh(x0 - 8, x0 + 8, y0, -24, pre="Ø"); s.leader(q.p(x0 + 1.2, y0 + 1.2), (222, 232), f"Ø{num(ROD_HOLE)}", 2.8); w.dimv(H, H + 3, x0 + 8, 22); s.leader(w.p(x0 - 7.5, H + 2.5), (176, 262), "1×45°", 2.8)
    bs = BY["badge"]
    b = s.view([bs.shape], "front", (322, 226), 1, center=(0, BADGE_Z)); b.title("Шильдик M 1:1", 42)
    b.dimh(-BADGE_W / 2, BADGE_W / 2, BADGE_Z - BADGE_H / 2, -40); b.dimv(BADGE_Z - BADGE_H / 2, BADGE_Z + BADGE_H / 2, -BADGE_W / 2, -62)
    s.view([bs.shape], "left", (398, 226), 1, center=(75, BADGE_Z))
    s.note(262, 172, [f"1. Пластина {num(BADGE_T)} мм, тёмно-серая; буквы и линия +{num(BADGE_RISE)} мм, оранжевые.", "2. Печатать плашмя, буквами вверх. Сменить пластик на высоте 1,2 мм.", "3. Клеить в углубление корпуса поз. 2."], 2.7, "Шильдик")
    s.note(28, 128, ["1. Антенну положить между упорами площадки, закрепить", "    двусторонней лентой.", "2. Подкладка: под шайбу рым-гайки, печатать сплошной, 100 %.", "3. Печатать плашмя, без поддержек."], 2.7, "Площадка и подкладка")
    return s

def s22():
    s = Sheet("YRYS-01-10", "Теплоизоляция и прокладка", "Insulation panels, battery pad", "1:2", f"XPS {num(FOAM_T)} мм; EVA {num(BANK_PAD)} мм", "≈ 13", PR)
    names = (("foam_front", "Передняя, 1 шт.", "front"), ("foam_rear", "Задняя, 1 шт.", "rear"), ("foam_left", "Боковая, 2 шт.", "left"))
    for i, (n, t, vw) in enumerate(names):
        sh = BY[n].shape; b = sh.BoundingBox(); w = max(b.xlen, b.ylen) / 2
        v = s.view([sh], vw, (75 + i * 98, 205), 0.5, center=(0, 100)); v.title(f"{t} поз. {NO[key_of(BY[n])]}", 48)
        v.dimh(-w, w, b.zmin, -52); v.dimv(b.zmin, b.zmax, -w, -36)
    v = s.view([BY["bank_pad"].shape], "top", (366, 205), 0.5, center=BANK_POS); v.title(f"Прокладка поз. {NO['bank_pad']}", 48)
    v.dimh(BANK_POS[0] - 40, BANK_POS[0] + 40, BANK_POS[1] - 25, -22); v.dimv(BANK_POS[1] - 25, BANK_POS[1] + 25, BANK_POS[0] - 40, -28)
    s.note(28, 130, ["1. Как и на модели сайта, корпус изнутри утеплён пенопластом. Там в расчёте 20 мм;", "    здесь помещается 6 мм (от стенки до полки 10,5 мм). Тепловой режим — TBD, испытание на холоде.",
                     "2. Резать ножом по линейке, клеить к стенкам корпуса поз. 2 двусторонней лентой.", "3. Боковые панели заканчиваются ниже вентиляционных щелей: верхний уровень обдувается,", "    нижние два остаются тёплыми.",
                     "4. Низ панелей от дна корпуса: передняя 28, задняя 52, боковые 8 мм.", "5. Толщина пенопласта 6 мм: выбрать лист 5 или 6 мм."], 2.8)
    return s

SHEETS = [s01, s02, s03, s04, s05, s06, s07, s08, s09, s10, s11, s12, s13, s14, s15, s16, s17, s18, s19, s20, s21, s22]

def lint(s):
    """Проверка листа: тексты не должны накладываться друг на друга и выходить за рамку."""
    bx, bad = [], []
    for e in s.e:
        if e[0] != "T" or not e[3].strip(): continue
        _, _, (x, y), t, h, al, rot, bold, _ = e
        w = tw(t, h, bold); o = {"l": 0, "c": -w / 2, "r": -w}[al]
        bx.append((t, (x + o, y, x + o + w, y + h) if not rot else (x - h, y + o, x, y + o + w)))
    for i, (t, a) in enumerate(bx):
        if a[0] < X0 or a[1] < Y0 or a[2] > X1 or a[3] > Y1: bad.append(f"«{t}» выходит за рамку")
        for u, b in bx[i + 1:]:
            if min(a[2], b[2]) - max(a[0], b[0]) > 0.3 and min(a[3], b[3]) - max(a[1], b[1]) > 0.3: bad.append(f"«{t}» × «{u}»")
    return bad

def make(i):
    """Построить один лист: PDF, DXF, DWG."""
    s = SHEETS[i]().finish(i + 1, len(SHEETS))
    name = f"{i + 1:02d}_{s.no}"
    c = canvas.Canvas(str(OUT / "pdf" / f"{name}.pdf"), pagesize=(A3[0] * 72 / 25.4, A3[1] * 72 / 25.4))
    c.setTitle(f"{s.no} {s.ru}"); c.setAuthor("YRYS"); s.pdf(c); c.save()
    dxf, dwg = OUT / "dxf" / f"{name}.dxf", OUT / "dwg" / f"{name}.dwg"
    s.dxf(dxf)
    conv = os.environ.get("DXF2DWG") or shutil.which("dxf2dwg")
    if conv: subprocess.run([conv, "-y", "-o", str(dwg), str(dxf)], capture_output=True)
    return name, lint(s), bool(conv) and dwg.exists()

def merge():
    """Все листы одним файлом PDF."""
    import pymupdf as fitz
    d = fitz.open()
    for f in sorted((OUT / "pdf").glob("*.pdf")): d.insert_pdf(fitz.open(f))
    d.set_metadata({"title": "YRYS SATELLITE — комплект чертежей, Rev. " + REV, "author": "YRYS"})
    d.save(OUT / f"YRYS_SATELLITE_drawings_rev{REV}.pdf", garbage=4, deflate=True)
    return len(d)

def main(sel):
    for d in ("pdf", "dxf", "dwg"): (OUT / d).mkdir(parents=True, exist_ok=True)
    idx = [int(a) - 1 for a in sel] or list(range(len(SHEETS)))
    err = 0
    with ProcessPoolExecutor(4, mp_context=mp.get_context("spawn")) as ex:
        for i, f in {i: ex.submit(make, i) for i in idx}.items():
            try:
                name, bad, dwg = f.result()
                print("лист", name, "" if dwg else "(без DWG)", flush=True)
                for b in bad: print("    наложение:", b)
                err += len(bad)
            except Exception as e:
                import traceback; err += 1
                print("ОШИБКА лист", i + 1, "".join(traceback.format_exception(e))[-900:], flush=True)
    print("Листов в общем PDF:", merge(), " замечаний:", err)
    return 1 if err else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
