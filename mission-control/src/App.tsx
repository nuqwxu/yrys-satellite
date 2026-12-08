import { useEffect, useMemo, useState } from 'react';
import { FlightPage } from './components/FlightPage';
import { LivePage } from './components/LivePage';
import { ModelsPage } from './components/ModelsPage';
import { ReportPage } from './components/ReportPage';
import { SettingsPage } from './components/SettingsPage';
import { SystemsPage } from './components/SystemsPage';
import { SPEEDS, useSimulation } from './hooks/useSimulation';
import { fmtTime, LangContext, makeT, type Key, type Lang } from './i18n';
import type { Phase } from './sim/flight';

const TABS = ['flight', 'systems', 'settings', 'models', 'report', 'live'] as const;
type Tab = (typeof TABS)[number];
const PHASES: Phase[] = ['prelaunch', 'ascent', 'descent', 'landed'];

export function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('yrys.lang') === 'en' ? 'en' : 'ru'));
  const [tab, setTab] = useState<Tab>('flight');
  const sim = useSimulation();
  const ctx = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  const { t } = ctx;
  const { engine, running } = sim;
  const phase = engine.phase;
  const phaseIdx = PHASES.indexOf(phase);

  useEffect(() => {
    localStorage.setItem('yrys.lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const faultCount = Object.values(engine.faults).filter(Boolean).length;

  return (
    <LangContext.Provider value={ctx}>
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
            <circle cx="16" cy="10" r="8" fill="none" stroke="#338ced" strokeWidth="2" />
            <path d="M16 18v5" stroke="#8c9bb0" strokeWidth="1.5" />
            <rect x="12" y="23" width="8" height="7" rx="1" fill="#e76624" />
          </svg>
          <div>
            <h1>{t('app.title')}</h1>
            <p>{t('app.subtitle')}</p>
          </div>
        </div>
        <div className="sim-banner" role="note">
          <span className="badge sim">⚠ {t('sim.badge')}</span>
          <span>{t('sim.note')}</span>
        </div>
        <button className="btn ghost lang" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} aria-label="Language / Язык">
          {t('lang.switch')}
        </button>
      </header>

      <div className="controls">
        <div className="ctl-buttons">
          {running ? (
            <button className="btn primary" onClick={sim.pause}>❚❚ {t('ctl.pause')}</button>
          ) : (
            <button className="btn primary" onClick={sim.start} disabled={engine.finished || !sim.prediction.canFly}>
              ▶ {phase === 'prelaunch' ? t('ctl.start') : t('ctl.resume')}
            </button>
          )}
          <button className="btn" onClick={sim.reset}>↺ {t('ctl.reset')}</button>
          <button className="btn ghost" onClick={sim.finish} disabled={engine.finished || !sim.prediction.canFly}>⏭ {t('ctl.finish')}</button>
        </div>

        <div className="clock">
          <span>{t('ctl.time')}</span>
          <b>T+{fmtTime(engine.t)}</b>
        </div>

        <ol className="phases" aria-label={t(`phase.${phase}` as Key)}>
          {PHASES.map((p, i) => (
            <li key={p} className={i < phaseIdx ? 'done' : i === phaseIdx ? 'now' : ''}>
              <i>{i < phaseIdx ? '✓' : i + 1}</i>
              <span>{t(`phase.short.${p}` as Key)}</span>
            </li>
          ))}
        </ol>

        <div className="speed">
          <span>{t('ctl.speed')}</span>
          <div className="seg">
            {SPEEDS.map((s) => (
              <button key={s} className={sim.speed === s ? 'on' : ''} onClick={() => sim.setSpeed(s)}>×{s}</button>
            ))}
          </div>
        </div>
      </div>
      {!sim.prediction.canFly && <div className="alert bad strip">✕ {t('ctl.cantFly')}</div>}

      <nav className="tabs" role="tablist">
        {TABS.map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {t(`tab.${id}` as Key)}
            {id === 'systems' && faultCount > 0 && <span className="pill">{faultCount}</span>}
          </button>
        ))}
      </nav>

      <main>
        {tab === 'flight' && <FlightPage sim={sim} />}
        {tab === 'systems' && <SystemsPage sim={sim} />}
        {tab === 'settings' && <SettingsPage sim={sim} />}
        {tab === 'models' && <ModelsPage />}
        {tab === 'report' && <ReportPage sim={sim} />}
        {tab === 'live' && <LivePage />}
      </main>
    </LangContext.Provider>
  );
}
