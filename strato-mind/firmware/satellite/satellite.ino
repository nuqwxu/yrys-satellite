// STRATO-MIND — эталонная прошивка спутника (ESP32 DevKit V1), протокол v1.
// ЭТАЛОН ДЛЯ ЭЛЕКТРОНЩИКА: на реальном железе ещё не проверялся — проверьте и доработайте.
// Формат пакета и подключение: strato-mind/docs/PROTOCOL.md
//
// Библиотеки (Arduino IDE → Library Manager):
//   Adafruit BME280, Adafruit MPU6050, BH1750 (Christopher Laws), OneWire, DallasTemperature, RTClib (Adafruit)
// Плата: «ESP32 Dev Module» (пакет esp32 by Espressif).

#include <WiFi.h>
#include <WiFiUdp.h>
#include <Wire.h>
#include <SPI.h>
#include <SD.h>
#include <Adafruit_BME280.h>
#include <Adafruit_MPU6050.h>
#include <BH1750.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <RTClib.h>

const char* AP_SSID = "STRATO-GS";
const char* AP_PASS = "stratomind";
const IPAddress GS_IP(192, 168, 4, 1);
const uint16_t GS_PORT = 4210;
const uint32_t PERIOD_MS = 1000;   // 1 пакет в секунду
const int PIN_ONEWIRE = 4;
const int PIN_SD_CS = 5;

Adafruit_BME280 bme;
Adafruit_MPU6050 mpu;
BH1750 lightMeter(0x23);
OneWire oneWire(PIN_ONEWIRE);
DallasTemperature ds(&oneWire);
RTC_DS3231 rtc;
WiFiUDP udp;

bool okBme = false, okMpu = false, okBh = false, okDs = false, okRtc = false, okSd = false;
uint32_t bootId, seq = 0, lastInit = 0, lastSend = 0;

uint8_t checksum(const char* s) { uint8_t c = 0; while (*s) c ^= (uint8_t)*s++; return c; }

// Добавить числовое поле: при ошибке — null (никогда не подставляем числа)
void addNum(String& j, const char* key, float v, bool ok, int digits) {
  j += ",\""; j += key; j += "\":";
  if (!ok || isnan(v) || isinf(v)) j += "null";
  else j += String(v, digits);
}

void initSensors() {
  if (!okBme) okBme = bme.begin(0x76) || bme.begin(0x77);
  if (!okMpu) {
    okMpu = mpu.begin(0x69);   // AD0 → 3,3 В! (0x68 занят DS3231)
    if (okMpu) { mpu.setAccelerometerRange(MPU6050_RANGE_2_G); mpu.setGyroRange(MPU6050_RANGE_250_DEG); }
  }
  if (!okBh) okBh = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  if (!okDs) {
    ds.begin();
    okDs = ds.getDeviceCount() > 0;
    ds.setWaitForConversion(false);   // не ждём 750 мс: читаем результат в следующем цикле
    if (okDs) ds.requestTemperatures();
  }
  if (!okRtc) okRtc = rtc.begin();
  if (!okSd) okSd = SD.begin(PIN_SD_CS);
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  bootId = esp_random();
  initSensors();
  lastInit = millis();
  WiFi.mode(WIFI_STA);
  WiFi.begin(AP_SSID, AP_PASS);   // без ожидания: измерения идут и без связи (пишутся на SD)
  Serial.printf("#SAT boot=%u bme=%d mpu=%d bh=%d ds=%d rtc=%d sd=%d\n", bootId, okBme, okMpu, okBh, okDs, okRtc, okSd);
}

void loop() {
  uint32_t now = millis();
  if (now - lastSend < PERIOD_MS) return;
  lastSend = now;
  if (now - lastInit > 10000) { initSensors(); lastInit = now; }   // повторная инициализация отвалившихся датчиков
  seq++;

  // --- измерения
  float t = NAN, rh = NAN, p = NAN, tds = NAN, lux = NAN;
  if (okBme) { t = bme.readTemperature(); rh = bme.readHumidity(); p = bme.readPressure() / 100.0f; }
  bool bmeValid = okBme && !isnan(t) && !isnan(p);
  if (okDs) {
    tds = ds.getTempCByIndex(0);
    ds.requestTemperatures();
  }
  bool dsValid = okDs && tds != DEVICE_DISCONNECTED_C && tds > -100;
  if (okBh) lux = lightMeter.readLightLevel();
  bool bhValid = okBh && lux >= 0;
  sensors_event_t a, g, temp;
  bool mpuValid = okMpu && mpu.getEvent(&a, &g, &temp);
  const float RAD2DEG = 57.29578f;

  char rtcStr[24] = "";
  bool rtcValid = okRtc && !rtc.lostPower();
  if (rtcValid) {
    DateTime d = rtc.now();
    snprintf(rtcStr, sizeof(rtcStr), "%04d-%02d-%02dT%02d:%02d:%02dZ", d.year(), d.month(), d.day(), d.hour(), d.minute(), d.second());
  }

  // --- пакет
  String j;
  j.reserve(420);
  j += "{\"v\":1,\"dev\":\"SAT1\",\"boot\":"; j += String(bootId);
  j += ",\"seq\":"; j += String(seq);
  j += ",\"rtc\":"; j += rtcValid ? String("\"") + rtcStr + "\"" : String("null");
  j += ",\"up\":"; j += String(now);
  addNum(j, "t_bme", t, bmeValid, 2);
  addNum(j, "rh", rh, bmeValid && !isnan(rh), 1);
  addNum(j, "p", p, bmeValid, 2);
  addNum(j, "t_ds", tds, dsValid, 2);
  addNum(j, "lux", lux, bhValid, 1);
  addNum(j, "ax", a.acceleration.x, mpuValid, 2);
  addNum(j, "ay", a.acceleration.y, mpuValid, 2);
  addNum(j, "az", a.acceleration.z, mpuValid, 2);
  addNum(j, "gx", g.gyro.x * RAD2DEG, mpuValid, 1);
  addNum(j, "gy", g.gyro.y * RAD2DEG, mpuValid, 1);
  addNum(j, "gz", g.gyro.z * RAD2DEG, mpuValid, 1);
  addNum(j, "t_mpu", temp.temperature, mpuValid, 1);
  j += ",\"err\":[";
  bool first = true;
  auto err = [&](bool bad, const char* id) { if (bad) { j += first ? "\"" : ",\""; j += id; j += "\""; first = false; } };
  err(!bmeValid, "bme280"); err(!mpuValid, "mpu6050"); err(!bhValid, "bh1750");
  err(!dsValid, "ds18b20"); err(!rtcValid, "ds3231"); err(!okSd, "sd");
  j += "]}";

  char line[512];
  snprintf(line, sizeof(line), "$%s*%02X", j.c_str(), checksum(j.c_str()));

  // --- MicroSD (резервная копия), flush после каждой строки
  if (okSd) {
    File f = SD.open("/strato.log", FILE_APPEND);
    if (f) { f.println(line); f.flush(); f.close(); } else okSd = false;
  }
  // --- радиоканал
  if (WiFi.status() == WL_CONNECTED) {
    udp.beginPacket(GS_IP, GS_PORT);
    udp.write((const uint8_t*)line, strlen(line));
    udp.endPacket();
  }
  // --- USB (для отладки на столе: можно подключить спутник к ноутбуку напрямую)
  Serial.println(line);
}
