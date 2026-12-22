"""
Проверка модели: пересечения деталей, корректность тел, габариты, масса и центр тяжести.
Запуск: python check.py   (код выхода 1, если жёсткие детали пересекаются)
"""
import multiprocessing as mp
import sys
from concurrent.futures import ProcessPoolExecutor
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_IN
import model
from bom import mass_table

P = None      # список: (номер детали, тело, габарит)

def _box(s):
    b = Bnd_Box()
    BRepBndLib.Add_s(s.wrapped, b, True)
    return b.Get()

def _touch(p, q, e=0.01):
    return all(p[k] < q[k + 3] - e and q[k] < p[k + 3] - e for k in range(3))

def _solids(parts):
    return [(i, s, _box(s)) for i, p in enumerate(parts) for _, b, _ in p.bodies for s in b.Solids()]

def _init():
    global P, HARD
    parts = model.build()
    P = _solids(parts)
    HARD = {k for k, (i, _, _) in enumerate(P) if parts[i].group != "wiring"}

def _pair(ij):
    i, j = ij
    try:
        return i, j, sum(s.Volume() for s in P[i][1].intersect(P[j][1]).Solids())
    except Exception:
        return i, j, -1.0

def rigid(parts, sol):
    """Жёсткие детали: точный объём пересечения каждой пары тел."""
    hard = [k for k, (i, _, _) in enumerate(sol) if parts[i].group != "wiring"]
    pairs = [(a, b) for n, a in enumerate(hard) for b in hard[n + 1:] if sol[a][0] != sol[b][0] and _touch(sol[a][2], sol[b][2])]
    acc = {}
    with ProcessPoolExecutor(4, mp_context=mp.get_context("spawn"), initializer=_init) as ex:
        for a, b, v in ex.map(_pair, pairs, chunksize=20):
            if v > 0.02 or v < 0:
                k = (sol[a][0], sol[b][0])
                acc[k] = acc.get(k, 0) + v
    return len(pairs), sorted([(v, parts[i], parts[j]) for (i, j), v in acc.items()], key=lambda t: -t[0])

def _wire(i):
    """Точки поверхности провода, которые попали внутрь жёстких деталей: [(номер тела, сколько точек, пример точки)]."""
    w = P[i][1]
    ends = [f.Center() for f in w.Faces() if f.geomType() == "PLANE"]      # торцы: здесь провод законно касается клеммы
    pts = [p.toTuple() for p in w.tessellate(0.3, 0.8)[0] if all((p - e).Length > 2.2 for e in ends)]
    out = []
    for j, (_, t, b) in enumerate(P):
        if j not in HARD:
            continue
        near = [p for p in pts if all(b[k] + 0.05 < p[k] < b[k + 3] - 0.05 for k in range(3))]
        if not near:
            continue
        c = BRepClass3d_SolidClassifier(t.wrapped)
        hit = []
        for p in near:
            c.Perform(gp_Pnt(*p), 0.05)
            if c.State() == TopAbs_IN:
                hit.append(p)
        if hit:
            out.append((j, len(hit), hit[len(hit) // 2]))
    return i, out

def wires(parts, sol):
    ws = [k for k, (i, _, _) in enumerate(sol) if parts[i].group == "wiring"]
    acc = {}
    with ProcessPoolExecutor(4, mp_context=mp.get_context("spawn"), initializer=_init) as ex:
        for i, hits in ex.map(_wire, ws):
            for j, n, p in hits:
                k = (sol[i][0], sol[j][0])
                acc[k] = (acc.get(k, (0,))[0] + n, p)
    return [(n, parts[i], parts[j], p) for (i, j), (n, p) in acc.items()]

if __name__ == "__main__":
    parts = model.build()
    bad = [p.name for p in parts if not p.shape.isValid()]
    print("Тел с ошибкой геометрии:", bad or "нет")
    sol = _solids(parts)
    only = sys.argv[1] if len(sys.argv) > 1 else ""      # «rigid» или «wires» — только одна из двух проверок
    n, hard = rigid(parts, sol) if only != "wires" else (0, [])
    print(f"Проверено пар тел с пересекающимися габаритами: {n}")
    print(f"Пересечения жёстких деталей: {len(hard)}")
    for v, a, b in hard:
        print(f"   {v:9.2f} мм³  {a.name} × {b.name}")
    w = wires(parts, sol) if only != "rigid" else []
    print(f"Провода, задевающие детали: {len(w)}")
    for c, a, b, p in sorted(w, key=lambda t: -t[0]):
        print(f"   {c:5d} точек  {a.name} × {b.name}  около ({p[0]:.0f}; {p[1]:.0f}; {p[2]:.0f})")
    rows, total, cg = mass_table(parts)
    print(f"Масса (расчёт): {total:.0f} г;  центр тяжести X={cg[0]:.1f} Y={cg[1]:.1f} Z={cg[2]:.1f} (центр корпуса 0; 0; {model.H / 2:.0f})")
    sys.exit(1 if hard or bad or w else 0)
