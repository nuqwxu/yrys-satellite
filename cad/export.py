"""
Экспорт модели: STEP (сборка и отдельные детали), STL для печати, спецификация CSV.
Запуск: python export.py [step|stl|bom ...]   — без аргументов всё сразу.
После записи каждый файл читается обратно и сравнивается с моделью. Код выхода 1, если что-то не сошлось.
"""
import sys
from pathlib import Path
import cadquery as cq
import trimesh
import model
from bom import NO, PRINTED, key_of, mass_table, write_csv
from params import *

OUT = Path(__file__).parent / "out"
GROUPS = {"enclosure": "1_enclosure", "lower": "2_lower_level_power", "middle": "3_middle_level_control", "upper": "4_upper_level_sensors", "fasteners": "5_fasteners", "wiring": "6_wiring"}
# как повернуть деталь на стол принтера: ось, угол
PRINT_ROT = {"cover": ((1, 0, 0), 180), "service_panel": ((1, 0, 0), -90), "duct": ((1, 0, 0), -90), "badge": ((1, 0, 0), -90), "strap": ((0, 1, 0), 90)}
fails = []

def check(ok, text):
    print(("  ок    " if ok else "  ОШИБКА ") + text, flush=True)
    if not ok:
        fails.append(text)

def first(parts):
    """По одному экземпляру каждой печатаемой детали."""
    d = {}
    for p in parts:
        if p.key in PRINTED:
            d.setdefault(p.key, p)
    return d

def assembly(parts):
    """Сборка для STEP: спутник → уровни → детали → тела. У каждого тела своё имя и цвет."""
    root = cq.Assembly(name=f"YRYS_SATELLITE_rev{REV}")
    for g, gname in GROUPS.items():
        a = cq.Assembly(name=gname)
        for p in (q for q in parts if q.group == g):
            name = f"{NO[key_of(p)]:02d}_{p.name}"
            col = lambda c: cq.Color(*COLORS[c])
            if len(p.bodies) == 1:
                a.add(p.bodies[0][1], name=name, color=col(p.bodies[0][2]))
            else:
                b = cq.Assembly(name=name)
                for i, (n, s, c) in enumerate(p.bodies):
                    b.add(s, name=f"{name}_{i + 1}_{n}", color=col(c))
                a.add(b)
        root.add(a)
    return root

def step(parts):
    d = OUT / "step"; (d / "parts").mkdir(parents=True, exist_ok=True)
    f = d / f"yrys_satellite_rev{REV}.step"
    assembly(parts).export(str(f))
    r = cq.importers.importStep(str(f)).vals()
    a = sum(len(p.shape.Solids()) for p in parts); b = sum(len(s.Solids()) for s in r)
    va = sum(s.Volume() for p in parts for s in p.shape.Solids()); vb = sum(s.Volume() for q in r for s in q.Solids())
    check(a == b and abs(va - vb) < 1e-3 * va, f"{f.name}: тел {b} из {a}, объём {vb / 1000:.1f} из {va / 1000:.1f} см³, {f.stat().st_size / 1e6:.1f} МБ")
    for k, p in first(parts).items():
        f = d / "parts" / f"{NO[k]:02d}_{k}.step"
        cq.exporters.export(cq.Workplane(obj=p.shape), str(f))
        v = sum(s.Volume() for s in cq.importers.importStep(str(f)).solids().vals())
        check(abs(v - p.shape.Volume()) < 1e-3 * v, f"{f.name}: {v / 1000:.1f} см³")

def stl(parts):
    d = OUT / "stl"; d.mkdir(parents=True, exist_ok=True)
    qty = {k: sum(p.key == k for p in parts) for k in PRINTED}
    for k, p in first(parts).items():
        s = p.shape.Solids()
        s = s[0] if len(s) == 1 else s[0].fuse(*s[1:])
        if k in PRINT_ROT:
            ax, an = PRINT_ROT[k]; s = s.rotate(cq.Vector(0, 0, 0), cq.Vector(*ax), an)
        b = s.BoundingBox(); s = s.translate(cq.Vector(-b.center.x, -b.center.y, -b.zmin))
        f = d / f"{NO[k]:02d}_{k}_x{qty[k]}.stl"
        s.exportStl(str(f), 0.02, 0.2, ascii=False)
        m = trimesh.load(str(f)); e = m.extents
        check(m.is_watertight and abs(m.volume - s.Volume()) < 0.01 * s.Volume() and abs(m.bounds[0][2]) < 1e-3,
              f"{f.name}: {e[0]:.1f}×{e[1]:.1f}×{e[2]:.1f} мм, замкнута: {'да' if m.is_watertight else 'нет'}, частей: {m.body_count}")

def bom(parts):
    rows, total, _ = mass_table(parts)
    OUT.mkdir(exist_ok=True); write_csv(rows, OUT / "bom.csv")
    n = sum(r["qty"] for r in rows)
    check(n == len(parts), f"bom.csv: {len(rows)} позиций, {n} деталей из {len(parts)}, {total:.0f} г")

if __name__ == "__main__":
    P = model.build()
    for t in sys.argv[1:] or ["step", "stl", "bom"]:
        print(t.upper()); {"step": step, "stl": stl, "bom": bom}[t](P)
    print("Ошибок:", len(fails)); sys.exit(1 if fails else 0)
