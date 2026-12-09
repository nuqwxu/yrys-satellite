/**
 * ВСЕ ТЕКСТЫ ВКЛАДКИ «О ПРОЕКТЕ» — на русском и английском.
 *
 * Это заглушки: перепишите их своими словами. Код менять не нужно, только строки ниже.
 *
 * Как писать:
 *   • от первого лица («мы»), короткими простыми фразами;
 *   • [[двойные квадратные скобки]] выделяют слова лавандовым цветом;
 *   • \u00a0 — неразрывный пробел: число и единица не разъедутся по разным строкам;
 *   • {слово} в фигурных скобках — число, которое подставляет симулятор. Сами числа сюда не пишите:
 *     они меняются вместе с настройками полёта. Что доступно в каждом тексте, написано рядом.
 *
 * Если поменяли русский текст — поправьте и английский (блок en ниже), структура у них одинаковая.
 */

/** Номера деталей на рисунке «Что внутри». Порядок и id не меняйте: к ним привязан рисунок. */
export type PartId = 'bme280' | 'lora' | 'gps' | 'esp32' | 'sd' | 'ina219' | 'battery' | 'ds18b20';

export interface AboutText {
  earth: {
    /** Строка капителью над заголовком первого экрана. */
    eyebrow: string;
    /** Главная фраза первого экрана. {alt} — высота разрыва оболочки, км. */
    phrase: string;
    /** Одна строка мелким текстом: что за проект и конкурс. */
    note: string;
    /** Надпись на главной кнопке. */
    cta: string;
    /** Вторая кнопка: прокручивает к рисунку «Что внутри». */
    more: string;
    /** Подсказка у края Земли. */
    hint: string;
  };
  /** Полоса крупных цифр под первым экраном. Числа подставляет симулятор, здесь только подписи. */
  stats: {
    alt: string;
    time: string;
    rate: string;
    parts: string;
    /** Мелкая сноска: откуда цифры. */
    note: string;
  };
  why: {
    /** Надзаголовок секции. */
    eyebrow: string;
    /** Манифест: один абзац, три цели вплетены в текст. */
    text: string;
  };
  ascent: {
    eyebrow: string;
    title: string;
    /** Подпись у шкалы: текущая высота. */
    now: string;
    /** Остановка на земле. {rate} — средняя скорость подъёма, м/с. */
    ground: { title: string; text: string };
    /** Остановка в тропопаузе. {temp} — температура снаружи, °C; {inside} — температура в корпусе, °C. */
    tropopause: { title: string; text: string };
    /** Остановка про связь. {dist} — расстояние до наземной станции, км; {rssi} — уровень сигнала, дБм. */
    link: { title: string; text: string };
    /** Остановка на вершине. {alt} — высота, км; {dia} — диаметр оболочки, м; {land} — скорость у земли, м/с; {time} — длительность полёта, ч:мм. */
    burst: { title: string; text: string };
  };
  inside: {
    eyebrow: string;
    title: string;
    lead: string;
    /** Мелкая подпись под рисунком. */
    note: string;
    /** Подписи к деталям: название (моноширинным) и одна фраза о том, что деталь делает. */
    parts: Record<PartId, { name: string; role: string }>;
  };
  landing: {
    eyebrow: string;
    /** Последний блок страницы: спуск. {land} — скорость у земли, м/с. */
    text: string;
    /** Кнопка на вкладку «Полёт». */
    cta: string;
    /** Вторая кнопка: вкладка «Модели и погрешности». */
    models: string;
  };
  log: {
    title: string;
    /** Метки записей журнала. */
    ok: string;
    problem: string;
  };
}

export const ABOUT: Record<'ru' | 'en', AboutText> = {
  ru: {
    earth: {
      eyebrow: 'Миссия YRYS · стратосфера',
      phrase: 'Мы собрали спутник размером с кубик Рубика и отправим его на высоту [[{alt}\u00a0км]]',
      note: 'YRYS — школьный CubeSat на стратосферном аэростате. Наш проект для конкурса Satellite Launch.',
      cta: 'Запустить полёт',
      more: 'Как устроен спутник',
      hint: 'Листайте вниз — поднимемся в стратосферу',
    },
    stats: {
      alt: 'высота разрыва оболочки',
      time: 'от старта до посадки',
      rate: 'скорость подъёма',
      parts: 'модулей на борту',
      note: 'Цифры — из расчёта полёта в нашем симуляторе с текущими настройками.',
    },
    why: {
      eyebrow: 'Цель миссии',
      text: 'Мы хотим узнать, [[как меняется воздух]] от земли до стратосферы, проверить, [[дойдёт ли радиосигнал]] за десятки километров, и [[сохранить каждое измерение]] — даже если связь пропадёт.',
    },
    ascent: {
      eyebrow: 'Профиль полёта',
      title: 'Подъём',
      now: 'сейчас',
      ground: {
        title: 'Старт',
        text: 'Отпускаем аэростат. На борту уже всё работает: компьютер раз в секунду опрашивает датчики, GPS ловит спутники, радио шлёт первые пакеты, карта памяти пишет каждую строку. Поднимаемся со скоростью около {rate} м/с.',
      },
      tropopause: {
        title: 'Самое холодное место',
        text: 'За бортом {temp} °C. Наш датчик по паспорту работает до −40 °C, поэтому такие показания мы помечаем как неточные. Аккумулятор не любит холод, но в корпусе теплее: там {inside} °C, и питания хватает.',
      },
      link: {
        title: 'Связь с землёй',
        text: 'До наземной станции уже {dist} км. Данные идут по радио LoRa: медленно, зато далеко. Сигнал слабый, {rssi} дБм, но приёмник его ещё слышит. Если пакет потеряется, запись всё равно останется на карте памяти.',
      },
      burst: {
        title: 'Оболочка лопается',
        text: 'Чем выше, тем сильнее раздувается оболочка. На высоте {alt} км она достигает {dia} м в диаметре и рвётся. Раскрывается парашют, и спутник идёт вниз. У земли его скорость около {land} м/с. Весь полёт занимает {time}.',
      },
    },
    inside: {
      eyebrow: 'Оборудование',
      title: 'Что внутри',
      lead: 'Спутник — это куб со стороной 10 см. Вот что мы в него кладём.',
      note: 'Рисунок условный: при сборке детали могут встать иначе.',
      parts: {
        bme280: { name: 'BME280', role: 'Меряет температуру, давление и влажность снаружи.' },
        lora: { name: 'LoRa SX1278', role: 'Передаёт данные на землю по радио.' },
        gps: { name: 'GPS NEO-6M', role: 'Определяет координаты, высоту и точное время.' },
        esp32: { name: 'ESP32', role: 'Бортовой компьютер: опрашивает датчики и управляет остальным.' },
        sd: { name: 'MicroSD', role: 'Хранит все измерения, даже когда связи нет.' },
        ina219: { name: 'INA219', role: 'Следит за напряжением и током аккумулятора.' },
        battery: { name: 'Li-ion 18650', role: 'Питает весь спутник.' },
        ds18b20: { name: 'DS18B20', role: 'Меряет температуру внутри, рядом с аккумулятором.' },
      },
    },
    landing: {
      eyebrow: 'Возвращение',
      text: 'А потом — вниз. Парашют тормозит спутник до [[{land}\u00a0м/с]], и мы едем его искать.',
      cta: 'Открыть пульт полёта',
      models: 'Как мы считаем',
    },
    log: { title: 'Журнал сборки', ok: 'успех', problem: 'проблема' },
  },

  en: {
    earth: {
      eyebrow: 'YRYS mission · stratosphere',
      phrase: 'We built a satellite the size of a Rubik’s cube and will send it up to [[{alt}\u00a0km]]',
      note: 'YRYS is a school CubeSat on a stratospheric balloon. Our project for the Satellite Launch competition.',
      cta: 'Start the flight',
      more: 'How the satellite works',
      hint: 'Scroll down — we will climb to the stratosphere',
    },
    stats: {
      alt: 'balloon burst altitude',
      time: 'from launch to landing',
      rate: 'ascent rate',
      parts: 'modules on board',
      note: 'Numbers come from a flight computed by our simulator with the current settings.',
    },
    why: {
      eyebrow: 'Mission goal',
      text: 'We want to learn [[how the air changes]] from the ground to the stratosphere, to check [[whether a radio signal gets through]] across tens of kilometres, and to [[keep every measurement]] — even if the link drops.',
    },
    ascent: {
      eyebrow: 'Flight profile',
      title: 'Ascent',
      now: 'now',
      ground: {
        title: 'Launch',
        text: 'We let the balloon go. Everything on board is already running: the computer polls the sensors once a second, the GPS finds satellites, the radio sends its first packets, the memory card writes every line. We climb at about {rate} m/s.',
      },
      tropopause: {
        title: 'The coldest place',
        text: 'It is {temp} °C outside. Our sensor is rated down to −40 °C, so we flag these readings as less accurate. The battery dislikes cold, but it is warmer inside the box: {inside} °C, and there is enough power.',
      },
      link: {
        title: 'Link to the ground',
        text: 'The ground station is already {dist} km away. Data travels over LoRa radio: slow, but far. The signal is weak, {rssi} dBm, yet the receiver still hears it. If a packet is lost, the record still stays on the memory card.',
      },
      burst: {
        title: 'The balloon bursts',
        text: 'The higher we go, the more the balloon swells. At {alt} km it reaches {dia} m across and tears. The parachute opens and the satellite heads down. Near the ground it falls at about {land} m/s. The whole flight takes {time}.',
      },
    },
    inside: {
      eyebrow: 'Hardware',
      title: 'What is inside',
      lead: 'The satellite is a cube with 10 cm sides. Here is what we put in it.',
      note: 'The drawing is schematic: parts may sit differently in the real build.',
      parts: {
        bme280: { name: 'BME280', role: 'Measures temperature, pressure and humidity outside.' },
        lora: { name: 'LoRa SX1278', role: 'Sends data to the ground by radio.' },
        gps: { name: 'GPS NEO-6M', role: 'Finds position, altitude and exact time.' },
        esp32: { name: 'ESP32', role: 'On-board computer: polls the sensors and runs the rest.' },
        sd: { name: 'MicroSD', role: 'Keeps every measurement, even with no link.' },
        ina219: { name: 'INA219', role: 'Watches battery voltage and current.' },
        battery: { name: 'Li-ion 18650', role: 'Powers the whole satellite.' },
        ds18b20: { name: 'DS18B20', role: 'Measures temperature inside, next to the battery.' },
      },
    },
    landing: {
      eyebrow: 'Return',
      text: 'And then — down. The parachute slows the satellite to [[{land}\u00a0m/s]], and we drive out to find it.',
      cta: 'Open flight control',
      models: 'How we compute',
    },
    log: { title: 'Build log', ok: 'success', problem: 'problem' },
  },
};
