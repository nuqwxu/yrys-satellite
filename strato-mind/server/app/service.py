"""Приём строк от наземной станции: проверка → SQLite → рассылка по WebSocket."""
from __future__ import annotations

import csv
import io
import json
import threading
import time
from datetime import datetime
from typing import Any, Callable

from .db import Database, DatabaseUnavailable
from .protocol import FIELDS, parse_line, validate


class Ingest:
    def __init__(self, db: Database, broadcast: Callable[[dict], None]):
        self.db = db
        self.broadcast = broadcast
        self.lock = threading.Lock()
        self.experiment_id: int | None = None
        self.stats = self._zero()
        self._last_seq: dict[tuple[str, int], int] = {}
        self.last_packet: dict | None = None

    @staticmethod
    def _zero() -> dict[str, Any]:
        return {"ok": 0, "corrupt": 0, "duplicates": 0, "gaps": 0, "lost": 0, "station": 0,
                "not_stored": 0, "last_packet_at": None}

    # --- эксперименты -----------------------------------------------------
    def start_experiment(self, name: str | None = None) -> int:
        with self.lock:
            if self.experiment_id is not None:
                try:
                    self.db.end_experiment(self.experiment_id)
                except DatabaseUnavailable:
                    pass
            name = name or f"LIVE {datetime.now():%Y-%m-%d %H:%M}"
            self.experiment_id = self.db.create_experiment(name, "live")
            # счётчики считаются с запуска сервера: не обнуляем, иначе потеряются ошибки до первого пакета
            self._last_seq.clear()
        self.broadcast({"type": "experiment", "id": self.experiment_id, "name": name, "active": True})
        return self.experiment_id

    def stop_experiment(self):
        with self.lock:
            exp, self.experiment_id = self.experiment_id, None
        if exp is not None:
            try:
                self.db.end_experiment(exp)
            except DatabaseUnavailable:
                pass
            self.broadcast({"type": "experiment", "id": exp, "active": False})

    # --- приём строки -----------------------------------------------------
    def handle_line(self, line: str):
        res = parse_line(line)
        now = time.time()
        if res.kind == "station":
            self.stats["station"] += 1
            self.broadcast({"type": "station", "at": now, "text": res.data["text"]})
            return
        if res.kind == "error":
            self.stats["corrupt"] += 1
            entry = self.db.log("warning", "packet", f"{res.error}: {res.raw[:120]}")
            self.broadcast({"type": "log", **entry})
            return

        d = res.data
        key = (d["dev"], d["boot"])
        prev = self._last_seq.get(key)
        if prev is not None and d["seq"] > prev + 1:
            self.stats["gaps"] += 1
            self.stats["lost"] += d["seq"] - prev - 1
        if prev is None or d["seq"] > prev:
            self._last_seq[key] = d["seq"]

        if self.experiment_id is None:
            self.start_experiment()
        stored = True
        try:
            if not self.db.insert_measurement(self.experiment_id, d, res.flags, now):
                self.stats["duplicates"] += 1
                return  # повтор пакета: не сохраняем и не показываем второй раз
        except DatabaseUnavailable as e:
            stored = False
            self.stats["not_stored"] += 1
            self.broadcast({"type": "log", "at": now, "level": "error", "source": "database",
                            "message": f"База недоступна, пакет в очереди памяти: {e}"})
        self.stats["ok"] += 1
        self.stats["last_packet_at"] = now
        packet = {**d, "flags": res.flags, "received_at": now, "stored": stored,
                  "experiment_id": self.experiment_id}
        self.last_packet = packet
        self.broadcast({"type": "packet", "data": packet})


def parse_import(text: str) -> tuple[list[dict], list[str]]:
    """Файл с MicroSD: строки пакетов ($..*XX или JSON) либо CSV с заголовком из имён полей."""
    rows: list[dict] = []
    errors: list[str] = []
    lines = [l for l in text.splitlines() if l.strip()]
    if not lines:
        return rows, ["file is empty"]
    first = lines[0].strip().lstrip("﻿")
    if first.startswith(("$", "{", "#")):
        for i, l in enumerate(lines, 1):
            r = parse_line(l, require_checksum=False)
            if r.kind == "measurement":
                rows.append({**r.data, "flags": r.flags})
            elif r.kind == "error":
                errors.append(f"line {i}: {r.error}")
        return rows, errors

    reader = csv.DictReader(io.StringIO("\n".join(lines)))
    numeric = set(FIELDS) | {"seq", "boot", "up", "v"}
    for i, rec in enumerate(reader, 2):
        obj: dict[str, Any] = {"v": 1}
        for k, v in rec.items():
            if k is None:
                continue
            k, v = k.strip(), (v or "").strip()
            if k in numeric:
                if v in ("", "null", "NaN", "nan"):
                    obj[k] = None
                else:
                    try:
                        obj[k] = int(v) if k in ("seq", "boot", "up", "v") else float(v)
                    except ValueError:
                        obj[k] = v
            elif k == "err":
                obj[k] = [e for e in v.replace(";", "|").split("|") if e]
            else:
                obj[k] = v or None
        obj.setdefault("boot", 0)
        r = validate(obj)
        if r.kind == "measurement":
            rows.append({**r.data, "flags": r.flags})
        else:
            errors.append(f"row {i}: {r.error}")
    return rows, errors


def rtc_to_ts(rtc: str | None) -> float | None:
    if not rtc:
        return None
    try:
        return datetime.fromisoformat(rtc.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def to_csv(rows: list[dict]) -> str:
    cols = ["received_at", "dev", "boot", "seq", "rtc", "up", *FIELDS.keys(), "err", "flags"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    for r in rows:
        w.writerow([
            "|".join(r.get("err") or []) if c == "err" else
            json.dumps(r.get("flags") or {}) if c == "flags" else
            ("" if r.get(c) is None else r.get(c)) for c in cols])
    return buf.getvalue()
