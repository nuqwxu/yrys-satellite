// STRATO-MIND — эталонная прошивка наземной станции (ESP32 DevKit V1 + OLED SSD1306).
// ЭТАЛОН ДЛЯ ЭЛЕКТРОНЩИКА: на реальном железе ещё не проверялся.
// Принимает UDP-пакеты спутника и пересылает их в USB без изменений (115200 бод).
// Библиотеки: Adafruit SSD1306, Adafruit GFX.

#include <WiFi.h>
#include <WiFiUdp.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

const char* AP_SSID = "STRATO-GS";
const char* AP_PASS = "stratomind";   // не короче 8 символов
const uint16_t PORT = 4210;

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
WiFiUDP udp;
bool oledOk = false;
char buf[1500];
uint32_t packets = 0, lastPacketAt = 0, lastScreen = 0, lastStatus = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS);
  udp.begin(PORT);
  // служебные строки начинаются с '#': сервер не считает их измерениями
  Serial.printf("#GS ready ap=%s ip=%s port=%u\n", AP_SSID, WiFi.softAPIP().toString().c_str(), PORT);
}

void loop() {
  int n = udp.parsePacket();
  if (n > 0) {
    int len = udp.read(buf, sizeof(buf) - 1);
    if (len > 0) {
      buf[len] = 0;
      while (len > 0 && (buf[len - 1] == '\n' || buf[len - 1] == '\r')) buf[--len] = 0;
      Serial.println(buf);          // строка пакета без изменений
      packets++;
      lastPacketAt = millis();
    }
  }
  uint32_t now = millis();
  if (now - lastStatus > 10000) {   // раз в 10 с — состояние станции
    lastStatus = now;
    Serial.printf("#GS clients=%d packets=%u\n", WiFi.softAPgetStationNum(), packets);
  }
  if (oledOk && now - lastScreen > 500) {
    lastScreen = now;
    oled.clearDisplay();
    oled.setTextColor(SSD1306_WHITE);
    oled.setTextSize(1);
    oled.setCursor(0, 0);  oled.println("STRATO-MIND GS");
    oled.setCursor(0, 14); oled.printf("Sat link: %s\n", WiFi.softAPgetStationNum() ? "OK" : "none");
    oled.setCursor(0, 26); oled.printf("Packets: %u\n", packets);
    oled.setCursor(0, 38);
    if (lastPacketAt) oled.printf("Last: %lus ago\n", (now - lastPacketAt) / 1000);
    else oled.println("Last: -");
    oled.display();
  }
}
