"""
Картинки модели: собранный вид, разнесённый, прозрачный корпус, разрез, ортогональные виды, полки, размещение электроники.
Запуск: python render.py [имя ...]   → out/renders/*.png
"""
import sys
from pathlib import Path
import numpy as np
import vtk
from vtk.util.numpy_support import vtk_to_numpy, numpy_to_vtk, numpy_to_vtkIdTypeArray
from PIL import Image, ImageDraw, ImageFont
import model
from params import *

OUT = Path(__file__).parent / "out" / "renders"
METAL = {"steel": (0.9, 0.32), "brass": (0.9, 0.35), "gold": (0.9, 0.3)}

LABELS = {
 "esp32": "ESP32 DevKit\nмикроконтроллер", "imu": "IMU\nакселерометр + гироскоп", "mag": "Магнитометр\n3 оси", "bmp280": "BMP280\nдавление, высота",
 "bme280": "BME280\nтемпература, влажность", "gps": "GPS NEO-6M\nприёмник", "gps_ant": "Антенна GPS\nкерамическая", "lora": "LoRa SX1278\nтелеметрия 433 МГц",
 "antenna": "Антенна 433 МГц", "sd": "MicroSD\nзапись данных", "ds18b20": "DS18B20\nтемпература аккумулятора", "bank": "Аккумулятор\n10 000 мА·ч", "pdm": "Модуль\nраспределения питания",
 "ina219": "INA219\nток и напряжение", "proto": "Макетная плата", "switch": "Выключатель питания", "usb_panel_charge": "USB-C: зарядка", "usb_panel_data": "USB-C: данные ESP32",
 "sma": "Разъём SMA", "cover": "Крышка", "shell": "Корпус", "base": "Дно, платформа питания", "deck2": "Средняя полка", "deck3": "Верхняя полка", "badge": "Шильдик",
 "strap_1": "Скоба аккумулятора", "duct_lower_left": "Кабельный короб", "duct_upper_right": "Кабельный короб", "duct_lower_right": "Кабельный короб", "service_panel": "Сервисная панель", "eye_nut_0": "Рым-гайки M3\nточки подвеса", "foam_front": "Теплоизоляция",
 "gps_tray": "Площадка антенны", "rod_1": "Шпильки M3", "lug_pad_1": "Подкладки подвеса",
}
_mesh = {}

def poly(shape, clip=None):
    """Тело → сетка с правильными нормалями + линии рёбер."""
    k = (id(shape), clip)
    if k in _mesh:
        return _mesh[k]
    s = shape
    if clip is not None:
        s = shape.intersect(clip)
    v, t = s.tessellate(0.08, 0.25)
    if not t:
        _mesh[k] = None
        return None
    pts = vtk.vtkPoints(); pts.SetData(numpy_to_vtk(np.array([p.toTuple() for p in v]), deep=1))
    a = np.array(t, dtype=np.int64)
    cells = np.hstack([np.full((len(a), 1), 3), a]).ravel()
    ca = vtk.vtkCellArray(); ca.ImportLegacyFormat(numpy_to_vtkIdTypeArray(cells, deep=1))
    pd = vtk.vtkPolyData(); pd.SetPoints(pts); pd.SetPolys(ca)
    cl = vtk.vtkCleanPolyData(); cl.SetInputData(pd); cl.SetTolerance(1e-6)
    n = vtk.vtkPolyDataNormals(); n.SetInputConnection(cl.GetOutputPort()); n.SetFeatureAngle(32); n.SplittingOn(); n.ConsistencyOn(); n.Update()
    fe = vtk.vtkFeatureEdges(); fe.SetInputConnection(cl.GetOutputPort()); fe.SetFeatureAngle(32); fe.BoundaryEdgesOff(); fe.NonManifoldEdgesOff(); fe.ColoringOff(); fe.Update()
    _mesh[k] = (n.GetOutput(), fe.GetOutput())
    return _mesh[k]


class Scene:
    def __init__(s, w=2400, h=1800, bg=(1, 1, 1), edges=True):
        s.w, s.h, s.edges = w, h, edges
        s.r = vtk.vtkRenderer(); s.r.SetBackground(*bg)
        s.win = vtk.vtkRenderWindow(); s.win.SetOffScreenRendering(1); s.win.SetSize(w, h); s.win.SetMultiSamples(8)
        s.win.SetAlphaBitPlanes(1)
        s.win.AddRenderer(s.r)
        s.r.SetUseDepthPeeling(1); s.r.SetMaximumNumberOfPeels(12); s.r.SetOcclusionRatio(0.02)
        for pos, inten in (((-0.6, -1, 1.3), 0.95), ((1.2, -0.5, 0.5), 0.45), ((0.2, 1, 0.8), 0.35), ((0, -0.4, -1), 0.18)):
            l = vtk.vtkLight(); l.SetLightTypeToSceneLight()
            l.SetPosition(*[c * 1000 for c in pos]); l.SetFocalPoint(0, 0, 100); l.SetIntensity(inten); s.r.AddLight(l)
        s.r.SetAmbient(0.35, 0.35, 0.35)
        s.anchor = {}

    def add(s, part, offset=(0, 0, 0), opacity=1.0, clip=None):
        for _, shp, col in part.bodies:
            m = poly(shp, clip)
            if m is None:
                continue
            for k, pd in enumerate(m):
                if k and (not s.edges or part.group == "wiring"):
                    continue
                mp = vtk.vtkPolyDataMapper(); mp.SetInputData(pd); mp.ScalarVisibilityOff()
                if k:
                    mp.SetResolveCoincidentTopologyToPolygonOffset(); mp.SetRelativeCoincidentTopologyLineOffsetParameters(-1, -1)
                a = vtk.vtkActor(); a.SetMapper(mp); a.SetPosition(*offset)
                p = a.GetProperty()
                c = COLORS[col]
                if k:
                    dark = sum(c) < 0.5
                    p.SetColor(*(tuple(min(1, x + 0.24) for x in c) if dark else tuple(x * 0.35 for x in c))); p.SetLineWidth(1.6); p.SetOpacity(min(1, opacity * (1.0 if opacity == 1 else 3.0))); p.LightingOff()
                else:
                    p.SetColor(*c); p.SetOpacity(opacity); p.SetAmbient(0.32); p.SetDiffuse(0.75)
                    sp = col in METAL
                    p.SetSpecular(0.55 if sp else 0.14); p.SetSpecularPower(30 if sp else 14)
                s.r.AddActor(a)
        bb = part.shape.BoundingBox()
        c = part.label or ((bb.xmin + bb.xmax) / 2, (bb.ymin + bb.ymax) / 2, (bb.zmin + bb.zmax) / 2)
        s.anchor[part.name] = tuple(c[i] + offset[i] for i in range(3))

    def cam(s, direction, up=(0, 0, 1), focus=(0, 0, 100), scale=130, shift=(0, 0)):
        """Параллельная проекция: scale — половина высоты кадра в мм."""
        c = s.r.GetActiveCamera(); c.ParallelProjectionOn()
        d = np.array(direction, float); d /= np.linalg.norm(d)
        u = np.array(up, float); right = np.cross(-d, u); right /= np.linalg.norm(right); u2 = np.cross(right, -d)
        f = np.array(focus, float) + right * shift[0] + u2 * shift[1]
        c.SetFocalPoint(*f); c.SetPosition(*(f + d * 1500)); c.SetViewUp(*u); c.SetParallelScale(scale)
        s.r.ResetCameraClippingRange()
        s.basis = (f, right, u2, scale)

    def px(s, p):
        f, r, u, sc = s.basis
        d = np.array(p) - f
        k = s.h / 2 / sc
        return s.w / 2 + d @ r * k, s.h / 2 - d @ u * k

    def shot(s):
        s.win.Render()
        g = vtk.vtkWindowToImageFilter(); g.SetInput(s.win); g.ReadFrontBufferOff(); g.Update()
        im = g.GetOutput(); w, h, _ = im.GetDimensions()
        return Image.fromarray(vtk_to_numpy(im.GetPointData().GetScalars()).reshape(h, w, -1)[::-1, :, :3].copy())


def annotate(img, sc, items, title, sub="", size=34, margin=40, gap=18, foot=True):
    """Подписи столбцами слева и справа, выноски не пересекаются: порядок подписей = порядок точек по высоте."""
    d = ImageDraw.Draw(img)
    f, fb = ImageFont.truetype(font(), int(size * 0.8)), ImageFont.truetype(font(True), size)
    side = {"L": [], "R": []}
    for it in items:
        name, where = (it if isinstance(it, tuple) else (it, None))
        x, y = sc.px(sc.anchor[name])
        side[where or ("L" if x < img.width / 2 else "R")].append((y, x, name))
    top0 = margin + 150
    for k, arr in side.items():
        arr.sort()
        hs = [size * 1.05 + (size * 0.95 if "\n" in LABELS[n] else 0) for _, _, n in arr]
        # расставляем: не выше своей очереди, затем подтягиваем вверх, если не помещается
        ys, y = [], top0
        for (py, _, _), h in zip(arr, hs):
            y = max(y, py - h / 2); ys.append(y); y += h + gap
        lim = img.height - margin - 50
        for i in range(len(ys) - 1, -1, -1):
            ys[i] = min(ys[i], lim - hs[i]); lim = ys[i] - gap
        for (py, px, n), y, h in zip(arr, ys, hs):
            lines = LABELS[n].split("\n")
            wmax = max(d.textlength(lines[0], font=fb), *(d.textlength(q, font=f) for q in lines[1:]), 0)
            x = margin if k == "L" else img.width - margin - wmax
            d.text((x, y), lines[0], font=fb, fill=(20, 22, 26))
            for i, q in enumerate(lines[1:]):
                d.text((x, y + size * 1.1 + i * size), q, font=f, fill=(95, 100, 108))
            xe = x + d.textlength(lines[0], font=fb) + 12 if k == "L" else x - 12
            ym = y + size * 0.62
            xk = xe + 40 if k == "L" else xe - 40
            d.line([(xe, ym), (xk, ym), (px, py)], fill=(230, 95, 20), width=3)
            d.ellipse([px - 7, py - 7, px + 7, py + 7], fill=(230, 95, 20), outline=(255, 255, 255), width=2)
    ft = ImageFont.truetype(font(True), 52); fs = ImageFont.truetype(font(), 30)
    d.text((margin, margin), title, font=ft, fill=(20, 22, 26))
    if sub:
        d.text((margin, margin + 66), sub, font=fs, fill=(95, 100, 108))
    fn = ImageFont.truetype(font(), 24)
    if foot: d.text((margin, img.height - margin - 24), f"YRYS SATELLITE · Rev. {REV} · CAD-модель, не фото. Размеры модулей — TBD", font=fn, fill=(140, 145, 152))
    return img

ISO = (-0.75, -1.25, 0.75)
MODULES = ["esp32", "imu", "mag", "bmp280", "bme280", "gps", "gps_ant", "lora", "sd", "ds18b20", "bank", "pdm", "ina219", "proto", "switch", "usb_panel_charge", "usb_panel_data", "sma"]
ENC = lambda p: p.group == "enclosure" or p.name.startswith(("scr_m3x8c_cover", "ins_m3_cover", "ins_m3_base", "wash_m3_top", "eye_nut"))
FOAM = lambda p: p.key.startswith("foam")

def r_assembled(P):
    s = Scene()
    for p in P: s.add(p)
    s.cam(ISO, scale=205, focus=(0, 0, 45))
    s.anchor["shell"] = (-75, -20, 90); s.anchor["antenna"] = (0, -60, -90); s.anchor["cover"] = (60, -75, 198.5); s.anchor["bme280"] = (-75, 0, 164)
    LABELS["bme280"], old = "Вентиляция датчиков\nщели 4×28 мм", LABELS["bme280"]
    im = annotate(s.shot(), s, ["shell", "cover", "badge", "antenna", "eye_nut_0", ("lug_pad_1", "L"), "bme280"], "Собранный спутник", "Корпус 150 × 150 × 200 мм; антенна и рым-гайки выступают")
    LABELS["bme280"] = old
    return im

def r_rear(P):
    s = Scene()
    for p in P: s.add(p)
    s.cam((0.85, 1.2, 0.6), scale=205, focus=(0, 0, 45))
    s.anchor["antenna"] = (0, -60, -90)
    s.anchor["service_panel"] = (34, 75, 40)
    return annotate(s.shot(), s, ["service_panel", "switch", "usb_panel_charge", "usb_panel_data", "antenna"], "Вид сзади: сервисная панель", "Питание, зарядка и прошивка — без разборки корпуса")

def r_transparent(P):
    # два кадра с одной камеры — без корпуса и с корпусом — складываются как стекло
    glass = lambda p: p.key in ("shell", "cover", "badge")
    s, g = Scene(), Scene()
    for p in P:
        if FOAM(p): continue
        if not glass(p): s.add(p)
        g.add(p)
    for q in (s, g): q.cam(ISO, scale=158, focus=(0, 0, 88))
    im = Image.blend(s.shot(), g.shot(), 0.24)
    return annotate(im, s, [m for m in MODULES if m not in ("switch", "usb_panel_charge", "usb_panel_data", "ina219")], "Прозрачный корпус", "Теплоизоляция скрыта, чтобы показать электронику")

def r_exploded(P):
    s = Scene(3000, 3400)
    for p in P:
        if p.group == "wiring": continue
        s.add(p, p.explode)
    s.cam((-0.62, -1.3, 0.55), scale=375, focus=(130, 0, 180), shift=(-5, -52))
    keys = [(m, "L") for m in MODULES if m not in ("esp32", "proto", "bmp280", "gps_ant", "ina219")]
    s.anchor["eye_nut_0"] = s.anchor["eye_nut_3"]
    s.anchor["foam_front"] = tuple(np.array(s.anchor["foam_front"]) + (30, 0, -40))
    s.anchor["shell"] = (270 + 45, -75, 176)      # точка на передней стенке выше шильдика
    for n, x in (("usb_panel_charge", USB1_X), ("usb_panel_data", USB2_X)):
        s.anchor[n] = (x, 72 + 125, SP_Z + 11)
    keys += ["deck2", "deck3", "base", "strap_1", "gps_tray", "antenna", "service_panel"]
    keys = [(k if isinstance(k, tuple) else (k, "L")) for k in keys]
    keys += [(k, "R") for k in ("cover", "shell", "badge", "foam_front", "eye_nut_0", "lug_pad_1", "esp32", "gps_ant", "proto", "bmp280", "ina219")]
    return annotate(s.shot(), s, keys, "Разнесённый вид", "Слева этажерка с электроникой, справа корпус, крышка и теплоизоляция. Провода не показаны", size=32, gap=12)

def r_section(P):
    s = Scene()
    import cadquery as cq
    half = cq.Workplane("XY").box(400, 400, 700).translate((0, 200, 100)).val()     # оставляем заднюю половину
    for p in P:
        if p.key in ("shell", "cover", "badge") or FOAM(p):
            s.add(p, clip=half)
        elif p.shape.BoundingBox().ymax > 0 or p.group != "enclosure" and not ENC(p):
            s.add(p)
    s.cam((-0.35, -1.3, 0.35), scale=152, focus=(0, 0, 100))
    return annotate(s.shot(), s, ["gps_ant", "gps", "bme280", "bmp280", "esp32", "proto", "sd", "imu", "bank", "deck2", "deck3", "base", "cover", "duct_upper_right"], "Разрез по середине корпуса", "Передняя половина корпуса убрана; видны три уровня")

def ortho(P, title, d, up=(0, 0, 1), focus=(0, 0, 24), scale=222, size=(1500, 2000), foot=False):
    s = Scene(*size)
    for p in P: s.add(p)
    s.cam(d, up, focus, scale)
    l = vtk.vtkLight(); l.SetLightTypeToHeadlight(); l.SetIntensity(0.55); s.r.AddLight(l)      # свет от камеры: виды сзади и снизу не темнее остальных
    return annotate(s.shot(), s, [], title, foot=foot)

def r_ortho(P):
    v = [("Спереди", (0, -1, 0)), ("Слева", (-1, 0, 0)), ("Сзади", (0, 1, 0)), ("Справа", (1, 0, 0))]
    a = [ortho(P, t, d) for t, d in v]
    top = ortho(P, "Сверху", (0, 0, 1), (0, 1, 0), (0, 0, 100), 100, (3000, 1500), True)
    bot = ortho(P, "Снизу", (0, 0, -1), (0, 1, 0), (0, 0, 100), 100, (3000, 1500))
    im = Image.new("RGB", (6000, 3500), "white")
    for i, q in enumerate(a): im.paste(q, (i * 1500, 0))
    im.paste(top, (0, 2000)); im.paste(bot, (3000, 2000))
    return im.resize((3600, 2100), Image.LANCZOS)

def level(P, title, sub, take, labels, focus, scale=80, d=(-0.75, -1.25, 1.0), wires=(), points={}):
    s = Scene()
    for p in P:
        if take(p) or p.name in wires: s.add(p)
    s.anchor.update(points)
    s.cam(d, scale=scale, focus=focus)
    return annotate(s.shot(), s, labels, title, sub)

def zone(z0, z1):
    def t(p):
        if p.group in ("enclosure", "wiring") or p.key in ("rod", "antenna", "sma", "service_panel", "switch", "usb_panel") or ENC(p): return False
        b = p.shape.BoundingBox(); c = (b.zmin + b.zmax) / 2
        return z0 <= c <= z1
    return t

def r_level_upper(P):
    return level(P, "Верхний уровень", "Навигация и датчики воздуха", zone(133, 197), ["gps", "gps_ant", "bme280", "bmp280", "mag", "deck3", "gps_tray"], (0, 0, 152), wires=("w_gps", "w_bme", "w_bmp", "w_mag", "w_coax_gps"))
def r_level_middle(P):
    return level(P, "Средний уровень", "Управление и связь", lambda p: zone(64, 125)(p) and not p.key == "duct", ["esp32", "imu", "lora", "sd", "proto", "deck2"], (0, 0, 84), wires=("w_imu", "w_lora", "w_sd"))
def r_level_lower(P):
    f = zone(-1, 45)
    return level(P, "Нижний уровень", "Питание", lambda p: f(p) or p.key in ("service_panel", "switch", "usb_panel", "sma"), ["bank", "pdm", "ina219", "ds18b20", "strap_1", "switch", "usb_panel_charge", "usb_panel_data", "sma", "base", "duct_lower_left"], (0, 0, 22), wires=("w_bank", "w_chg", "w_sw"), scale=92, points={"switch": (SW_X, 56, SP_Z + 3.5), "duct_lower_left": (-43, 53, 45), "base": (66, -20, 3)})
def r_platforms(P):
    s = Scene(3000, 1300)
    for k, x in (("base", -175), ("deck2", 0), ("deck3", 160)):
        p = next(q for q in P if q.key == k)
        s.add(p, (x, 0, {"base": 0, "deck2": -Z_DECK2, "deck3": -Z_DECK3}[k]))
    s.cam((-0.35, -1.0, 1.35), focus=(0, 0, 0), scale=142, shift=(-2, 0))
    im = s.shot(); s.anchor = {k: v for k, v in s.anchor.items()}
    d = annotate(im, s, [], "Три монтажные платформы", "Дно с креплениями питания, средняя полка, верхняя полка с кабельным каналом")
    return d

ALL = {k[2:]: v for k, v in list(globals().items()) if k.startswith("r_")}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    P = model.build()
    for i, (n, f) in enumerate(ALL.items()):
        if len(sys.argv) > 1 and n not in sys.argv[1:]:
            continue
        f(P).save(OUT / f"{i + 1:02d}_{n}.png", optimize=True)
        print("рендер:", n, flush=True)
