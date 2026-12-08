import type { Lang } from '../i18n';

export interface ModelDoc {
  title: string;
  formula: string[];
  assume: string;
  error: string;
}

export const MODELS: Record<Lang, ModelDoc[]> = {
  ru: [
    {
      title: 'Атмосфера: температура и давление',
      formula: ['T(h) = T₀ + L·(h − h₀) по слоям ISA', 'p(h) = p₀·(T/T₀)^(−g/(R·L)),  при L = 0:  p = p₀·exp(−g·Δh/(R·T))', 'ρ = p / (R·T)'],
      assume: 'Международная стандартная атмосфера (ISO 2533): сухой идеальный газ, гидростатическое равновесие. Температура у земли задаётся в настройках, поправка плавно исчезает к 11 км.',
      error: 'Реальный профиль в день запуска отличается от ISA на ±10…15 °C по температуре и до ±3 % по давлению.',
    },
    {
      title: 'Влажность воздуха',
      formula: ['RH(h) = RH₀·exp(−h / 6 км),  не ниже 3 %', 'e_s(T) = 6,112·exp(17,62·T / (243,12 + T)) — формула Магнуса'],
      assume: 'Эмпирическое убывание влажности с высотой; стратосфера сухая. Облака и инверсии не моделируются.',
      error: 'Самая грубая из моделей: в реальном полёте отличие может достигать ±30 % RH, особенно при пролёте облаков.',
    },
    {
      title: 'Подъём аэростата',
      formula: ['F = (V₀·(ρ_возд − ρ_He) − m)·g — свободная подъёмная сила', 'V(h) = V₀·ρ₀/ρ(h),  d = (6V/π)^⅓', 'v = √(2F / (C_d·ρ·A)),  C_d = 0,25', 'разрыв при d ≥ d_разрыва (паспорт оболочки)'],
      assume: 'Гелий имеет температуру и давление окружающего воздуха; оболочка — шар; скорость установившаяся.',
      error: 'Высота разрыва ±10 %, скорость подъёма ±20 % (сравнение с калькуляторами CUSF / HabHub).',
    },
    {
      title: 'Спуск на парашюте',
      formula: ['v_уст = √(2·m·g / (C_d·ρ·A)),  C_d = 0,75', 'после разрыва: свободное падение до v_уст'],
      assume: 'Парашют раскрывается сразу; остатки оболочки не учитываются.',
      error: 'Скорость приземления ±25 % (зависит от формы парашюта и запутывания строп).',
    },
    {
      title: 'Снос ветром и траектория',
      formula: ['w(h) = w_земля + (w_струя − w_земля)·exp(−((h − 11 км)/5 км)²)', 'направление поворачивает на +30° к высоте 10 км', 'Δφ = v_N·Δt / 111 320 м,  Δλ = v_E·Δt / (111 320·cos φ)'],
      assume: 'Спутник движется со скоростью ветра; профиль ветра — типовой, а не прогноз погоды.',
      error: 'Место приземления — оценка порядка величины. Для реального запуска нужен прогноз ветра (GFS).',
    },
    {
      title: 'Температура внутри корпуса',
      formula: ['C·dT/dt = P − (T − T_нар) / R', 'R = d / (k·A) + 1,5 К/Вт,  k = 0,035 Вт/(м·К)', 'C = m·1000 Дж/(кг·К)'],
      assume: 'Один тепловой узел; источник тепла — вся потребляемая электроникой мощность.',
      error: 'Не учтён нагрев Солнцем (+5…+15 °C днём) и ослабление конвекции в разреженном воздухе. Точность ±10 °C.',
    },
    {
      title: 'Аккумулятор и энергопотребление',
      formula: ['I_шины = Σ токов потребителей;  P = U_шины·I / η,  η = 0,85', 'U = E(SOC) − I·r(T);  I — из P = I·(E − I·r)', 'ΔSOC = I·Δt / (C_ном·k(T))', 'отключение при U < 3,0 В'],
      assume: 'E(SOC), k(T), r(T) — таблицы типового Li-ion 18650. Токи — паспортные средние.',
      error: 'Время работы ±20 %; на морозе ниже −20 °C разброс между элементами больше.',
    },
    {
      title: 'Радиолиния LoRa',
      formula: ['RSSI = P_tx + G_tx(ε) + G_rx − L_каб − FSPL − L_рельеф', 'FSPL = 20·lg d(км) + 20·lg f(МГц) + 32,44', 'SNR = RSSI − (−174 + 10·lg BW + NF)', 'P_потери = 1 / (1 + exp((SNR − SNR_порог)/1,5))', 'горизонт: d ≤ 4,12·(√h₁ + √h₂) км'],
      assume: 'Прямая видимость; диаграмма штыревой антенны ∝ cos ε; медленные замирания σ = 2 дБ; при угле места < 5° — добавка до 20 дБ.',
      error: 'RSSI ±6 дБ. Помехи от других передатчиков 433 МГц не моделируются.',
    },
    {
      title: 'Датчики',
      formula: ['показание = истина (с инерцией) + смещение + шум → округление', 'инерция: dT_д/dt = (T − T_д)/τ;  τ_T = 5 с,  τ_RH = exp((25 − T)/15) с', 'GPS: ошибка — процесс Гаусса — Маркова, τ = 60 с', 'h_баро = обратная барометрическая формула ISA'],
      assume: 'Смещение постоянно в течение полёта и лежит в пределах паспортной точности; шум — гауссов с паспортным СКО.',
      error: 'BME280: ±1 °C, ±1 гПа, ±3 % RH (вне диапазона 300–1100 гПа и ниже −40 °C погрешность принята ×2–3). DS18B20: ±0,5 °C. GPS: 2,5 м в плане, 5 м по высоте.',
    },
  ],
  en: [
    {
      title: 'Atmosphere: temperature and pressure',
      formula: ['T(h) = T₀ + L·(h − h₀) by ISA layers', 'p(h) = p₀·(T/T₀)^(−g/(R·L)),  for L = 0:  p = p₀·exp(−g·Δh/(R·T))', 'ρ = p / (R·T)'],
      assume: 'International Standard Atmosphere (ISO 2533): dry ideal gas in hydrostatic equilibrium. Ground temperature comes from the settings; the offset fades out by 11 km.',
      error: 'The real profile on launch day differs from ISA by ±10…15 °C in temperature and up to ±3 % in pressure.',
    },
    {
      title: 'Air humidity',
      formula: ['RH(h) = RH₀·exp(−h / 6 km),  not below 3 %', 'e_s(T) = 6.112·exp(17.62·T / (243.12 + T)) — Magnus formula'],
      assume: 'Empirical decrease of humidity with altitude; dry stratosphere. Clouds and inversions are not modelled.',
      error: 'The roughest of the models: a real flight may differ by ±30 % RH, especially when crossing clouds.',
    },
    {
      title: 'Balloon ascent',
      formula: ['F = (V₀·(ρ_air − ρ_He) − m)·g — free lift', 'V(h) = V₀·ρ₀/ρ(h),  d = (6V/π)^⅓', 'v = √(2F / (C_d·ρ·A)),  C_d = 0.25', 'burst when d ≥ d_burst (envelope datasheet)'],
      assume: 'Helium is at ambient temperature and pressure; the envelope is a sphere; steady-state speed.',
      error: 'Burst altitude ±10 %, ascent rate ±20 % (compared with CUSF / HabHub calculators).',
    },
    {
      title: 'Parachute descent',
      formula: ['v_term = √(2·m·g / (C_d·ρ·A)),  C_d = 0.75', 'after burst: free fall until v_term'],
      assume: 'The parachute opens immediately; envelope remains are ignored.',
      error: 'Landing speed ±25 % (depends on canopy shape and line tangling).',
    },
    {
      title: 'Wind drift and trajectory',
      formula: ['w(h) = w_ground + (w_jet − w_ground)·exp(−((h − 11 km)/5 km)²)', 'direction veers by +30° up to 10 km', 'Δφ = v_N·Δt / 111 320 m,  Δλ = v_E·Δt / (111 320·cos φ)'],
      assume: 'The satellite moves with the wind; the wind profile is typical, not a weather forecast.',
      error: 'The landing point is an order-of-magnitude estimate. A real launch needs a wind forecast (GFS).',
    },
    {
      title: 'Temperature inside the box',
      formula: ['C·dT/dt = P − (T − T_out) / R', 'R = d / (k·A) + 1.5 K/W,  k = 0.035 W/(m·K)', 'C = m·1000 J/(kg·K)'],
      assume: 'Single thermal node; the heat source is all the power drawn by the electronics.',
      error: 'Solar heating (+5…+15 °C by day) and weaker convection in thin air are ignored. Accuracy ±10 °C.',
    },
    {
      title: 'Battery and power use',
      formula: ['I_rail = Σ consumer currents;  P = U_rail·I / η,  η = 0.85', 'U = E(SOC) − I·r(T);  I from P = I·(E − I·r)', 'ΔSOC = I·Δt / (C_nom·k(T))', 'shutdown when U < 3.0 V'],
      assume: 'E(SOC), k(T), r(T) are tables for a typical 18650 Li-ion cell. Currents are datasheet averages.',
      error: 'Run time ±20 %; below −20 °C the cell-to-cell spread is larger.',
    },
    {
      title: 'LoRa radio link',
      formula: ['RSSI = P_tx + G_tx(ε) + G_rx − L_cable − FSPL − L_terrain', 'FSPL = 20·lg d(km) + 20·lg f(MHz) + 32.44', 'SNR = RSSI − (−174 + 10·lg BW + NF)', 'P_loss = 1 / (1 + exp((SNR − SNR_limit)/1.5))', 'horizon: d ≤ 4.12·(√h₁ + √h₂) km'],
      assume: 'Line of sight; whip antenna pattern ∝ cos ε; slow fading σ = 2 dB; up to 20 dB extra loss below 5° elevation.',
      error: 'RSSI ±6 dB. Interference from other 433 MHz transmitters is not modelled.',
    },
    {
      title: 'Sensors',
      formula: ['reading = truth (with lag) + bias + noise → rounding', 'lag: dT_s/dt = (T − T_s)/τ;  τ_T = 5 s,  τ_RH = exp((25 − T)/15) s', 'GPS: error is a Gauss–Markov process, τ = 60 s', 'h_baro = inverse ISA barometric formula'],
      assume: 'The bias is constant during a flight and lies within datasheet accuracy; noise is Gaussian with datasheet RMS.',
      error: 'BME280: ±1 °C, ±1 hPa, ±3 % RH (outside 300–1100 hPa and below −40 °C the error is assumed ×2–3). DS18B20: ±0.5 °C. GPS: 2.5 m horizontal, 5 m vertical.',
    },
  ],
};

export interface HardwareDoc {
  part: string;
  role: string;
  range: string;
  acc: string;
}

export const HARDWARE_DOC: Record<Lang, HardwareDoc[]> = {
  ru: [
    { part: 'ESP32 DevKit', role: 'Бортовой компьютер: опрос датчиков, запись, радио', range: '−40…+85 °C', acc: '—' },
    { part: 'BME280', role: 'Температура, давление, влажность снаружи', range: '−40…+85 °C · 300…1100 гПа · 0…100 %', acc: '±1 °C · ±1 гПа · ±3 %' },
    { part: 'DS18B20', role: 'Температура внутри корпуса (у аккумулятора)', range: '−55…+125 °C', acc: '±0,5 °C' },
    { part: 'GPS u-blox NEO-6M', role: 'Координаты, высота, время', range: 'до 50 км в режиме «Airborne < 1g»', acc: '2,5 м / 5 м' },
    { part: 'LoRa SX1278 (Ra-02)', role: 'Передача телеметрии на землю, 433 МГц', range: '2…20 дБм, SF7–SF12', acc: 'чувствительность до −137 дБм' },
    { part: 'MicroSD (SPI)', role: 'Автономная запись всех измерений', range: '1 запись/с, ≈ 78 байт', acc: '—' },
    { part: 'INA219', role: 'Напряжение и ток аккумулятора', range: '0…26 В, до 3,2 А', acc: '±1 %' },
    { part: 'Li-ion 18650', role: 'Питание', range: '3,0…4,2 В', acc: '—' },
  ],
  en: [
    { part: 'ESP32 DevKit', role: 'On-board computer: sensor polling, logging, radio', range: '−40…+85 °C', acc: '—' },
    { part: 'BME280', role: 'Outside temperature, pressure, humidity', range: '−40…+85 °C · 300…1100 hPa · 0…100 %', acc: '±1 °C · ±1 hPa · ±3 %' },
    { part: 'DS18B20', role: 'Temperature inside the box (near the battery)', range: '−55…+125 °C', acc: '±0.5 °C' },
    { part: 'GPS u-blox NEO-6M', role: 'Position, altitude, time', range: 'up to 50 km in “Airborne < 1g” mode', acc: '2.5 m / 5 m' },
    { part: 'LoRa SX1278 (Ra-02)', role: 'Telemetry downlink, 433 MHz', range: '2…20 dBm, SF7–SF12', acc: 'sensitivity down to −137 dBm' },
    { part: 'MicroSD (SPI)', role: 'Autonomous logging of every measurement', range: '1 record/s, ≈ 78 bytes', acc: '—' },
    { part: 'INA219', role: 'Battery voltage and current', range: '0…26 V, up to 3.2 A', acc: '±1 %' },
    { part: 'Li-ion 18650', role: 'Power', range: '3.0…4.2 V', acc: '—' },
  ],
};
