import type { Lang } from '../i18n';

type ModelId = 'atmosphere' | 'humidity' | 'ascent' | 'descent' | 'wind' | 'thermal' | 'power' | 'radio' | 'sensors';

export interface ModelDoc {
  id: ModelId;
  title: string;
  /** одна строка «по-простому» — что эта модель описывает */
  plain: string;
  /** самооценка команды: самая точная или самая грубая из моделей */
  grade?: 'best' | 'worst';
  formula: string[];
  assume: string;
  error: string;
}

export const MODELS: Record<Lang, ModelDoc[]> = {
  ru: [
    {
      id: 'atmosphere',
      title: 'Атмосфера: температура и давление',
      plain: 'Давление падает с высотой. В стандартной атмосфере температура падает до 11 км, держится постоянной до 20 км и затем растёт в следующих слоях стратосферы.',
      grade: 'best',
      formula: ['T(h) = T₀ + L·(h − h₀) по слоям ISA', 'p(h) = p₀·(T/T₀)^(−g/(R·L)),  при L = 0:  p = p₀·exp(−g·Δh/(R·T))', 'ρ = p / (R·T)'],
      assume: 'Международная стандартная атмосфера (ISO 2533): сухой идеальный газ, гидростатическое равновесие. Температура у земли задаётся в настройках, поправка плавно исчезает к 11 км.',
      error: 'Реальный профиль в день запуска отличается от ISA на ±10…15 °C по температуре и до ±3 % по давлению.',
    },
    {
      id: 'humidity',
      title: 'Влажность воздуха',
      plain: 'Чем выше, тем суше: в стратосфере воды в воздухе почти нет.',
      grade: 'worst',
      formula: ['RH(h) = RH₀·exp(−h / 6 км),  не ниже 3 %', 'e_s(T) = 6,112·exp(17,62·T / (243,12 + T)) — формула Магнуса'],
      assume: 'Эмпирическое убывание влажности с высотой; стратосфера сухая. Облака и инверсии не моделируются.',
      error: 'Самая грубая из моделей: в реальном полёте отличие может достигать ±30 % RH, особенно при пролёте облаков.',
    },
    {
      id: 'ascent',
      title: 'Подъём аэростата',
      plain: 'Чем выше, тем слабее воздух давит на оболочку, и она раздувается — пока не лопнет.',
      formula: ['F = (V₀·(ρ_возд − ρ_He) − m)·g — свободная подъёмная сила', 'V(h) = V₀·ρ₀/ρ(h),  d = (6V/π)^⅓', 'v = √(2F / (C_d·ρ·A)),  C_d = 0,25', 'разрыв при d ≥ d_разрыва (паспорт оболочки)'],
      assume: 'Гелий имеет температуру и давление окружающего воздуха; оболочка — шар; скорость установившаяся.',
      error: 'Высота разрыва ±10 %, скорость подъёма ±20 % (сравнение с калькуляторами CUSF / HabHub).',
    },
    {
      id: 'descent',
      title: 'Спуск на парашюте',
      plain: 'Парашют тормозит об воздух. Наверху воздух редкий, и спутник падает быстро; у земли — медленно.',
      formula: ['v_уст = √(2·m·g / (C_d·ρ·A)),  C_d = 0,75', 'после разрыва: свободное падение до v_уст'],
      assume: 'Парашют раскрывается сразу; остатки оболочки не учитываются.',
      error: 'Скорость приземления ±25 % (зависит от формы парашюта и запутывания строп).',
    },
    {
      id: 'wind',
      title: 'Снос ветром и траектория',
      plain: 'Спутник летит туда, куда дует ветер. Сильнее всего дует на высоте около 11 км.',
      formula: ['w(h) = w_земля + (w_струя − w_земля)·exp(−((h − 11 км)/5 км)²)', 'направление поворачивает на +30° к высоте 10 км', 'Δφ = v_N·Δt / 111 320 м,  Δλ = v_E·Δt / (111 320·cos φ)'],
      assume: 'Спутник движется со скоростью ветра; профиль ветра — типовой, а не прогноз погоды.',
      error: 'Место приземления — оценка порядка величины. Для реального запуска нужен прогноз ветра (GFS).',
    },
    {
      id: 'thermal',
      title: 'Температура внутри корпуса',
      plain: 'Электроника греет корпус изнутри, а утеплитель не даёт теплу быстро уйти.',
      formula: ['C·dT/dt = P − (T − T_нар) / R', 'R = d / (k·A) + 1,5 К/Вт,  k = 0,035 Вт/(м·К)', 'C = m·1000 Дж/(кг·К)'],
      assume: 'Один тепловой узел; источник тепла — вся потребляемая электроникой мощность.',
      error: 'Не учтён нагрев Солнцем (+5…+15 °C днём) и ослабление конвекции в разреженном воздухе. Точность ±10 °C.',
    },
    {
      id: 'power',
      title: 'Аккумулятор и энергопотребление',
      plain: 'Считаем, сколько тока берёт каждая деталь, и вычитаем из заряда. На морозе батарея отдаёт меньше.',
      formula: ['I_шины = Σ токов потребителей;  P = U_шины·I / η,  η = 0,85', 'U = E(SOC) − I·r(T);  I — из P = I·(E − I·r)', 'ΔSOC = I·Δt / (C_ном·k(T))', 'отключение при U < 3,0 В'],
      assume: 'E(SOC), k(T), r(T) — таблицы типового Li-ion 18650. Токи — паспортные средние.',
      error: 'Время работы ±20 %; на морозе ниже −20 °C разброс между элементами больше.',
    },
    {
      id: 'radio',
      title: 'Радиолиния LoRa',
      plain: 'Чем дальше спутник, тем слабее сигнал. Пока он сильнее шума — пакеты доходят.',
      formula: ['RSSI = P_tx + G_tx(ε) + G_rx − L_каб − FSPL − L_рельеф', 'FSPL = 20·lg d(км) + 20·lg f(МГц) + 32,44', 'SNR = RSSI − (−174 + 10·lg BW + NF)', 'P_потери = 1 / (1 + exp((SNR − SNR_порог)/1,5))', 'горизонт: d ≤ 4,12·(√h₁ + √h₂) км'],
      assume: 'Прямая видимость; диаграмма штыревой антенны ∝ cos ε; медленные замирания σ = 2 дБ; при угле места < 5° — добавка до 20 дБ.',
      error: 'RSSI ±6 дБ. Помехи от других передатчиков 433 МГц не моделируются.',
    },
    {
      id: 'sensors',
      title: 'Датчики',
      plain: 'Датчик показывает не точное значение, а чуть сдвинутое и с дрожью — как настоящий.',
      formula: ['показание = истина (с инерцией) + смещение + шум → округление', 'инерция: dT_д/dt = (T − T_д)/τ;  τ_T = 5 с,  τ_RH = exp((25 − T)/15) с', 'GPS: ошибка — процесс Гаусса — Маркова, τ = 60 с', 'h_баро = обратная барометрическая формула ISA'],
      assume: 'Смещение постоянно в течение полёта и лежит в пределах паспортной точности; шум — гауссов с паспортным СКО.',
      error: 'BME280: ±1 °C, ±1 гПа, ±3 % RH (вне диапазона 300–1100 гПа и ниже −40 °C погрешность принята ×2–3). DS18B20: ±0,5 °C. GPS: 2,5 м в плане, 5 м по высоте.',
    },
  ],
  en: [
    {
      id: 'atmosphere',
      title: 'Atmosphere: temperature and pressure',
      plain: 'Pressure falls with height. In the standard atmosphere, temperature falls up to 11 km, stays constant up to 20 km and then rises in the next layers of the stratosphere.',
      grade: 'best',
      formula: ['T(h) = T₀ + L·(h − h₀) by ISA layers', 'p(h) = p₀·(T/T₀)^(−g/(R·L)),  for L = 0:  p = p₀·exp(−g·Δh/(R·T))', 'ρ = p / (R·T)'],
      assume: 'International Standard Atmosphere (ISO 2533): dry ideal gas in hydrostatic equilibrium. Ground temperature comes from the settings; the offset fades out by 11 km.',
      error: 'The real profile on launch day differs from ISA by ±10…15 °C in temperature and up to ±3 % in pressure.',
    },
    {
      id: 'humidity',
      title: 'Air humidity',
      plain: 'The higher, the drier: the stratosphere has almost no water in the air.',
      grade: 'worst',
      formula: ['RH(h) = RH₀·exp(−h / 6 km),  not below 3 %', 'e_s(T) = 6.112·exp(17.62·T / (243.12 + T)) — Magnus formula'],
      assume: 'Empirical decrease of humidity with altitude; dry stratosphere. Clouds and inversions are not modelled.',
      error: 'The roughest of the models: a real flight may differ by ±30 % RH, especially when crossing clouds.',
    },
    {
      id: 'ascent',
      title: 'Balloon ascent',
      plain: 'The higher we go, the less the air squeezes the balloon, and it swells — until it bursts.',
      formula: ['F = (V₀·(ρ_air − ρ_He) − m)·g — free lift', 'V(h) = V₀·ρ₀/ρ(h),  d = (6V/π)^⅓', 'v = √(2F / (C_d·ρ·A)),  C_d = 0.25', 'burst when d ≥ d_burst (envelope datasheet)'],
      assume: 'Helium is at ambient temperature and pressure; the envelope is a sphere; steady-state speed.',
      error: 'Burst altitude ±10 %, ascent rate ±20 % (compared with CUSF / HabHub calculators).',
    },
    {
      id: 'descent',
      title: 'Parachute descent',
      plain: 'The parachute brakes against the air. Up high the air is thin and the satellite falls fast; near the ground, slowly.',
      formula: ['v_term = √(2·m·g / (C_d·ρ·A)),  C_d = 0.75', 'after burst: free fall until v_term'],
      assume: 'The parachute opens immediately; envelope remains are ignored.',
      error: 'Landing speed ±25 % (depends on canopy shape and line tangling).',
    },
    {
      id: 'wind',
      title: 'Wind drift and trajectory',
      plain: 'The satellite goes where the wind blows. The wind is strongest at about 11 km.',
      formula: ['w(h) = w_ground + (w_jet − w_ground)·exp(−((h − 11 km)/5 km)²)', 'direction veers by +30° up to 10 km', 'Δφ = v_N·Δt / 111 320 m,  Δλ = v_E·Δt / (111 320·cos φ)'],
      assume: 'The satellite moves with the wind; the wind profile is typical, not a weather forecast.',
      error: 'The landing point is an order-of-magnitude estimate. A real launch needs a wind forecast (GFS).',
    },
    {
      id: 'thermal',
      title: 'Temperature inside the box',
      plain: 'The electronics warm the box from inside, and the insulation keeps the heat from leaving quickly.',
      formula: ['C·dT/dt = P − (T − T_out) / R', 'R = d / (k·A) + 1.5 K/W,  k = 0.035 W/(m·K)', 'C = m·1000 J/(kg·K)'],
      assume: 'Single thermal node; the heat source is all the power drawn by the electronics.',
      error: 'Solar heating (+5…+15 °C by day) and weaker convection in thin air are ignored. Accuracy ±10 °C.',
    },
    {
      id: 'power',
      title: 'Battery and power use',
      plain: 'We add up the current each part draws and subtract it from the charge. In the cold the battery gives less.',
      formula: ['I_rail = Σ consumer currents;  P = U_rail·I / η,  η = 0.85', 'U = E(SOC) − I·r(T);  I from P = I·(E − I·r)', 'ΔSOC = I·Δt / (C_nom·k(T))', 'shutdown when U < 3.0 V'],
      assume: 'E(SOC), k(T), r(T) are tables for a typical 18650 Li-ion cell. Currents are datasheet averages.',
      error: 'Run time ±20 %; below −20 °C the cell-to-cell spread is larger.',
    },
    {
      id: 'radio',
      title: 'LoRa radio link',
      plain: 'The further the satellite, the weaker the signal. While it is stronger than the noise, packets get through.',
      formula: ['RSSI = P_tx + G_tx(ε) + G_rx − L_cable − FSPL − L_terrain', 'FSPL = 20·lg d(km) + 20·lg f(MHz) + 32.44', 'SNR = RSSI − (−174 + 10·lg BW + NF)', 'P_loss = 1 / (1 + exp((SNR − SNR_limit)/1.5))', 'horizon: d ≤ 4.12·(√h₁ + √h₂) km'],
      assume: 'Line of sight; whip antenna pattern ∝ cos ε; slow fading σ = 2 dB; up to 20 dB extra loss below 5° elevation.',
      error: 'RSSI ±6 dB. Interference from other 433 MHz transmitters is not modelled.',
    },
    {
      id: 'sensors',
      title: 'Sensors',
      plain: 'A sensor does not show the exact value: it is slightly shifted and jittery, like a real one.',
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

// Границы из описаний выше, без пересчёта между единицами.
export const PERCENT_ERRORS = [
  { model: 'atmosphere', limit: 3, ru: 'Давление', en: 'Pressure' },
  { model: 'ascent', limit: 10, ru: 'Высота разрыва', en: 'Burst altitude' },
  { model: 'ascent', limit: 20, ru: 'Скорость подъёма', en: 'Ascent rate' },
  { model: 'power', limit: 20, ru: 'Время работы аккумулятора', en: 'Battery run time' },
  { model: 'descent', limit: 25, ru: 'Скорость приземления', en: 'Landing speed' },
] as const satisfies readonly { model: ModelId; limit: number; ru: string; en: string }[];

export const OTHER_ERRORS = {
  ru: [
    ['Температура воздуха', '±10…15 °C'],
    ['Влажность воздуха', '±30 % RH'],
    ['Температура в корпусе', '±10 °C'],
    ['RSSI', '±6 дБ'],
    ['BME280', '±1 °C, ±1 гПа, ±3 % RH'],
    ['DS18B20', '±0,5 °C'],
    ['GPS', '2,5 м по горизонтали, 5 м по высоте'],
    ['Место приземления', 'оценка порядка величины'],
  ],
  en: [
    ['Air temperature', '±10…15 °C'],
    ['Air humidity', '±30 % RH'],
    ['Temperature inside the box', '±10 °C'],
    ['RSSI', '±6 dB'],
    ['BME280', '±1 °C, ±1 hPa, ±3 % RH'],
    ['DS18B20', '±0.5 °C'],
    ['GPS', '2.5 m horizontal, 5 m vertical'],
    ['Landing location', 'order-of-magnitude estimate'],
  ],
};
