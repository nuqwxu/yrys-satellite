"""python -m app [--host 0.0.0.0] [--port 8000] [--serial COM3|/dev/cu.usbserial-0001] [--db data/strato.db]"""
import argparse
import os

import uvicorn

from .main import create_app, lan_addresses

p = argparse.ArgumentParser(description="STRATO-MIND ground server")
p.add_argument("--host", default="0.0.0.0", help="0.0.0.0 — доступен телефонам в той же Wi-Fi сети")
p.add_argument("--port", type=int, default=8000)
p.add_argument("--serial", help="порт наземной ESP32; можно выбрать позже в приложении")
p.add_argument("--baud", type=int, default=115200)
p.add_argument("--db", help="путь к SQLite (по умолчанию server/data/strato.db)")
a = p.parse_args()
if a.serial:
    os.environ["STRATO_PORT"], os.environ["STRATO_BAUD"] = a.serial, str(a.baud)

print("\n  STRATO-MIND ground server")
print(f"  На этом компьютере:  http://localhost:{a.port}")
for ip in lan_addresses():
    print(f"  С телефона (Wi-Fi):  http://{ip}:{a.port}   — этот адрес введите в приложении")
print()
uvicorn.run(create_app(a.db), host=a.host, port=a.port, log_level="warning")
