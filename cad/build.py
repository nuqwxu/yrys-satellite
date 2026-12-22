"""
Собрать весь комплект одной командой: python build.py
Порядок: модель → проверка → STEP, STL, спецификация, картинки и чертежи (одновременно).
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
    jobs = {"экспорт": run("export.py"), "картинки": run("render.py")}
    bad = [n for n, p in jobs.items() if p.wait()]
    if run("drawings.py").wait(): bad.append("чертежи")
    print("Готово" if not bad else "Ошибки: " + ", ".join(bad))
    sys.exit(1 if bad else 0)
