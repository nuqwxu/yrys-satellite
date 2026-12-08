import { fmt, useT } from '../i18n';
import { isaPressure, isaTemperature, airAt } from '../sim/atmosphere';
import { fsplDb, loraAirtimeS, radioHorizonKm } from '../sim/radio';
import { HARDWARE_DOC, MODELS } from './modelsDoc';

/** Эталонные значения: ISO 2533 (атмосфера), формула Фрииса, калькулятор Semtech. */
function selfChecks(lang: 'ru' | 'en') {
  const ru = lang === 'ru';
  return [
    { what: ru ? 'Температура ISA на 11 км, K' : 'ISA temperature at 11 km, K', ref: 216.65, calc: isaTemperature(11000), d: 2 },
    { what: ru ? 'Давление ISA на 11 км, гПа' : 'ISA pressure at 11 km, hPa', ref: 226.32, calc: isaPressure(11000) / 100, d: 2 },
    { what: ru ? 'Давление ISA на 20 км, гПа' : 'ISA pressure at 20 km, hPa', ref: 54.75, calc: isaPressure(20000) / 100, d: 2 },
    { what: ru ? 'Давление ISA на 32 км, гПа' : 'ISA pressure at 32 km, hPa', ref: 8.68, calc: isaPressure(32000) / 100, d: 2 },
    { what: ru ? 'Плотность воздуха у моря, кг/м³' : 'Sea-level air density, kg/m³', ref: 1.225, calc: airAt(0, 0, 15, 50).density, d: 3 },
    { what: ru ? 'FSPL: 100 км, 433 МГц, дБ' : 'FSPL: 100 km, 433 MHz, dB', ref: 125.17, calc: fsplDb(100, 433), d: 2 },
    { what: ru ? 'Радиогоризонт с 10 км, км' : 'Radio horizon from 10 km, km', ref: 417.8, calc: radioHorizonKm(10000, 2), d: 1 },
    { what: ru ? 'Время пакета LoRa 64 байта, SF9, мс' : 'LoRa airtime, 64 bytes, SF9, ms', ref: 390.1, calc: loraAirtimeS(64, 9) * 1000, d: 1 },
  ];
}

export function ModelsPage() {
  const { t, lang } = useT();
  return (
    <div className="page models">
      <section className="panel wide">
        <h2>{t('mod.title')}</h2>
        <p className="lead">{t('mod.intro')}</p>
        <div className="honest">
          <h3>{t('mod.honest')}</h3>
          <ul>
            <li className="best">{t('mod.honest.best')}</li>
            <li className="worst">{t('mod.honest.worst')}</li>
            <li>{t('mod.honest.also')}</li>
          </ul>
        </div>
        <div className="model-list">
          {MODELS[lang].map((m) => (
            <article className="model" key={m.title}>
              <h3>{m.title}{m.grade && <em className={m.grade}>{t(`mod.${m.grade}`)}</em>}</h3>
              <p className="model-plain">{m.plain}</p>
              <p className="model-error">{t('mod.error')}: {m.error}</p>
              <details className="more">
                <summary>{t('mod.show')}</summary>
                <div className="formula">{m.formula.map((f) => <div key={f}>{f}</div>)}</div>
                <p className="model-assume"><b>{t('mod.assume')}.</b> {m.assume}</p>
              </details>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>{t('mod.hardware')}</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('mod.hw.part')}</th><th>{t('mod.hw.role')}</th><th>{t('mod.hw.range')}</th><th>{t('mod.hw.acc')}</th></tr></thead>
            <tbody>
              {HARDWARE_DOC[lang].map((h) => (
                <tr key={h.part}><td><b>{h.part}</b></td><td>{h.role}</td><td>{h.range}</td><td>{h.acc}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">{t('mod.hw.note')}</p>
      </section>

      <section className="panel">
        <h2>{t('mod.check')}</h2>
        <p className="muted">{t('mod.checkNote')}</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('mod.c.what')}</th><th className="num">{t('mod.c.ref')}</th><th className="num">{t('mod.c.calc')}</th><th>{t('mod.c.ok')}</th></tr></thead>
            <tbody>
              {selfChecks(lang).map((c) => {
                const ok = Math.abs(c.calc - c.ref) / Math.abs(c.ref) < 0.005;
                return (
                  <tr key={c.what}>
                    <td>{c.what}</td><td className="num">{fmt(c.ref, c.d, lang)}</td><td className="num">{fmt(c.calc, c.d, lang)}</td>
                    <td className={ok ? 'ok-text' : 'bad-text'}>{ok ? '✓' : '✕'} {fmt(((c.calc - c.ref) / c.ref) * 100, 2, lang)} %</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
