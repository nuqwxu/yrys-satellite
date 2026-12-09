"""Проверка прошивки без приложения: читает порт и печатает разбор каждой строки.

python -m app.check                 — список портов
python -m app.check COM3            — Windows
python -m app.check /dev/cu.usbserial-0001   — macOS
"""
import sys

import serial

from .protocol import parse_line
from .serial_link import list_serial_ports, port_hint

if len(sys.argv) < 2:
    ports = list_serial_ports()
    for p in ports:
        print(f"{p['device']:32} {p['chip'] or '-':24} {p['description']}")
    print(port_hint(ports) or "\nУкажите порт: python -m app.check <порт>")
    sys.exit(0)

with serial.Serial(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 115200, timeout=2) as s:
    print(f"Чтение {s.port}… Ctrl+C — выход")
    while True:
        raw = s.readline()
        if not raw:
            print("… нет данных 2 с")
            continue
        r = parse_line(raw.decode("utf-8", errors="replace"))
        if r.kind == "measurement":
            bad = {k: v for k, v in r.flags.items()}
            print(f"OK  seq={r.data['seq']:<6} T={r.data['t_bme']} p={r.data['p']} lux={r.data['lux']} flags={bad} err={r.data['err']}")
        elif r.kind == "station":
            print(f"GS  {r.data['text']}")
        else:
            print(f"BAD {r.error}: {r.raw[:100]}")
