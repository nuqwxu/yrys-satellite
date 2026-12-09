import json
import threading
import time

import pytest
import serial
from fastapi.testclient import TestClient

from app.db import Database, DatabaseUnavailable
from app.main import create_app
from app.protocol import checksum, frame, parse_line
from app.service import Ingest, parse_import


def pkt(seq=1, boot=7, **kw):
    base = {"v": 1, "dev": "SAT1", "boot": boot, "seq": seq, "rtc": "2027-05-14T10:00:00Z", "up": seq * 1000,
            "t_bme": 21.5, "rh": 40.0, "p": 1013.2, "t_ds": 21.2, "lux": 350.0,
            "ax": 0.1, "ay": 0.0, "az": 9.8, "gx": 0.0, "gy": 0.0, "gz": 0.0, "err": []}
    base.update(kw)
    return base


# --- протокол -----------------------------------------------------------
def test_valid_packet():
    r = parse_line(frame(pkt()))
    assert r.kind == "measurement" and r.flags == {} and r.data["p"] == 1013.2


def test_checksum_mismatch_is_rejected():
    line = frame(pkt())
    broken = line.replace("21.5", "29.5")
    r = parse_line(broken)
    assert r.kind == "error" and "checksum" in r.error


def test_truncated_and_garbage():
    line = frame(pkt())
    assert parse_line(line[:30]).kind == "error"
    assert parse_line("\x00\xff garbage").kind == "error"
    assert parse_line("").kind == "error"


def test_broken_json_with_valid_checksum():
    payload = '{"v":1,"seq":'
    assert "JSON" in parse_line(f"${payload}*{checksum(payload)}").error


def test_missing_sensor_is_null_not_number():
    r = parse_line(frame(pkt(lux=None, err=["bh1750"])))
    assert r.data["lux"] is None and r.flags["lux"] == "missing" and r.data["err"] == ["bh1750"]


def test_out_of_spec_vs_invalid():
    r = parse_line(frame(pkt(p=120.0, rh=140.0, t_bme="hot")))
    assert r.flags["p"] == "out_of_spec"     # BME280 паспортно 300..1100 гПа
    assert r.flags["rh"] == "invalid"
    assert r.flags["t_bme"] == "invalid" and r.data["t_bme"] is None


def test_station_line_and_version():
    assert parse_line("#GS rssi=-61 ok").kind == "station"
    assert "version" in parse_line(frame(pkt(v=2))).error


def test_unknown_fields_kept_for_new_sensors():
    r = parse_line(frame(pkt(co2=415)))
    assert r.data["extra"] == {"co2": 415}


# --- приём и база -------------------------------------------------------
def test_duplicates_and_gaps():
    events = []
    ing = Ingest(Database(":memory:"), events.append)
    for s in (1, 2, 2, 5):
        ing.handle_line(frame(pkt(seq=s)))
    assert ing.stats["ok"] == 3 and ing.stats["duplicates"] == 1
    assert ing.stats["gaps"] == 1 and ing.stats["lost"] == 2
    assert sum(e["type"] == "packet" for e in events) == 3


def test_board_reboot_is_not_duplicate():
    ing = Ingest(Database(":memory:"), lambda e: None)
    ing.handle_line(frame(pkt(seq=1, boot=1)))
    ing.handle_line(frame(pkt(seq=1, boot=2)))
    assert ing.stats["ok"] == 2 and ing.stats["duplicates"] == 0


def test_database_unavailable_keeps_packets(tmp_path):
    db = Database(tmp_path / "x.db")
    ing = Ingest(db, lambda e: None)
    ing.handle_line(frame(pkt(seq=1)))

    def boom(fn):
        raise DatabaseUnavailable("disk I/O error")
    real = db._run
    db._run = boom
    ing.handle_line(frame(pkt(seq=2)))
    assert ing.stats["not_stored"] == 1 and len(db.pending) == 1
    db._run = real
    ing.handle_line(frame(pkt(seq=3)))
    assert len(db.pending) == 0
    assert [m["seq"] for m in db.measurements(ing.experiment_id)] == [1, 2, 3]


def test_database_unwritable_path_reports_error(tmp_path):
    blocker = tmp_path / "file"
    blocker.write_text("x")
    db = Database(blocker / "sub" / "x.db")   # родитель — файл, базу создать нельзя
    assert db.status()["ok"] is False


def test_import_csv_and_lines():
    csv_text = "seq,boot,rtc,t_bme,rh,p,lux\n1,3,2027-05-14T10:00:00Z,20.1,41,1012,300\n2,3,,bad,40,1011,\n"
    rows, errs = parse_import(csv_text)
    assert len(rows) == 2 and rows[1]["t_bme"] is None and rows[1]["flags"]["t_bme"] == "invalid"
    lines = "\n".join([frame(pkt(seq=1)), "garbage", json.dumps(pkt(seq=2))])
    rows, errs = parse_import(lines)
    assert len(rows) == 2 and len(errs) == 1


# --- HTTP / WebSocket / Serial -----------------------------------------
class FakeSerial:
    def __init__(self, lines):
        self.lines = list(lines)

    def readline(self):
        if self.lines:
            return (self.lines.pop(0) + "\n").encode()
        time.sleep(0.05)
        return b""

    def close(self):
        pass


def test_api_end_to_end(tmp_path):
    lines = [frame(pkt(seq=i)) for i in range(1, 4)] + ["$broken*00", "#GS boot"]

    def opener(port, baud):
        if port == "missing":
            raise serial.SerialException("could not open port missing: FileNotFoundError")
        return FakeSerial(lines)

    app = create_app(str(tmp_path / "t.db"), opener=opener, serve_app=False)
    with TestClient(app) as c:
        assert c.get("/api/health").json()["database"]["ok"]
        assert "ports" in c.get("/api/ports").json()
        with c.websocket_connect("/ws") as ws:
            assert ws.receive_json()["type"] == "hello"
            c.post("/api/serial/connect", json={"port": "fake"})
            seen = []
            deadline = time.time() + 5
            while sum(m["type"] == "packet" for m in seen) < 3 and time.time() < deadline:
                seen.append(ws.receive_json())
        h = c.get("/api/health").json()
        assert h["stats"]["ok"] == 3 and h["stats"]["corrupt"] == 1
        exp_id = h["experiment_id"]
        assert len(c.get(f"/api/experiments/{exp_id}/measurements").json()) == 3
        assert [m["seq"] for m in c.get(f"/api/experiments/{exp_id}/measurements?tail=2").json()] == [2, 3]
        assert c.get(f"/api/experiments/{exp_id}/export?format=csv").text.count("\n") == 4
        assert c.delete(f"/api/experiments/{exp_id}").status_code == 409
        c.post("/api/experiments/stop")
        assert c.delete(f"/api/experiments/{exp_id}").status_code == 200

        c.post("/api/serial/connect", json={"port": "missing"})
        deadline = time.time() + 3
        while c.get("/api/health").json()["serial"]["state"] != "error" and time.time() < deadline:
            time.sleep(0.05)
        assert "не найден" in c.get("/api/health").json()["serial"]["detail"]
        c.post("/api/serial/disconnect")
        assert any(e["source"] == "packet" for e in c.get("/api/errors").json())

        r = c.post("/api/import", json={"name": "SD", "text": "\n".join(frame(pkt(seq=i)) for i in range(5))})
        assert r.json()["stored"] == 5
        exps = c.get("/api/experiments").json()
        assert exps[0]["origin"] == "microsd"
        assert c.post("/api/import", json={"name": "bad", "text": "nothing"}).status_code == 422


def test_restart_closes_unfinished_experiment(tmp_path):
    path = str(tmp_path / "r.db")
    app = create_app(path, serve_app=False)
    with TestClient(app):
        app.state.ingest.handle_line(frame(pkt(seq=1)))
    # имитируем аварийное завершение: эксперимент остался открытым
    app.state.db._run(lambda c: (c.execute("UPDATE experiments SET ended_at=NULL"), c.commit()))
    with TestClient(create_app(path, serve_app=False)) as c:
        assert all(e["ended_at"] for e in c.get("/api/experiments").json())


@pytest.mark.skipif(not hasattr(__import__("os"), "openpty"), reason="pty is POSIX-only")
def test_real_serial_port_via_pty(tmp_path):
    """Настоящий PySerial читает виртуальный порт: проверка всей цепочки без ESP32."""
    import os
    master, slave = os.openpty()
    app = create_app(str(tmp_path / "p.db"), serve_app=False)
    with TestClient(app) as c:
        c.post("/api/serial/connect", json={"port": os.ttyname(slave)})
        deadline = time.time() + 5
        while c.get("/api/health").json()["serial"]["state"] != "connected" and time.time() < deadline:
            time.sleep(0.05)
        time.sleep(0.2)
        os.write(master, b"ets Jun  8 2016 rst:0x1 (POWERON_RESET)\r\n")   # мусор загрузчика ESP32
        for i in range(1, 6):
            os.write(master, (frame(pkt(seq=i)) + "\r\n").encode())
        deadline = time.time() + 5
        while c.get("/api/health").json()["stats"]["ok"] < 5 and time.time() < deadline:
            time.sleep(0.1)
        h = c.get("/api/health").json()
        assert h["serial"]["state"] == "connected"
        assert h["stats"]["ok"] == 5 and h["stats"]["corrupt"] == 1
        c.post("/api/serial/disconnect")
    os.close(master)
    os.close(slave)
