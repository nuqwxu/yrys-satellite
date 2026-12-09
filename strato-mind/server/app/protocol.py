"""Формат научного пакета STRATO-MIND (версия 1) и его проверка.

Строка по USB:  $<JSON>*XX\n   где XX — XOR всех байт JSON в hex (как в NMEA).
Строки, начинающиеся с '#', — служебные сообщения наземной станции (не измерения).
Подробно: docs/PROTOCOL.md
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from typing import Any

PROTOCOL_VERSION = 1
MAX_LINE = 2048


@dataclass(frozen=True)
class FieldSpec:
    key: str
    sensor: str
    unit: str
    spec: tuple[float, float]       # паспортный диапазон датчика: вне него — предупреждение
    plausible: tuple[float, float]  # физически возможный диапазон: вне него — значение некорректно


# Каталог полей. Новый датчик = новая строка здесь и в app/src/core/sensors.ts.
FIELDS: dict[str, FieldSpec] = {f.key: f for f in [
    FieldSpec("t_bme", "bme280", "°C", (-40, 85), (-90, 100)),
    FieldSpec("rh", "bme280", "%", (0, 100), (0, 100)),
    FieldSpec("p", "bme280", "hPa", (300, 1100), (0.5, 1200)),
    FieldSpec("t_ds", "ds18b20", "°C", (-55, 125), (-90, 130)),
    FieldSpec("lux", "bh1750", "lx", (0, 65535), (0, 200000)),
    FieldSpec("ax", "mpu6050", "m/s²", (-19.62, 19.62), (-160, 160)),
    FieldSpec("ay", "mpu6050", "m/s²", (-19.62, 19.62), (-160, 160)),
    FieldSpec("az", "mpu6050", "m/s²", (-19.62, 19.62), (-160, 160)),
    FieldSpec("gx", "mpu6050", "°/s", (-250, 250), (-2000, 2000)),
    FieldSpec("gy", "mpu6050", "°/s", (-250, 250), (-2000, 2000)),
    FieldSpec("gz", "mpu6050", "°/s", (-250, 250), (-2000, 2000)),
    FieldSpec("t_mpu", "mpu6050", "°C", (-40, 85), (-90, 100)),
    FieldSpec("lat", "gps", "°", (-90, 90), (-90, 90)),
    FieldSpec("lon", "gps", "°", (-180, 180), (-180, 180)),
    FieldSpec("alt_gps", "gps", "m", (-500, 50000), (-1000, 60000)),
]}

SENSORS = ("bme280", "mpu6050", "bh1750", "ds18b20", "ds3231", "sd", "gps")


@dataclass
class ParseResult:
    kind: str                     # "measurement" | "station" | "error"
    data: dict[str, Any] = field(default_factory=dict)
    flags: dict[str, str] = field(default_factory=dict)   # поле -> "out_of_spec" | "invalid" | "missing"
    error: str | None = None
    raw: str = ""


def checksum(payload: str) -> str:
    c = 0
    for b in payload.encode("utf-8"):
        c ^= b
    return f"{c:02X}"


def frame(data: dict[str, Any]) -> str:
    """Собрать строку пакета (используется тестами и симулятором устройства)."""
    payload = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    return f"${payload}*{checksum(payload)}"


def _num(v: Any) -> float | None:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)) and math.isfinite(v):
        return float(v)
    return None


def validate(obj: Any) -> ParseResult:
    if not isinstance(obj, dict):
        return ParseResult("error", error="payload is not a JSON object")
    if obj.get("v") != PROTOCOL_VERSION:
        return ParseResult("error", error=f"unsupported protocol version: {obj.get('v')!r}")
    seq, boot = obj.get("seq"), obj.get("boot")
    if not isinstance(seq, int) or isinstance(seq, bool) or seq < 0:
        return ParseResult("error", error="field 'seq' must be a non-negative integer")
    if not isinstance(boot, int) or isinstance(boot, bool) or boot < 0:
        return ParseResult("error", error="field 'boot' must be a non-negative integer")

    data: dict[str, Any] = {
        "v": PROTOCOL_VERSION,
        "dev": str(obj.get("dev") or "SAT1")[:32],
        "boot": boot,
        "seq": seq,
        "rtc": obj.get("rtc") if isinstance(obj.get("rtc"), str) else None,
        "up": int(obj["up"]) if _num(obj.get("up")) is not None else None,
    }
    flags: dict[str, str] = {}
    for key, spec in FIELDS.items():
        raw = obj.get(key)
        v = _num(raw)
        if raw is not None and v is None:
            flags[key] = "invalid"           # пришла строка/NaN вместо числа
            data[key] = None
            continue
        data[key] = v
        if v is None:
            if key in obj:                   # явный null — датчик не ответил
                flags[key] = "missing"
            continue
        if not (spec.plausible[0] <= v <= spec.plausible[1]):
            flags[key] = "invalid"
        elif not (spec.spec[0] <= v <= spec.spec[1]):
            flags[key] = "out_of_spec"

    err = obj.get("err") or []
    data["err"] = [str(e)[:24] for e in err if isinstance(e, str)][:16] if isinstance(err, list) else []
    # Неизвестные поля сохраняем: так новые датчики не теряются до обновления каталога.
    extra = {k: v for k, v in obj.items() if k not in data and k not in FIELDS and k != "crc"}
    if extra:
        data["extra"] = extra
    return ParseResult("measurement", data=data, flags=flags)


def parse_line(line: str, require_checksum: bool = True) -> ParseResult:
    line = line.strip().lstrip("﻿")
    if not line:
        return ParseResult("error", error="empty line", raw=line)
    if len(line) > MAX_LINE:
        return ParseResult("error", error="line too long", raw=line[:200])
    if line.startswith("#"):
        return ParseResult("station", data={"text": line[1:].strip()[:500]}, raw=line)

    if line.startswith("$"):
        star = line.rfind("*")
        if star == -1:
            return ParseResult("error", error="missing checksum", raw=line)
        payload, got = line[1:star], line[star + 1:].upper()
        if checksum(payload) != got:
            return ParseResult("error", error=f"checksum mismatch (got {got}, expected {checksum(payload)})", raw=line)
    elif line.startswith("{") and not require_checksum:
        payload = line
    else:
        return ParseResult("error", error="not a STRATO-MIND packet", raw=line[:200])

    try:
        obj = json.loads(payload)
    except (json.JSONDecodeError, RecursionError) as e:
        return ParseResult("error", error=f"broken JSON: {e.msg if hasattr(e, 'msg') else e}", raw=line[:200])
    res = validate(obj)
    res.raw = line
    return res
