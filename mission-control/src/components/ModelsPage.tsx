import { workPages } from '../content/workPages';
import { fmt, useT } from '../i18n';
import { isaPressure, isaTemperature, airAt } from '../sim/atmosphere';
import { fsplDb, loraAirtimeS, radioHorizonKm } from '../sim/radio';
import { HARDWARE_DOC, MODELS, OTHER_ERRORS, PERCENT_ERRORS } from './modelsDoc';
import './pages/models.css';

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
  const copy = workPages[lang];
  const maxError = Math.max(...PERCENT_ERRORS.map(({ limit }) => limit));
  return (
    <div className="page models-work">
      <section className="model-confidence" aria-labelledby="model-confidence-title">
        <p className="model-source">{t('sim.badge')}</p>
        <h2 id="model-confidence-title">{copy.confidence}</h2>
        <div className="model-confidence-layout">
          <figure className="model-percent">
            <figcaption><b>{copy.trust}.</b> {copy.trustText}</figcaption>
            <div className="model-scale" aria-hidden="true"><span>−{maxError} %</span><span>0</span><span>+{maxError} %</span></div>
            <ul>
              {PERCENT_ERRORS.map((error) => (
                <li key={error.en}>
                  <button type="button" aria-controls={`model-${error.model}`}
                    onClick={() => document.getElementById(`model-${error.model}`)?.focus()}>
                    <span>{error[lang]}</span>
                    <span className="model-range" aria-hidden="true"><i style={{ width: `${error.limit / maxError * 100}%` }} /></span>
                    <strong>±{error.limit} %</strong>
                  </button>
                </li>
              ))}
            </ul>
          </figure>
          <div className="model-other">
            <h3>{copy.otherErrors}</h3>
            <dl>
              {OTHER_ERRORS[lang].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <p><b>{copy.limits}.</b> {copy.limitsText}</p>
          </div>
        </div>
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

      <section className="model-reference">
        <h2>{t('mod.title')}</h2>
        <div className="model-list">
          {MODELS[lang].map((m) => (
            <article className="model-entry" key={m.id}>
              <header>
                <h3 id={`model-${m.id}`} tabIndex={-1}>{m.title}{m.grade && <em className={m.grade}>{t(`mod.${m.grade}`)}</em>}</h3>
                <p className="model-error"><b>{t('mod.error')}.</b> {m.error}</p>
              </header>
              <div>
                <p className="model-plain">{m.plain}</p>
                <details className="more">
                  <summary>{t('mod.show')}</summary>
                  <div className="formula">{m.formula.map((f) => <div key={f}>{f}</div>)}</div>
                  <p className="model-assume"><b>{t('mod.assume')}.</b> {m.assume}</p>
                </details>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>{t('mod.hardware')}</h2>
        <div className="model-hardware">
          {HARDWARE_DOC[lang].map((h) => (
            <section key={h.part}>
              <h3>{h.part}</h3>
              <p>{h.role}</p>
              <dl>
                <div><dt>{t('mod.hw.range')}</dt><dd>{h.range}</dd></div>
                <div><dt>{t('mod.hw.acc')}</dt><dd>{h.acc}</dd></div>
              </dl>
            </section>
          ))}
        </div>
        <p className="muted">{t('mod.hw.note')}</p>
      </section>
    </div>
  );
}
