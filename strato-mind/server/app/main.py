"""STRATO-MIND ground server: FastAPI + WebSocket + SQLite + PySerial.

Запуск:  python -m app            (по умолчанию http://0.0.0.0:8000)
"""
from __future__ import annotations

import asyncio
import json
import os
import socket
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, Response
from pydantic import BaseModel, Field

from .db import Database, DatabaseUnavailable
from .protocol import FIELDS, PROTOCOL_VERSION
from .serial_link import SerialLink, list_serial_ports, port_hint
from .service import Ingest, parse_import, rtc_to_ts, to_csv

ROOT = Path(__file__).resolve().parent.parent
APP_DIST = ROOT.parent / "app" / "dist"
VERSION = "1.0.0"


class Hub:
    """Рассылка событий всем WebSocket-клиентам; безопасна для вызова из потока PySerial."""

    def __init__(self):
        self.clients: set[WebSocket] = set()
        self.loop: asyncio.AbstractEventLoop | None = None

    def publish(self, msg: dict):
        if self.loop is None or not self.clients:
            return
        text = json.dumps(msg, ensure_ascii=False, default=str)
        try:
            self.loop.call_soon_threadsafe(lambda: asyncio.ensure_future(self._send(text)))
        except RuntimeError:
            pass

    async def _send(self, text: str):
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)


def lan_addresses() -> list[str]:
    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # пакет не отправляется: так узнаём адрес сетевой карты
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


class ConnectBody(BaseModel):
    port: str
    baud: int = Field(115200, ge=1200, le=2_000_000)


class ExperimentBody(BaseModel):
    name: str | None = Field(None, max_length=120)
    notes: str | None = Field(None, max_length=5000)


class ImportBody(BaseModel):
    name: str = Field(..., max_length=120)
    text: str = Field(..., max_length=50_000_000)


def create_app(db_path: str | None = None, opener=None, serve_app: bool = True) -> FastAPI:
    db = Database(db_path or os.environ.get("STRATO_DB", ROOT / "data" / "strato.db"))
    hub = Hub()
    ingest = Ingest(db, hub.publish)

    def on_state(info: dict):
        hub.publish({"type": "serial", **info})
        if info["state"] == "error" and info.get("detail"):
            hub.publish({"type": "log", **db.log("error", "serial", info["detail"])})

    link = SerialLink(ingest.handle_line, on_state, opener=opener)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        hub.loop = asyncio.get_running_loop()
        try:
            closed = db.close_unfinished()
        except DatabaseUnavailable:
            closed = 0
        db.log("info", "server", f"server started v{VERSION}" + (f", closed {closed} unfinished experiment(s)" if closed else ""))
        port = os.environ.get("STRATO_PORT")
        if port:
            link.start(port, int(os.environ.get("STRATO_BAUD", "115200")))
        yield
        link.stop()
        ingest.stop_experiment()

    app = FastAPI(title="STRATO-MIND ground server", version=VERSION, lifespan=lifespan)
    # Сервер работает в локальной сети школы, без авторизации: приложение открывается из
    # Capacitor (capacitor://localhost, https://localhost), браузера и GitHub Pages.
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    app.state.db, app.state.ingest, app.state.link, app.state.hub = db, ingest, link, hub

    def status() -> dict[str, Any]:
        return {
            "server": {"version": VERSION, "protocol": PROTOCOL_VERSION, "time": time.time(),
                       "lan": lan_addresses()},
            "serial": link.info(),
            "database": db.status(),
            "stats": ingest.stats,
            "experiment_id": ingest.experiment_id,
            "last_packet": ingest.last_packet,
        }

    @app.get("/api/health")
    def health():
        return status()

    @app.get("/api/protocol")
    def protocol():
        return {"version": PROTOCOL_VERSION,
                "fields": {k: {"sensor": f.sensor, "unit": f.unit, "spec": f.spec, "plausible": f.plausible}
                           for k, f in FIELDS.items()}}

    @app.get("/api/ports")
    def ports():
        p = list_serial_ports()
        return {"ports": p, "hint": port_hint(p)}

    @app.post("/api/serial/connect")
    def connect(body: ConnectBody):
        link.start(body.port, body.baud)
        db.log("info", "serial", f"connect requested: {body.port} @ {body.baud}")
        return link.info()

    @app.post("/api/serial/disconnect")
    def disconnect():
        link.stop()
        return link.info()

    def guard(fn, *a):
        try:
            return fn(*a)
        except DatabaseUnavailable as e:
            raise HTTPException(503, f"database unavailable: {e}")

    @app.get("/api/experiments")
    def experiments():
        return guard(db.list_experiments)

    @app.post("/api/experiments/start")
    def start(body: ExperimentBody):
        return {"id": guard(ingest.start_experiment, body.name)}

    @app.post("/api/experiments/stop")
    def stop():
        ingest.stop_experiment()
        return {"ok": True}

    @app.patch("/api/experiments/{exp_id}")
    def patch(exp_id: int, body: ExperimentBody):
        guard(db.update_experiment, exp_id, body.name, body.notes)
        return guard(db.get_experiment, exp_id)

    @app.delete("/api/experiments/{exp_id}")
    def delete(exp_id: int):
        if exp_id == ingest.experiment_id:
            raise HTTPException(409, "experiment is being recorded; stop it first")
        if not guard(db.delete_experiment, exp_id):
            raise HTTPException(404, "not found")
        return {"ok": True}

    @app.get("/api/experiments/{exp_id}/measurements")
    def measurements(exp_id: int, limit: int = 100000, offset: int = 0, tail: int | None = None):
        if not guard(db.get_experiment, exp_id):
            raise HTTPException(404, "not found")
        return guard(db.measurements, exp_id, min(limit, 200000), offset, min(tail, 200000) if tail else None)

    @app.get("/api/experiments/{exp_id}/export")
    def export(exp_id: int, format: str = "csv"):
        exp = guard(db.get_experiment, exp_id)
        if not exp:
            raise HTTPException(404, "not found")
        rows = guard(db.measurements, exp_id, 1_000_000, 0)
        name = f"strato-mind-exp{exp_id}"
        if format == "json":
            body = json.dumps({"experiment": exp, "measurements": rows}, ensure_ascii=False, indent=1)
            return Response(body, media_type="application/json",
                            headers={"Content-Disposition": f'attachment; filename="{name}.json"'})
        return PlainTextResponse(to_csv(rows), media_type="text/csv",
                                 headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})

    @app.post("/api/import")
    def import_file(body: ImportBody):
        rows, errors = parse_import(body.text)
        if not rows:
            raise HTTPException(422, {"message": "no valid measurements in file", "errors": errors[:50]})
        exp_id = guard(db.create_experiment, body.name, "microsd")
        stored = dup = 0
        base = time.time()
        for i, r in enumerate(rows):
            flags = r.pop("flags")
            # время измерения: часы DS3231, иначе время работы платы, иначе порядковый номер
            at = rtc_to_ts(r.get("rtc")) or (base + (r["up"] / 1000 if r.get("up") is not None else i))
            if guard(db.insert_measurement, exp_id, r, flags, at):
                stored += 1
            else:
                dup += 1
        guard(db.end_experiment, exp_id, time.time())
        db.log("info", "import", f"MicroSD import '{body.name}': {stored} stored, {dup} duplicates, {len(errors)} bad lines")
        return {"id": exp_id, "stored": stored, "duplicates": dup, "errors": errors[:50], "error_count": len(errors)}

    @app.get("/api/errors")
    def errors(limit: int = 200):
        return guard(db.errors, min(limit, 2000))

    @app.websocket("/ws")
    async def ws(websocket: WebSocket):
        await websocket.accept()
        hub.clients.add(websocket)
        try:
            await websocket.send_text(json.dumps({"type": "hello", **status()}, default=str))
            while True:
                msg = await websocket.receive_text()
                if msg == "ping":
                    await websocket.send_text(json.dumps({"type": "pong", "time": time.time()}))
        except WebSocketDisconnect:
            pass
        finally:
            hub.clients.discard(websocket)

    if serve_app and APP_DIST.is_dir():
        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            f = (APP_DIST / path).resolve()
            if path and f.is_file() and APP_DIST.resolve() in f.parents:
                return FileResponse(f)
            return FileResponse(APP_DIST / "index.html")

    return app
