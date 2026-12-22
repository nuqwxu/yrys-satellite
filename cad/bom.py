"""Спецификация: названия, материалы, массы. Количество берётся из модели, масса печатных деталей — из объёма тел."""
import csv
import json
from pathlib import Path
from params import *

T = "TBD"
# ключ: (рус, англ, материал, способ изготовления, масса 1 шт. г | None = по объёму, габариты | None = по модели)
# Масса покупных модулей — ориентир по типовым изделиям, помечается «≈ … TBD» до взвешивания.
PET = "PETG"
FDM = "FDM-печать / 3D print"
BUY = "Покупное / purchased"
CUT = "Резка по чертежу / cut"
HAND = "Сборка вручную / hand-made"
B = {
 "base": ("Дно — платформа питания", "Base / power platform", PET, FDM, None),
 "shell": ("Корпус", "Body shell", PET, FDM, None),
 "cover": ("Крышка съёмная", "Removable top cover", PET, FDM, None),
 "deck2": ("Полка средняя", "Middle platform", PET, FDM, None),
 "deck3": ("Полка верхняя", "Upper platform", PET, FDM, None),
 "service_panel": ("Панель сервисная", "Service panel", PET, FDM, None),
 "strap": ("Скоба аккумулятора", "Battery bracket", PET, FDM, None),
 "duct": ("Короб кабельный", "Cable duct", PET, FDM, None),
 "gps_tray": ("Площадка антенны GPS", "GPS antenna tray", PET, FDM, None),
 "lug_pad": ("Подкладка подвеса", "Suspension load pad", PET, FDM, None),
 "badge": ("Шильдик YRYS SATELLITE", "Logo badge", PET, "FDM-печать, 2 цвета / 2-colour print", None),
 "foam_front": ("Теплоизоляция передняя", "Insulation, front", "XPS", CUT, None),
 "foam_rear": ("Теплоизоляция задняя", "Insulation, rear", "XPS", CUT, None),
 "foam_side": ("Теплоизоляция боковая", "Insulation, side", "XPS", CUT, None),
 "bank_pad": ("Прокладка аккумулятора", "Battery shock pad", "EPDM / EVA", CUT, 1),
 "esp32": ("Микроконтроллер ESP32 DevKit", "ESP32 DevKit board", "FR-4", BUY, 10),
 "imu": ("Акселерометр + гироскоп (тип MPU-6050)", "IMU module", "FR-4", BUY, 2),
 "mag": ("Магнитометр 3-осевой (тип QMC5883L)", "3-axis magnetometer", "FR-4", BUY, 2),
 "bmp280": ("Датчик давления и высоты (тип BMP280)", "Pressure / altitude sensor", "FR-4", BUY, 1.5),
 "bme280": ("Датчик температуры и влажности BME280", "Temperature / humidity sensor", "FR-4", BUY, 1.5),
 "gps": ("Приёмник GPS NEO-6M", "GPS / GNSS receiver", "FR-4", BUY, 7),
 "gps_ant": ("Антенна GPS керамическая", "GPS ceramic antenna", "Керамика / ceramic", BUY, 10),
 "lora": ("Радиомодуль LoRa SX1278 (Ra-02)", "LoRa telemetry module", "FR-4", BUY, 5),
 "antenna": ("Антенна 433 МГц, SMA", "433 MHz antenna, SMA", "—", BUY, 12),
 "sma": ("Разъём SMA панельный", "SMA bulkhead connector", "Латунь / brass", BUY, 5),
 "sd": ("Модуль MicroSD с картой", "MicroSD logger module", "FR-4", BUY, 6),
 "ds18b20": ("Датчик температуры DS18B20", "Battery temperature sensor", "TO-92", BUY, 0.5),
 "bank": ("Внешний аккумулятор 10 000 мА·ч", "10,000 mAh power bank", "—", BUY, 200),
 "pdm": ("Модуль распределения питания", "Power distribution module", "FR-4", HAND, 18),
 "ina219": ("Датчик тока INA219", "Current / voltage monitor", "FR-4", BUY, 3),
 "proto": ("Плата макетная с разъёмами", "Prototype PCB with sockets", "FR-4", HAND, 32),
 "switch": ("Выключатель питания", "Power switch", "—", BUY, 4),
 "usb_panel": ("Разъём USB-C панельный", "USB-C panel connector", "—", BUY, 5),
 "w_bank": ("Кабель W1: аккумулятор → питание", "Cable W1: bank to PDM", "Медь / Cu", HAND, 9),
 "w_chg": ("Кабель W2: зарядка USB-C", "Cable W2: charging", "Медь / Cu", HAND, 9),
 "w_usb": ("Кабель W3: USB данные → ESP32", "Cable W3: USB data", "Медь / Cu", HAND, 9),
 "w_sw": ("Провода W4: выключатель и INA219", "Wires W4: switch, INA219", "Медь / Cu", HAND, 3),
 "w_5v": ("Провода W5: линия 5 В", "Wires W5: 5 V line", "Медь / Cu", HAND, 4),
 "w_ina": ("Жгут W6 Dupont: INA219", "Dupont harness W6: INA219", "Медь / Cu", HAND, 4),
 "w_ds": ("Жгут W7 Dupont: DS18B20", "Dupont harness W7: DS18B20", "Медь / Cu", HAND, 3),
 "w_imu": ("Жгут W8 Dupont: IMU", "Dupont harness W8: IMU", "Медь / Cu", HAND, 2),
 "w_sd": ("Жгут W9 Dupont: MicroSD", "Dupont harness W9: MicroSD", "Медь / Cu", HAND, 3),
 "w_lora": ("Жгут W10 Dupont: LoRa", "Dupont harness W10: LoRa", "Медь / Cu", HAND, 4),
 "w_gps": ("Жгут W11 Dupont: GPS", "Dupont harness W11: GPS", "Медь / Cu", HAND, 3),
 "w_bme": ("Жгут W12 Dupont: BME280", "Dupont harness W12: BME280", "Медь / Cu", HAND, 4),
 "w_bmp": ("Жгут W13 Dupont: BMP280", "Dupont harness W13: BMP280", "Медь / Cu", HAND, 3),
 "w_mag": ("Жгут W14 Dupont: магнитометр", "Dupont harness W14: magnetometer", "Медь / Cu", HAND, 4),
 "w_coax_lora": ("Коаксиал W15: LoRa → SMA", "Coax W15: LoRa to SMA", "RG178 / 1.37", BUY, 2),
 "w_coax_gps": ("Коаксиал W16: антенна GPS", "Coax W16: GPS antenna", "RG178 / 1.13", BUY, 1),
 "rod": ("Шпилька M3 × 210", "Threaded rod M3 × 210", "Алюминий / Al", "Отрезать от прутка / cut", None),
 "eye_nut": ("Рым-гайка M3", "Eye nut M3", "A2", BUY, None),
 "scr_m3x8c": ("Винт M3 × 8 потайной ISO 10642", "Countersunk screw M3 × 8", "A2", BUY, None),
 "scr_m3x10c": ("Винт M3 × 10 потайной ISO 10642", "Countersunk screw M3 × 10", "A2", BUY, None),
 "scr_m3x6": ("Винт M3 × 6 ISO 7380", "Button screw M3 × 6", "A2", BUY, None),
 "scr_m3x10": ("Винт M3 × 10 ISO 7380", "Button screw M3 × 10", "A2", BUY, None),
 "scr_m3x12": ("Винт M3 × 12 ISO 7380", "Button screw M3 × 12", "A2", BUY, None),
 "scr_m25x5": ("Винт M2,5 × 5", "Pan screw M2.5 × 5", "Нейлон / nylon", BUY, None),
 "nut_m3": ("Гайка M3 ISO 4032", "Hex nut M3", "A2", BUY, None),
 "wash_m3": ("Шайба 3 ISO 7089", "Washer 3", "A2", BUY, None),
 "ins_m3": ("Втулка вплавляемая M3 × 4", "Heat-set insert M3 × 4", "Латунь / brass", BUY, None),
 "ins_m25": ("Втулка вплавляемая M2,5 × 4", "Heat-set insert M2.5 × 4", "Латунь / brass", BUY, None),
 "so_m3_8": ("Стойка M3 × 8", "PCB standoff M3 × 8", "Нейлон / nylon", BUY, None),
 "so_m25_6": ("Стойка M2,5 × 6", "PCB standoff M2.5 × 6", "Нейлон / nylon", BUY, None),
 "so_m25_10": ("Стойка M2,5 × 10", "PCB standoff M2.5 × 10", "Нейлон / nylon", BUY, None),
 "so_m25_15": ("Стойка M2,5 × 15", "PCB standoff M2.5 × 15", "Нейлон / nylon", BUY, None),
 "so_m25_25": ("Стойка M2,5 × 25", "PCB standoff M2.5 × 25", "Нейлон / nylon", BUY, None),
}
ORDER = list(B)
NO = {k: i + 1 for i, k in enumerate(ORDER)}
PRINTED = [k for k in ORDER if B[k][2] == PET]

def key_of(p):
    return "foam_side" if p.key in ("foam_left", "foam_right") else p.key

def _rho(mat):
    for k, v in (("PETG", RHO["PETG"]), ("XPS", RHO["XPS"]), ("Латунь", RHO["brass"]), ("Алюминий", RHO["Al"]), ("Нейлон", RHO["nylon"]), ("A2", RHO["A2"])):
        if mat.startswith(k):
            return v

_SLICED = Path(__file__).parent / "print_mass.json"
SLICED = json.loads(_SLICED.read_text()) if _SLICED.exists() else {}

def sliced(k, cm3):
    """Масса из слайсера. Если деталь или настройки печати с тех пор изменились, числу верить нельзя → None."""
    s = SLICED.get(k)
    want = list(PRINT_STRONG if k in STRONG else PRINT_LIGHT)
    return s["g"] if s and abs(s["cm3"] - cm3) < 0.01 * cm3 and s["print"] == want else None

def unit_mass(p):
    """(масса г, расчётная ли она)"""
    ru, en, mat, how, m = B[key_of(p)]
    if m is not None:
        return m, False
    cm3 = sum(s.Volume() for _, s, _ in p.bodies) / 1000
    g = sliced(p.key, cm3) if mat == PET else None
    return (cm3 * _rho(mat) if g is None else g), True

def mass_table(parts):
    rows, tot, mom = {}, 0.0, [0.0, 0.0, 0.0]
    for p in parts:
        k = key_of(p)
        m, calc = unit_mass(p)
        c = p.shape.Center() if len(p.bodies) == 1 else _center(p)
        tot += m
        for i, v in enumerate((c.x, c.y, c.z)):
            mom[i] += v * m
        bb = p.shape.BoundingBox()
        r = rows.setdefault(k, dict(no=NO[k], key=k, ru=B[k][0], en=B[k][1], qty=0, dims=_dims(k, bb), mat=B[k][2], how=B[k][3], unit=m, calc=calc))
        r["qty"] += 1
    return sorted(rows.values(), key=lambda r: r["no"]), tot, [v / tot for v in mom]

def _center(p):
    vs = [(s.Volume(), s.Center()) for _, s, _ in p.bodies]
    t = sum(v for v, _ in vs)
    c = vs[0][1] * 0
    for v, q in vs:
        c = c + q * (v / t)
    return c

MODKEY = {"esp32": "ESP", "imu": "IMU", "mag": "MAG", "bmp280": "BMP", "bme280": "BME", "gps": "GPS", "lora": "LORA", "sd": "SD", "pdm": "PDM", "ina219": "INA", "proto": "PROTO"}

def _dims(k, bb):
    n = lambda v: f"{v:.1f}".rstrip("0").rstrip(".").replace(".", ",")
    if k in MODKEY:
        a = globals()[MODKEY[k]]
        return f"{n(a[0])}×{n(a[1])}×{n(PCB_T)} {T}"
    if k == "gps_ant": return f"{n(GPS_ANT[0])}×{n(GPS_ANT[1])}×{n(GPS_ANT[2])} {T}"
    if k == "bank": return f"{n(BANK[0])}×{n(BANK[1])}×{n(BANK[2])} {T}"
    if k == "antenna": return f"L {n(WHIP_L)} {T}"
    if k == "rod": return "M3 × 210"
    if k.startswith("w_"): return f"длина {T}"
    if k in ("ds18b20", "switch", "usb_panel", "sma", "eye_nut"): return T
    if k.startswith(("scr", "nut", "wash", "ins", "so_")):
        return {"nut_m3": "S 5,5; h 2,4", "wash_m3": "Ø7×0,5", "ins_m3": f"Ø{n(INSERT_D)}×{n(INSERT_L)} {T}", "ins_m25": f"Ø3,5×{n(INSERT_L)} {T}"}.get(k, "стандарт")
    d = [bb.xlen, bb.ylen, bb.zlen]
    return "×".join(n(v) for v in d)

def write_csv(rows, path):
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["№", "Наименование", "Name", "Кол-во", "Размеры, мм", "Материал", "Масса 1 шт., г", "Масса всего, г", "Масса получена", "Изготовление"])
        for r in rows:
            w.writerow([r["no"], r["ru"], r["en"], r["qty"], r["dims"], r["mat"], f"{r['unit']:.2f}", f"{r['unit'] * r['qty']:.1f}",
                        ("слайсер" if r["mat"] == PET else "расчёт по модели") if r["calc"] else "типовая, TBD — взвесить", r["how"]])
