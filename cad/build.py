"""
Собрать весь комплект одной командой: python build.py
Порядок: модель → проверка → STL → масса по слайсеру → STEP, спецификация, картинки → чертежи.
Если проверка нашла пересечения деталей, файлы не создаются.
"""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
run = lambda *a: subprocess.Popen([sys.executable, *a], cwd=HERE)

if __name__ == "__main__":
    if run("-c", "import model; model.build()").wait() or run("check.py").wait():
        sys.exit("Модель не прошла проверку — файлы не обновлены")
    if run("export.py", "stl").wait(): sys.exit("STL не сошлись с моделью")
    run("slice.py").wait()      # без слайсера остаётся прошлая масса, если деталь не менялась
    jobs = {"экспорт": run("export.py", "step", "bom"), "картинки": run("render.py")}
    bad = [n for n, p in jobs.items() if p.wait()]
    if run("drawings.py").wait(): bad.append("чертежи")
    print("Готово" if not bad else "Ошибки: " + ", ".join(bad))
    sys.exit(1 if bad else 0)
