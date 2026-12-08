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
import { ErrorBoundary } from './components/ErrorBoundary';
import { readStored, writeStored } from './lib/storage';

const TABS = ['flight', 'systems', 'settings', 'models', 'report', 'live'] as const;
type Tab = (typeof TABS)[number];
const PHASES: Phase[] = ['prelaunch', 'ascent', 'descent', 'landed'];

export function App() {
  const [lang, setLang] = useState<Lang>(() => (readStored('yrys.lang') === 'en' ? 'en' : 'ru'));
  const [tab, setTab] = useState<Tab>('flight');
  const sim = useSimulation();
  const ctx = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  const { t } = ctx;
  const { engine, running } = sim;
  const phase = engine.phase;
  const phaseIdx = PHASES.indexOf(phase);

  useEffect(() => {
    writeStored('yrys.lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const faultCount = Object.values(engine.faults).filter(Boolean).length;

  return (
    <LangContext.Provider value={ctx}>
      <header className="nav">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
            <circle cx="16" cy="11" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M16 19.5v4" stroke="currentColor" strokeWidth="1.5" />
            <rect x="12.5" y="23.5" width="7" height="6.5" rx="1.5" fill="currentColor" />
          </svg>
          <h1>{t('app.title')}</h1>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((id) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {t(`tab.${id}` as Key)}
              {id === 'systems' && faultCount > 0 && <span className="pill">{faultCount}</span>}
            </button>
          ))}
        </nav>
        <div className="nav-right">
          <span className="badge sim" title={t('sim.note')}>{t('sim.badge')}</span>
          <button className="btn ghost lang" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} aria-label="Language / Язык">
            {t('lang.switch')}
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="clock">
          <span>{t(`phase.${phase}` as Key)}</span>
          <b>T+{fmtTime(engine.t)}</b>
        </div>

        <ol className="phases" aria-label={t(`phase.${phase}` as Key)}>
          {PHASES.map((p, i) => (
            <li key={p} className={i < phaseIdx ? 'done' : i === phaseIdx ? 'now' : ''}>
              <i aria-hidden="true" />
              <span>{t(`phase.short.${p}` as Key)}</span>
            </li>
          ))}
        </ol>

        <div className="hero-actions">
          <div className="seg" role="group" aria-label={t('ctl.speed')}>
            {SPEEDS.map((s) => (
              <button key={s} className={sim.speed === s ? 'on' : ''} onClick={() => sim.setSpeed(s)}>×{s}</button>
            ))}
          </div>
          <button className="btn ghost" onClick={sim.finish} disabled={engine.finished || !sim.prediction.canFly}>{t('ctl.finish')}</button>
          <button className="btn" onClick={sim.reset}>{t('ctl.reset')}</button>
          {running ? (
            <button className="btn primary" onClick={sim.pause}>{t('ctl.pause')}</button>
          ) : (
            <button className="btn primary" onClick={sim.start} disabled={engine.finished || !sim.prediction.canFly}>
              {phase === 'prelaunch' ? t('ctl.start') : t('ctl.resume')}
            </button>
          )}
        </div>
      </section>
      <p className="sim-banner" role="note">{t('sim.note')}.</p>
      {!sim.prediction.canFly && <div className="alert bad strip">✕ {t('ctl.cantFly')}</div>}

      <main>
        <ErrorBoundary key={tab}>
        {tab === 'flight' && <FlightPage sim={sim} />}
        {tab === 'systems' && <SystemsPage sim={sim} />}
        {tab === 'settings' && <SettingsPage sim={sim} />}
        {tab === 'models' && <ModelsPage />}
        {tab === 'report' && <ReportPage sim={sim} />}
        {tab === 'live' && <LivePage />}
        </ErrorBoundary>
      </main>
    </LangContext.Provider>
  );
}
