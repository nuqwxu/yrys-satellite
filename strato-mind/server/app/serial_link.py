"""Чтение наземной станции через USB (PySerial) с автоматическим переподключением."""
from __future__ import annotations

import threading
import time
from typing import Callable

import serial
from serial.tools import list_ports

# USB-UART мосты, которые стоят на ESP32 DevKit V1 и клонах
KNOWN_BRIDGES = {
    (0x10C4, 0xEA60): "CP2102 (Silicon Labs)",
    (0x1A86, 0x7523): "CH340",
    (0x1A86, 0x55D4): "CH9102",
    (0x0403, 0x6001): "FTDI FT232",
    (0x303A, 0x1001): "ESP32 native USB",
}

DRIVER_HINT = {
    "CP2102 (Silicon Labs)": "https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers",
    "CH340": "https://www.wch-ic.com/downloads/CH341SER_EXE.html",
}


def list_serial_ports() -> list[dict]:
    out = []
    for p in list_ports.comports():
        chip = KNOWN_BRIDGES.get((p.vid, p.pid)) if p.vid is not None else None
        out.append({
            "device": p.device,
            "description": p.description,
            "chip": chip,
            "likely_esp32": chip is not None,
            "vid": p.vid, "pid": p.pid,
        })
    # macOS показывает каждый порт дважды (cu.* и tty.*); для чтения нужен cu.*
    out = [p for p in out if not p["device"].startswith("/dev/tty.")] or out
    out.sort(key=lambda p: (not p["likely_esp32"], p["device"]))
    return out


def port_hint(ports: list[dict]) -> str | None:
    if not ports:
        return ("Последовательные порты не найдены. Проверьте: плата подключена; кабель передаёт данные "
                "(многие кабели только для зарядки); установлен драйвер CP210x или CH340.")
    if not any(p["likely_esp32"] for p in ports):
        return ("Нет порта, похожего на ESP32 (CP2102/CH340). Если плата светится, но порт не появляется — "
                "замените кабель на кабель с передачей данных или установите драйвер.")
    return None


class SerialLink:
    """Поток чтения строк. Состояния: disconnected → connecting → connected (→ waiting) → error."""

    def __init__(self, on_line: Callable[[str], None], on_state: Callable[[dict], None],
                 opener: Callable[[str, int], object] | None = None):
        self.on_line, self.on_state = on_line, on_state
        self.opener = opener or (lambda port, baud: serial.Serial(port, baud, timeout=1))
        self.port: str | None = None
        self.baud = 115200
        self.state = "disconnected"
        self.detail: str | None = None
        self.last_line_at: float | None = None
        self.connected_at: float | None = None
        self.bytes_in = 0
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def info(self) -> dict:
        return {"state": self.state, "port": self.port, "baud": self.baud, "detail": self.detail,
                "last_line_at": self.last_line_at, "connected_at": self.connected_at, "bytes_in": self.bytes_in}

    def _set(self, state: str, detail: str | None = None):
        changed = (state, detail) != (self.state, self.detail)
        self.state, self.detail = state, detail
        if changed:
            self.on_state(self.info())

    def start(self, port: str, baud: int = 115200):
        self.stop()
        self.port, self.baud = port, baud
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="serial-reader", daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3)
        self._thread = None
        self._set("disconnected")

    def _run(self):
        backoff = 1.0
        while not self._stop.is_set():
            self._set("connecting", f"opening {self.port} @ {self.baud}")
            try:
                ser = self.opener(self.port, self.baud)
            except (serial.SerialException, OSError, ValueError) as e:
                msg = str(e)
                if "No such file" in msg or "could not open" in msg.lower() or "FileNotFound" in msg:
                    msg = f"Порт {self.port} не найден: плата отключена или выбран не тот порт. ({e})"
                elif "busy" in msg.lower() or "access is denied" in msg.lower() or "PermissionError" in msg:
                    msg = f"Порт {self.port} занят другой программой (Arduino IDE / монитор порта?). ({e})"
                self._set("error", msg)
                self._stop.wait(backoff)
                backoff = min(backoff * 2, 10)
                continue
            backoff = 1.0
            self.connected_at = time.time()
            self._set("connected", None)
            buf = b""
            try:
                while not self._stop.is_set():
                    chunk = ser.readline()
                    now = time.time()
                    if not chunk:
                        # Таймаут чтения: порт открыт, но данных нет
                        silent = now - (self.last_line_at or self.connected_at)
                        if silent > 5:
                            self._set("waiting", f"нет данных {int(silent)} с: спутник выключен или нет связи Wi-Fi")
                        continue
                    self.bytes_in += len(chunk)
                    buf += chunk
                    if not buf.endswith(b"\n") and len(buf) < 4096:
                        continue
                    line, buf = buf.decode("utf-8", errors="replace"), b""
                    self.last_line_at = now
                    if self.state != "connected":
                        self._set("connected", None)
                    self.on_line(line)
            except (serial.SerialException, OSError) as e:
                self._set("error", f"Соединение потеряно: {e}. Переподключение…")
            finally:
                try:
                    ser.close()
                except Exception:
                    pass
            self._stop.wait(1)
