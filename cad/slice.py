"""
Масса печатных деталей по слайсеру: PrusaSlicer нарезает каждый STL и считает расход пластика.
Запуск: python slice.py   (после python export.py stl). Результат — print_mass.json, его читает bom.py.
Настройки печати — в params.py. Это расчёт слайсера, а не взвешивание: после печати детали надо взвесить.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import trimesh
from params import *

HERE = Path(__file__).parent

def cut(f):
    key = f.stem.split("_", 1)[1].rsplit("_x", 1)[0]
    p = PRINT_STRONG if key in STRONG else PRINT_LIGHT
    with tempfile.TemporaryDirectory() as d:
        g = Path(d) / "a.gcode"
        subprocess.run(["prusa-slicer", "-g", "--nozzle-diameter", "0.4", "--filament-diameter", "1.75", "--filament-density", str(RHO["PETG"]),
                        "--layer-height", str(LAYER), "--first-layer-height", str(LAYER), "--perimeters", str(p[0]), "--fill-density", f"{p[1]}%",
                        "--top-solid-layers", str(p[2]), "--bottom-solid-layers", str(p[2]), "--fill-pattern", "gyroid" if p[1] < 100 else "rectilinear",
                        "--skirts", "0", "--bed-shape", "0x0,250x0,250x250,0x250", "--center", "125,125", "-o", str(g), str(f)], check=True, capture_output=True)
        t = g.read_text(errors="replace")
    return key, {"g": float(re.search(r"filament used \[g\] = ([\d.]+)", t)[1]), "cm3": round(trimesh.load(str(f)).volume / 1000, 3), "print": list(p)}

if __name__ == "__main__":
    if not shutil.which("prusa-slicer"):
        sys.exit("Нет prusa-slicer (Ubuntu: apt install prusa-slicer). Масса останется по прошлой нарезке.")
    with ThreadPoolExecutor(4) as ex:
        r = dict(ex.map(cut, sorted((HERE / "out" / "stl").glob("*.stl"))))
    (HERE / "print_mass.json").write_text(json.dumps(r, indent=1, ensure_ascii=False) + "\n")
    for k, v in r.items():
        print(f"  {k:14s} {v['g']:7.1f} г   сплошная была бы {v['cm3'] * RHO['PETG']:6.1f} г")
