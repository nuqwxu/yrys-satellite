"""
Чертёжный лист A3. Все линии и тексты копятся в одном списке и выводятся одинаково в PDF и DXF.
Проекции строит ядро OpenCascade (HLR — удаление невидимых линий) прямо из 3D-тел.
"""
import math
from pathlib import Path
import cadquery as cq
import ezdxf
from ezdxf.enums import TextEntityAlignment as TA
from OCP.BRep import BRep_Builder
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepLib import BRepLib
from OCP.GCPnts import GCPnts_QuasiUniformDeflection
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Line
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
from OCP.TopAbs import TopAbs_EDGE
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS, TopoDS_Compound
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from shapely.geometry import LineString, MultiLineString, Polygon
from shapely.ops import unary_union
from params import REV, PROJECT, font

pdfmetrics.registerFont(TTFont("R", font())); pdfmetrics.registerFont(TTFont("B", font(True)))
DATE = "22.12.2026"
A3 = (420.0, 297.0)
X0, X1, Y0, Y1 = 20.0, 410.0, 10.0, 287.0      # рамка ISO 5457
TBW, TBH = 180.0, 52.0
# слой: толщина линии мм, штрихи, цвет AutoCAD
LAYERS = {"OUTLINE": (0.5, None, 7), "THIN": (0.25, None, 7), "HIDDEN": (0.25, (3, 1.2), 8), "CENTER": (0.18, (8, 1.5, 1, 1.5), 1), "PHANTOM": (0.25, (8, 1.2, 1, 1.2, 1, 1.2), 5),
          "DIM": (0.18, None, 3), "HATCH": (0.13, None, 9), "TEXT": (0.18, None, 7), "FRAME": (0.7, None, 7), "CUT": (0.7, (8, 1.5, 1, 1.5), 1), "WIRE": (0.35, None, 7)}

VIEWS = {  # имя: (на наблюдателя, вправо)
    "front": ((0, -1, 0), (1, 0, 0)), "rear": ((0, 1, 0), (-1, 0, 0)), "left": ((-1, 0, 0), (0, -1, 0)), "right": ((1, 0, 0), (0, 1, 0)),
    "top": ((0, 0, 1), (1, 0, 0)), "bottom": ((0, 0, -1), (1, 0, 0)), "iso": ((-0.62, -1.0, 0.62), None)}

def basis(view):
    n, x = VIEWS[view] if isinstance(view, str) else view
    n = cq.Vector(*n).normalized()
    x = cq.Vector(*x) if x else cq.Vector(0, 0, 1).cross(n)
    x = x.normalized()
    return n, x, n.cross(x)

def tw(s, h, bold=False):
    return pdfmetrics.stringWidth(s, "B" if bold else "R", h / 0.72 * 1.0) if s else 0

def num(v, d=1):
    t = f"{v:.{d}f}"
    if "." in t: t = t.rstrip("0").rstrip(".")   # у целых чисел конечный ноль значащий
    return "0" if t in ("", "-0") else t.replace(".", ",")


def _edges(comp, tol):
    out = []
    if comp is None or comp.IsNull():
        return out
    BRepLib.BuildCurves3d_s(comp)
    ex = TopExp_Explorer(comp, TopAbs_EDGE)
    while ex.More():
        c = BRepAdaptor_Curve(TopoDS.Edge_s(ex.Current()))
        a, b = c.FirstParameter(), c.LastParameter()
        P = lambda t: (c.Value(t).X(), c.Value(t).Y())
        if c.GetType() == GeomAbs_Line:
            p, q = P(a), P(b)
            if math.dist(p, q) > 1e-3:
                out.append(("L", p, q))
        elif c.GetType() == GeomAbs_Circle:
            k = c.Circle(); o, r = k.Location(), k.Radius()
            if b - a > 2 * math.pi - 1e-4:
                out.append(("C", (o.X(), o.Y()), r))
            else:
                p, m, q = P(a), P((a + b) / 2), P(b)
                out.append(("A", (o.X(), o.Y()), r, p, m, q))
        else:
            d = GCPnts_QuasiUniformDeflection(c, tol)
            pts = [(d.Value(i).X(), d.Value(i).Y()) for i in range(1, d.NbPoints() + 1)] if d.IsDone() else [P(a), P(b)]
            out.append(("P", pts))
        ex.Next()
    return out

def _key(e):
    r = lambda p: (round(p[0], 2), round(p[1], 2))
    if e[0] == "L": return ("L",) + tuple(sorted((r(e[1]), r(e[2]))))
    if e[0] == "C": return ("C", r(e[1]), round(e[2], 2))
    if e[0] == "A": return ("A", r(e[1]), round(e[2], 2)) + tuple(sorted((r(e[3]), r(e[5]))))
    return ("P",) + tuple(sorted((r(e[1][0]), r(e[1][-1])))) + (len(e[1]),)

def project(shapes, view, hidden=True, tol=0.05):
    """Видимые и невидимые линии проекции в координатах вида (мм модели)."""
    n, x, _ = basis(view)
    algo = HLRBRep_Algo()
    for s in shapes:
        algo.Add(s.wrapped)
    algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(*n.toTuple()), gp_Dir(*x.toTuple()))))
    algo.Update(); algo.Hide()
    h = HLRBRep_HLRToShape(algo)
    def uniq(parts, seen):
        o = []
        for c in parts:
            for e in _edges(c, tol):
                k = _key(e)
                if k not in seen:
                    seen.add(k); o.append(e)
        return o
    seen = set()
    vis = uniq([h.VCompound(), h.OutLineVCompound()], seen)
    hid = uniq([h.HCompound(), h.OutLineHCompound()], seen) if hidden else []
    return vis, hid

def cut_faces(shape, plane_pt, view):
    """Сечение тела плоскостью: многоугольники в координатах вида."""
    n, x, y = basis(view)
    f = cq.Face.makePlane(900, 900, cq.Vector(*plane_pt), n)
    polys = []
    for s in shape.Solids():
        try:
            r = s.intersect(f)
        except Exception:
            continue
        for fc in r.Faces():
            def ring(w):
                pts = []
                for e in _ordered(w):
                    pts += e
                return [(cq.Vector(p).dot(x), cq.Vector(p).dot(y)) for p in pts]
            p = Polygon(ring(fc.outerWire()), [ring(w) for w in fc.innerWires()])
            if p.is_valid and p.area > 0.05:
                polys.append(p)
            elif not p.is_valid:
                polys.append(p.buffer(0))
    return polys

def _ordered(w):
    from OCP.BRepTools import BRepTools_WireExplorer
    from OCP.TopAbs import TopAbs_REVERSED
    ex = BRepTools_WireExplorer(w.wrapped)
    out = []
    while ex.More():
        ed = cq.Edge(ex.Current())
        k = 1 if ed.geomType() == "LINE" else 24
        pts = [p.toTuple() for p in ed.positions([i / k for i in range(k + 1)])]
        if ex.Current().Orientation() == TopAbs_REVERSED:
            pts = pts[::-1]
        out.append(pts[:-1])
        ex.Next()
    return out

def half(plane_pt, view):
    """Полупространство за секущей плоскостью."""
    n, x, _ = basis(view)
    return cq.Workplane(cq.Plane(origin=cq.Vector(*plane_pt), xDir=x, normal=n)).rect(1200, 1200).extrude(-900).val()


class Sheet:
    all = []
    def __init__(s, no, ru, en, scale, material="—", mass="—", kind="Сборочный чертёж / Assembly"):
        s.e = []          # примитивы листа
        s.no, s.ru, s.en, s.scale, s.material, s.mass, s.kind = no, ru, en, scale, material, mass, kind

    # ── примитивы ──
    def line(s, p, q, layer="THIN"): s.e.append(("L", layer, p, q))
    def poly(s, pts, layer="THIN", close=False, fill=None): s.e.append(("P", layer, list(pts) + ([pts[0]] if close else []), fill))
    def circle(s, c, r, layer="THIN", fill=None): s.e.append(("C", layer, c, r, fill))
    def arc(s, c, r, a0, a1, layer="THIN"): s.e.append(("A", layer, c, r, a0, a1))
    def text(s, p, t, h=2.5, align="l", rot=0, bold=False, layer="TEXT", bg=False):
        s.e.append(("T", layer, p, str(t), h, align, rot, bold, bg))
    def rect(s, x, y, w, h, layer="THIN", fill=None): s.poly([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], layer, True, fill)
    def arrow(s, tip, ang, L=2.8, layer="DIM"):
        a, w = math.radians(ang), 0.45
        b = (tip[0] - L * math.cos(a), tip[1] - L * math.sin(a))
        s.poly([tip, (b[0] - w * math.sin(a), b[1] + w * math.cos(a)), (b[0] + w * math.sin(a), b[1] - w * math.cos(a))], layer, True, 0)
    def note(s, x, y, lines, h=2.8, title="Примечания / Notes"):
        if title: s.text((x, y), title, h * 1.1, bold=True); y -= h * 2
        for t in lines:
            s.text((x + tw(" " * (len(t) - len(t.lstrip())), h), y), t.lstrip(), h); y -= h * 1.75
        return y
    def table(s, x, y, widths, rows, h=2.3, rh=4.6, head=1, aligns=None):
        """Таблица; y — верх."""
        W = sum(widths)
        for i, r in enumerate(rows):
            yy = y - i * rh
            s.line((x, yy), (x + W, yy), "OUTLINE" if i <= head else "THIN")
            cx = x
            for j, c in enumerate(r):
                al = "c" if i < head else (aligns[j] if aligns else "l")
                px = {"l": cx + 1.2, "c": cx + widths[j] / 2, "r": cx + widths[j] - 1.2}[al]
                hh = h
                w = tw(str(c), h, i < head)
                if w > widths[j] - 2: hh = h * (widths[j] - 2) / w
                s.text((px, yy - rh / 2 - hh * 0.36), c, hh, al, bold=i < head)
                cx += widths[j]
        yb = y - len(rows) * rh
        s.line((x, yb), (x + W, yb), "OUTLINE")
        cx = x
        for w in [0] + widths:
            cx += w; s.line((cx, y), (cx, yb), "THIN" if x < cx < x + W - 0.01 else "OUTLINE")
        return yb

    # ── размеры (на бумаге) ──
    def dim(s, p, q, off, scale, axis, txt=None, pre="", suf="", h=2.8, shift=0.0):
        """Линейный размер между точками p и q. off — координата размерной линии на бумаге; axis: h | v."""
        i = 0 if axis == "h" else 1
        val = abs(p[i] - q[i]) / scale
        t = pre + (txt if txt is not None else num(val)) + suf
        a, b = (p, q) if p[i] < q[i] else (q, p)
        mk = lambda v, o: (v, o) if axis == "h" else (o, v)
        for r in (a, b):
            sg = 1 if off > r[1 - i] else -1
            s.line(mk(r[i], r[1 - i] + sg * 0.8), mk(r[i], off + sg * 1.5), "DIM")
        L = b[i] - a[i]; w = tw(t, h)
        ang = 0 if axis == "h" else 90
        small = L < 7
        if small:
            s.line(mk(a[i] - 5, off), mk(b[i] + 5, off), "DIM")
            s.arrow(mk(a[i], off), ang); s.arrow(mk(b[i], off), ang + 180)
        else:
            s.line(mk(a[i], off), mk(b[i], off), "DIM")
            s.arrow(mk(a[i], off), ang + 180); s.arrow(mk(b[i], off), ang)
        mid = (a[i] + b[i]) / 2 + shift
        if L < w + (6 if not small else 0) and not shift:
            mid = b[i] + 5.5 + w / 2 if small else b[i] + 1.5 + w / 2
            s.line(mk(b[i], off), mk(mid + w / 2, off), "DIM")
        pos = (mid, off + 0.9) if axis == "h" else (off - 0.9, mid)
        s.text(pos, t, h, "c", 0 if axis == "h" else 90, layer="DIM")

    def leader(s, tip, knee, t, h=2.8, dot=False, arrow=True):
        """Выноска: стрелка в tip, полка у knee с текстом (несколько строк через \\n)."""
        L = t.split("\n"); w = max(tw(q, h) for q in L)
        d = 1 if knee[0] >= tip[0] else -1
        s.line(tip, knee, "DIM"); s.line(knee, (knee[0] + d * (w + 1.5), knee[1]), "DIM")
        if dot: s.circle(tip, 0.6, "DIM", 0)
        elif arrow: s.arrow(tip, math.degrees(math.atan2(tip[1] - knee[1], tip[0] - knee[0])))
        for i, q in enumerate(L):
            s.text((knee[0] + d * 0.8, knee[1] + 0.9 if i == 0 else knee[1] - 0.8 - h - (i - 1) * h * 1.5), q, h, "l" if d > 0 else "r", layer="DIM")

    def balloon(s, tip, c, n, r=4.2):
        a = math.atan2(tip[1] - c[1], tip[0] - c[0])
        s.line((c[0] + r * math.cos(a), c[1] + r * math.sin(a)), tip, "DIM")
        s.circle(tip, 0.6, "DIM", 0); s.circle(c, r, "THIN", 1); s.text((c[0], c[1] - 1.15), n, 3.2, "c")

    # ── вид ──
    def view(s, shapes, view, at, scale, hidden=True, center=(0, 0), layer="OUTLINE"):
        v = View(s, view, at, scale, center)
        vis, hid = project(shapes, view, hidden)
        v.draw(vis, layer); v.draw(hid, "HIDDEN")
        return v

    def section(s, parts, plane_pt, view, at, scale, center=(0, 0), uncut=(), hatch=True):
        """Разрез: parts — [(тело, угол штриховки, шаг)], uncut — детали, которые по ISO не рассекают (шпильки, винты)."""
        v = View(s, view, at, scale, center)
        hs = half(plane_pt, view)
        kept, faces = [], []
        n = basis(view)[0]; d0 = cq.Vector(*plane_pt).dot(n)
        for sh, ang, step in parts:
            for so in sh.Solids():
                b = so.BoundingBox()
                cs = [cq.Vector(x, y, z).dot(n) for x in (b.xmin, b.xmax) for y in (b.ymin, b.ymax) for z in (b.zmin, b.zmax)]
                if min(cs) >= d0 - 1e-6: continue
                if max(cs) <= d0 + 1e-6: kept.append(so); continue
                kept += so.intersect(hs).Solids()
                faces.append((cut_faces(so, plane_pt, view), ang, step))
        for sh in uncut:
            kept += [q for q in sh.Solids()]
        vis, _ = project(kept, view, False)
        v.draw(vis, "OUTLINE")
        if hatch:
            for ps, ang, step in faces:
                for p in ps: v.hatch(p, ang, step)
        return v

    # ── рамка и основная надпись ──
    def finish(s, idx, total):
        s.rect(X0, Y0, X1 - X0, Y1 - Y0, "FRAME")
        for a, b in (((210, 0), (210, Y0 + 5)), ((210, A3[1]), (210, Y1 - 5)), ((0, 148.5), (X0 + 5, 148.5)), ((A3[0], 148.5), (X1 - 5, 148.5))):
            s.line(a, b, "OUTLINE")
        x, y = X1 - TBW, Y0
        s.rect(x, y, TBW, TBH, "FRAME", 1)
        L = lambda a, b, c, d, k="THIN": s.line((x + a, y + b), (x + c, y + d), k)
        lab = lambda a, b, t: s.text((x + a, y + b), t, 1.7)
        val = lambda a, b, t, h=2.8, bold=False, al="l", w=None: s.text((x + a, y + b), t, h if not w or tw(t, h, bold) <= w else h * w / tw(t, h, bold), al, bold=bold)
        for yy in (8, 16, 24): L(0, yy, 62, yy)
        L(62, 0, 62, 52, "OUTLINE"); L(20, 0, 20, 32); L(44, 0, 44, 32); L(0, 32, 62, 32, "OUTLINE")
        for i, t in enumerate(("Утвердил / Appr.", "Т. контроль / QA", "Проверил / Chk.", "Разработал / Drawn")):
            lab(1, i * 8 + 5.2, t.split(" / ")[0]); lab(1, i * 8 + 1.8, t.split(" / ")[1])
        lab(21, 29.2, "Имя / Name"); lab(45, 29.2, "Дата / Date"); val(45, 25.6, DATE, 2.3)
        lab(1, 48.8, "Статус / Status"); val(1, 43.2, "ПРЕДВАРИТЕЛЬНО", 3.2, True); val(1, 39, "PRELIMINARY — не измерено = TBD", 2.1)
        val(1, 34.5, "Неуказанные допуски ±0,3 мм (FDM)", 2.1)
        L(62, 14, 180, 14); L(62, 26, 180, 26); L(62, 40, 180, 40)
        lab(63.5, 49, "Проект / Project"); val(63.5, 42.2, PROJECT, 5, True)
        lab(136, 49, "Обозначение / Drawing No."); val(136, 42.6, s.no, 4, True, w=42)
        L(134.5, 40, 134.5, 52)
        lab(63.5, 37, "Наименование / Title"); val(63.5, 31.6, s.ru, 3.8, True, w=114); val(63.5, 27.6, s.en, 2.6, w=114)
        lab(63.5, 23, "Материал / Material"); val(63.5, 16.8, s.material, 3, w=50)
        L(116, 14, 116, 26); lab(117.5, 23, "Масса, г / Mass, g"); val(117.5, 16.8, s.mass, 3, w=28); L(147, 14, 147, 26)
        lab(148.5, 23, "Вид документа / Type"); val(148.5, 16.8, s.kind.split(" / ")[0], 2.4, w=30)
        for i, (a, t, v) in enumerate(((62, "Масштаб / Scale", s.scale), (84, "Формат / Size", "A3"), (102, "Рев. / Rev.", REV), (118, "Лист / Sheet", f"{idx} / {total}"))):
            L(a, 0, a, 14); lab(a + 1.2, 11, t); val(a + 1.2, 4, v, 4, True, w=19)
        L(140, 0, 140, 14); lab(141.2, 11, "Проекция, 1-й угол"); lab(141.2, 1.4, "мм / ISO 128, ISO 129")
        cx, cy = x + 160, y + 6.5       # знак проекции первого угла
        s.poly([(cx, cy - 2.6), (cx, cy + 2.6), (cx + 6, cy + 1.4), (cx + 6, cy - 1.4)], "THIN", True)
        s.circle((cx + 12, cy), 2.6, "THIN"); s.circle((cx + 12, cy), 1.4, "THIN")
        s.line((cx - 1.5, cy), (cx + 16, cy), "CENTER")
        return s

    # ── вывод ──
    def pdf(s, c):
        for e in s.e:
            t, layer = e[0], e[1]
            lw, dash, _ = LAYERS[layer]
            c.setLineWidth(lw * mm); c.setLineCap(1 if not dash else 0); c.setLineJoin(1)
            c.setDash([d * mm for d in dash] if dash else [])
            c.setStrokeGray(0.45 if layer == "HATCH" else 0); c.setFillGray(0)
            if t == "L": c.line(e[2][0] * mm, e[2][1] * mm, e[3][0] * mm, e[3][1] * mm)
            elif t == "P":
                p = c.beginPath(); p.moveTo(e[2][0][0] * mm, e[2][0][1] * mm)
                for q in e[2][1:]: p.lineTo(q[0] * mm, q[1] * mm)
                if e[3] is not None: c.setFillGray(e[3])
                c.drawPath(p, fill=int(e[3] is not None), stroke=1)
            elif t == "C":
                if e[4] is not None: c.setFillGray(e[4])
                c.circle(e[2][0] * mm, e[2][1] * mm, e[3] * mm, fill=int(e[4] is not None), stroke=1)
            elif t == "A":
                p = c.beginPath(); r = e[3]; x, y = e[2]; ext = (e[5] - e[4]) % 360
                p.arc((x - r) * mm, (y - r) * mm, (x + r) * mm, (y + r) * mm, e[4], ext); c.drawPath(p, stroke=1, fill=0)
            elif t == "T":
                _, _, (x, y), tx, h, al, rot, bold, bg = e
                fs = h / 0.72 * mm
                c.saveState(); c.translate(x * mm, y * mm); c.rotate(rot); c.setFont("B" if bold else "R", fs)
                w = pdfmetrics.stringWidth(tx, "B" if bold else "R", fs)
                ox = {"l": 0, "c": -w / 2, "r": -w}[al]
                if bg: c.setFillGray(1); c.rect(ox - 1, -1, w + 2, h * mm + 2, stroke=0, fill=1); c.setFillGray(0)
                c.drawString(ox, 0, tx); c.restoreState()
        c.showPage()

    def dxf(s, path):
        d = ezdxf.new("R2000"); d.encoding = "cp1251"; d.units = 4; d.header["$LTSCALE"] = 1.0
        ms = d.modelspace()
        d.styles.add("YRYS", font="arial.ttf"); d.styles.add("YRYSB", font="arialbd.ttf")
        for n, (lw, dash, col) in LAYERS.items():
            lt = "CONTINUOUS"
            if dash:
                lt = "LT_" + n
                pat = [sum(dash) if len(dash) > 0 else 0] + [v if i % 2 == 0 else -v for i, v in enumerate(dash)]
                d.linetypes.add(lt, pat, description=n)
            d.layers.add(n, color=col, linetype=lt, lineweight=int(round(lw * 100)) if int(round(lw * 100)) in (13, 18, 25, 35, 50, 70) else 25)
        for e in s.e:
            at = {"layer": e[1]}
            if e[0] == "L": ms.add_line(e[2], e[3], at)
            elif e[0] == "P":
                pts = e[2]; cl = len(pts) > 2 and math.dist(pts[0], pts[-1]) < 1e-6
                if e[3] == 0 and len(pts) == 4: ms.add_solid([pts[0], pts[1], pts[2], pts[2]], at)
                else: ms.add_lwpolyline(pts[:-1] if cl else pts, close=cl, dxfattribs=at)
            elif e[0] == "C": ms.add_circle(e[2], e[3], at)
            elif e[0] == "A": ms.add_arc(e[2], e[3], e[4], e[5], dxfattribs=at)
            elif e[0] == "T":
                _, _, p, tx, h, al, rot, bold, bg = e
                ms.add_text(tx, height=h, rotation=rot, dxfattribs={**at, "style": "YRYSB" if bold else "YRYS"}).set_placement(p, align={"l": TA.LEFT, "c": TA.CENTER, "r": TA.RIGHT}[al])
        d.saveas(path)


class View:
    """Вид на листе: переводит координаты модели в координаты бумаги."""
    def __init__(v, sheet, view, at, scale, center=(0, 0)):
        v.s, v.at, v.k, v.c, v.view = sheet, at, scale, center, view
        v.n, v.x, v.y = basis(view)

    def p(v, a, b):
        """Точка вида (мм модели в плоскости вида) → бумага."""
        return (v.at[0] + (a - v.c[0]) * v.k, v.at[1] + (b - v.c[1]) * v.k)

    def m(v, pt):
        """Точка модели XYZ → бумага."""
        q = cq.Vector(*pt)
        return v.p(q.dot(v.x), q.dot(v.y))

    def draw(v, edges, layer):
        for e in edges:
            if e[0] == "L": v.s.line(v.p(*e[1]), v.p(*e[2]), layer)
            elif e[0] == "C": v.s.circle(v.p(*e[1]), e[2] * v.k, layer)
            elif e[0] == "A":
                c = e[1]; an = [math.degrees(math.atan2(q[1] - c[1], q[0] - c[0])) for q in e[3:6]]
                a0, am, a1 = an
                if (am - a0) % 360 > (a1 - a0) % 360: a0, a1 = a1, a0
                v.s.arc(v.p(*c), e[2] * v.k, a0, a1, layer)
            else: v.s.poly([v.p(*q) for q in e[1]], layer)

    def hatch(v, poly, ang=45, step=2.0):
        g = Polygon([v.p(*q) for q in poly.exterior.coords], [[v.p(*q) for q in r.coords] for r in poly.interiors]) if poly.geom_type == "Polygon" else None
        if g is None:
            for q in getattr(poly, "geoms", []): v.hatch(q, ang, step)
            return
        if not g.is_valid: g = g.buffer(0)
        x0, y0, x1, y1 = g.bounds; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; R = math.hypot(x1 - x0, y1 - y0) / 2 + 1
        a = math.radians(ang); d = (math.cos(a), math.sin(a)); n = (-d[1], d[0])
        base = cx * n[0] + cy * n[1]
        k = math.ceil((base - R) / step)
        while k * step < base + R:
            t = k * step - base
            o = (cx + n[0] * t, cy + n[1] * t)
            r = LineString([(o[0] - d[0] * R, o[1] - d[1] * R), (o[0] + d[0] * R, o[1] + d[1] * R)]).intersection(g)
            for q in (r.geoms if hasattr(r, "geoms") else [r]):
                if q.geom_type == "LineString" and q.length > 0.2: v.s.line(q.coords[0], q.coords[-1], "HATCH")
            k += 1

    def cl(v, a, b, r=None, rx=None, ry=None):
        """Осевые линии отверстия или оси симметрии с центром (a, b)."""
        rx, ry = rx or r, ry or r
        if rx: v.s.line(v.p(a - rx, b), v.p(a + rx, b), "CENTER")
        if ry: v.s.line(v.p(a, b - ry), v.p(a, b + ry), "CENTER")

    def dimh(v, a, b, ya, off, yb=None, **k): v.s.dim(v.p(a, ya), v.p(b, ya if yb is None else yb), v.at[1] + off, v.k, "h", **k)
    def dimv(v, a, b, xa, off, xb=None, **k): v.s.dim(v.p(xa, a), v.p(xa if xb is None else xb, b), v.at[0] + off, v.k, "v", **k)
    def title(v, t, dy, sub=""):
        v.s.text((v.at[0], v.at[1] + dy), t, 3.8, "c", bold=True)
        if sub: v.s.text((v.at[0], v.at[1] + dy - 4.6), sub, 2.5, "c")
