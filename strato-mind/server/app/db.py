"""SQLite-хранилище реальных измерений (LIVE LAB и импорт MicroSD).

Симуляции сюда не пишутся никогда: они хранятся только в приложении.
Если база недоступна, измерения не теряются сразу: держим до 5000 штук в памяти и
дописываем, когда база снова доступна.
"""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS experiments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('live','microsd')),
  started_at REAL NOT NULL,
  ended_at REAL,
  notes TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  experiment_id INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  dev TEXT NOT NULL,
  boot INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  received_at REAL NOT NULL,
  data TEXT NOT NULL,
  flags TEXT NOT NULL,
  UNIQUE (experiment_id, dev, boot, seq)
);
CREATE INDEX IF NOT EXISTS idx_meas_exp ON measurements(experiment_id, received_at);
CREATE TABLE IF NOT EXISTS errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at REAL NOT NULL,
  level TEXT NOT NULL,
  source TEXT NOT NULL,
  message TEXT NOT NULL
);
"""


class DatabaseUnavailable(Exception):
    pass


class Database:
    def __init__(self, path: str | Path):
        self.path = str(path)
        self._lock = threading.RLock()
        self._conn: sqlite3.Connection | None = None
        self.last_error: str | None = None
        self.pending: deque[tuple[int, dict, dict, float]] = deque(maxlen=5000)
        self._connect()

    # --- соединение -------------------------------------------------------
    def _connect(self) -> bool:
        with self._lock:
            try:
                if self.path != ":memory:":
                    Path(self.path).parent.mkdir(parents=True, exist_ok=True)
                conn = sqlite3.connect(self.path, check_same_thread=False, timeout=5)
                conn.row_factory = sqlite3.Row
                conn.execute("PRAGMA foreign_keys = ON")
                if self.path != ":memory:":
                    conn.execute("PRAGMA journal_mode = WAL")
                conn.executescript(SCHEMA)
                self._conn = conn
                self.last_error = None
                return True
            except (sqlite3.Error, OSError) as e:
                self._conn = None
                self.last_error = str(e)
                return False

    @property
    def ok(self) -> bool:
        return self._conn is not None and self.last_error is None

    def _run(self, fn):
        with self._lock:
            if self._conn is None and not self._connect():
                raise DatabaseUnavailable(self.last_error)
            try:
                return fn(self._conn)
            except sqlite3.IntegrityError:
                raise
            except sqlite3.Error as e:
                self.last_error = str(e)
                try:
                    self._conn.close()
                except sqlite3.Error:
                    pass
                self._conn = None
                raise DatabaseUnavailable(str(e)) from e

    def status(self) -> dict[str, Any]:
        info: dict[str, Any] = {"path": self.path, "ok": False, "error": self.last_error,
                                "pending": len(self.pending)}
        try:
            def q(c):
                return (c.execute("SELECT COUNT(*) FROM experiments").fetchone()[0],
                        c.execute("SELECT COUNT(*) FROM measurements").fetchone()[0])
            info["experiments"], info["measurements"] = self._run(q)
            info["ok"], info["error"] = True, None
            if self.path != ":memory:" and Path(self.path).exists():
                info["size_bytes"] = Path(self.path).stat().st_size
        except DatabaseUnavailable as e:
            info["error"] = str(e)
        return info

    # --- эксперименты -----------------------------------------------------
    def create_experiment(self, name: str, origin: str = "live", started_at: float | None = None) -> int:
        def q(c):
            cur = c.execute("INSERT INTO experiments(name, origin, started_at) VALUES (?,?,?)",
                            (name, origin, started_at or time.time()))
            c.commit()
            return cur.lastrowid
        return self._run(q)

    def close_unfinished(self) -> int:
        """После перезапуска сервера: незавершённые эксперименты закрываются временем последнего измерения."""
        def q(c):
            cur = c.execute("""UPDATE experiments SET ended_at = COALESCE(
                (SELECT MAX(received_at) FROM measurements WHERE experiment_id = experiments.id), started_at)
                WHERE ended_at IS NULL""")
            c.commit()
            return cur.rowcount
        return self._run(q)

    def end_experiment(self, exp_id: int, ended_at: float | None = None) -> None:
        def q(c):
            c.execute("UPDATE experiments SET ended_at=? WHERE id=? AND ended_at IS NULL",
                      (ended_at or time.time(), exp_id))
            c.commit()
        self._run(q)

    def update_experiment(self, exp_id: int, name: str | None = None, notes: str | None = None) -> None:
        def q(c):
            if name is not None:
                c.execute("UPDATE experiments SET name=? WHERE id=?", (name, exp_id))
            if notes is not None:
                c.execute("UPDATE experiments SET notes=? WHERE id=?", (notes, exp_id))
            c.commit()
        self._run(q)

    def delete_experiment(self, exp_id: int) -> bool:
        def q(c):
            cur = c.execute("DELETE FROM experiments WHERE id=?", (exp_id,))
            c.commit()
            return cur.rowcount > 0
        return self._run(q)

    def list_experiments(self) -> list[dict]:
        def q(c):
            rows = c.execute("""
              SELECT e.*, COUNT(m.id) AS count, MIN(m.received_at) AS first_at, MAX(m.received_at) AS last_at
              FROM experiments e LEFT JOIN measurements m ON m.experiment_id = e.id
              GROUP BY e.id ORDER BY e.started_at DESC""").fetchall()
            return [dict(r) for r in rows]
        return self._run(q)

    def get_experiment(self, exp_id: int) -> dict | None:
        return next((e for e in self.list_experiments() if e["id"] == exp_id), None)

    # --- измерения --------------------------------------------------------
    def insert_measurement(self, exp_id: int, data: dict, flags: dict, received_at: float) -> bool:
        """True — записано, False — дубликат. DatabaseUnavailable — база недоступна (пакет в очереди)."""
        def q(c):
            try:
                c.execute("INSERT INTO measurements(experiment_id, dev, boot, seq, received_at, data, flags)"
                          " VALUES (?,?,?,?,?,?,?)",
                          (exp_id, data["dev"], data["boot"], data["seq"], received_at,
                           json.dumps(data, ensure_ascii=False), json.dumps(flags)))
                c.commit()
                return True
            except sqlite3.IntegrityError:
                c.rollback()
                return False
        try:
            self.flush_pending()
            return self._run(q)
        except DatabaseUnavailable:
            self.pending.append((exp_id, data, flags, received_at))
            raise

    def flush_pending(self) -> int:
        n = 0
        while self.pending:
            exp_id, data, flags, at = self.pending[0]
            def q(c):
                c.execute("INSERT OR IGNORE INTO measurements(experiment_id, dev, boot, seq, received_at, data, flags)"
                          " VALUES (?,?,?,?,?,?,?)",
                          (exp_id, data["dev"], data["boot"], data["seq"], at,
                           json.dumps(data, ensure_ascii=False), json.dumps(flags)))
                c.commit()
            self._run(q)
            self.pending.popleft()
            n += 1
        return n

    def measurements(self, exp_id: int, limit: int = 100000, offset: int = 0, tail: int | None = None) -> list[dict]:
        """tail=N — последние N измерений (для восстановления экрана после переподключения)."""
        def q(c):
            if tail:
                rows = c.execute("SELECT * FROM (SELECT id, received_at, data, flags FROM measurements"
                                 " WHERE experiment_id=? ORDER BY received_at DESC, id DESC LIMIT ?)"
                                 " ORDER BY received_at, id", (exp_id, tail)).fetchall()
            else:
                rows = c.execute("SELECT received_at, data, flags FROM measurements WHERE experiment_id=?"
                                 " ORDER BY received_at, id LIMIT ? OFFSET ?", (exp_id, limit, offset)).fetchall()
            return [{**json.loads(r["data"]), "received_at": r["received_at"], "flags": json.loads(r["flags"])}
                    for r in rows]
        return self._run(q)

    # --- журнал ошибок ----------------------------------------------------
    def log(self, level: str, source: str, message: str) -> dict:
        entry = {"at": time.time(), "level": level, "source": source, "message": message[:1000]}
        def q(c):
            c.execute("INSERT INTO errors(at, level, source, message) VALUES (?,?,?,?)",
                      (entry["at"], level, source, entry["message"]))
            c.execute("DELETE FROM errors WHERE id <= (SELECT MAX(id) - 2000 FROM errors)")
            c.commit()
        try:
            self._run(q)
        except DatabaseUnavailable:
            pass
        return entry

    def errors(self, limit: int = 200) -> list[dict]:
        def q(c):
            return [dict(r) for r in c.execute(
                "SELECT at, level, source, message FROM errors ORDER BY id DESC LIMIT ?", (limit,)).fetchall()]
        return self._run(q)
