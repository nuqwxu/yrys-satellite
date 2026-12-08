import { useMemo } from 'react';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtDur, useT, type Key } from '../i18n';
import { flightFacts } from '../lib/flightFacts';
import { BALLOON_PRESETS, DEFAULT_CONFIG, LIMITS, type MissionConfig } from '../sim/config';

type NumKey = { [K in keyof MissionConfig]: MissionConfig[K] extends number ? K : never }[keyof MissionConfig];

export function SettingsPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { cfg, prediction: p, engine } = sim;
  const locked = engine.phase !== 'prelaunch';
  // температура на 11 км берётся из того же прогона симуляции, что и на странице «О проекте»
  const tropo = useMemo(() => flightFacts(cfg)?.at(11) ?? null, [cfg]);

  /** Поле настройки. note — заметка команды на полях: почему значение такое. */
  const field = (key: NumKey, unit: string, slider = true, note?: Key, vars?: Record<string, string>) => {
    const [min, max, step] = LIMITS[key];
    const set = (raw: string) => {
      const v = Number(raw);
      if (raw === '' || !Number.isFinite(v)) return;
      sim.updateConfig({ [key]: Math.min(max, Math.max(min, v)) } as Partial<MissionConfig>);
    };
    return (
      <label className="field" key={key}>
        <span>{t(`set.${key}` as Key)}</span>
        <div className="field-in">
          {slider && (
            <input type="range" min={min} max={max} step={step} value={cfg[key]} disabled={locked}
              onChange={(e) => set(e.target.value)} aria-label={t(`set.${key}` as Key)} />
          )}
          <input type="number" min={min} max={max} step={step} value={cfg[key]} disabled={locked}
            onChange={(e) => set(e.target.value)} />
          <em>{unit}</em>
        </div>
        {note && <small className="team-note">{t(note, vars)}</small>}
      </label>
    );
  };

  const hi = (text: string) => text.split(/\[\[(.+?)\]\]/g).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));

  return (
    <div className="page settings">
      {/* главный результат вкладки: одно предложение, которое меняется вместе с ползунками */}
      <section className="panel wide forecast" aria-live="polite">
        <h2>{t('set.forecast')}</h2>
        {p.canFly ? (
          <>
            <p className="forecast-say">
              {hi(t('set.f.sentence', { alt: fmt(p.burstAltitude / 1000, 1, lang), drift: fmt(p.driftKm, 0, lang), time: fmtDur(p.flightTimeS, lang) }))}
            </p>
            <p className="forecast-more">
              {t('set.f.more', { asc: fmt(p.ascentRate0, 1, lang), land: fmt(p.landingSpeed, 1, lang), lift: fmt(p.freeLiftG, 0, lang) })}
            </p>
          </>
        ) : (
          <p className="forecast-say bad">{t('ctl.cantFly')}</p>
        )}
      </section>
      {locked && <div className="alert warn wide">! {t('set.locked')}</div>}

      <section className="panel">
        <h2>{t('set.site')}</h2>
        {field('launchLat', '°', false)}
        {field('launchLon', '°', false)}
        {field('groundElevation', t('u.m'))}
        {field('groundTempC', '°C')}
        {field('groundRH', '%', true, 'note.humidity')}
        {field('windGround', t('u.ms'))}
        {field('windJet', t('u.ms'), true, 'note.wind')}
        {field('windDirDeg', '°')}
      </section>

      <section className="panel">
        <h2>{t('set.balloon')}</h2>
        <label className="field">
          <span>{t('set.balloonType')}</span>
          <div className="field-in">
            <select
              value={cfg.balloonMassG} disabled={locked}
              onChange={(e) => {
                const preset = BALLOON_PRESETS.find((b) => b.massG === Number(e.target.value))!;
                sim.updateConfig({ balloonMassG: preset.massG, burstDiameterM: preset.burstDiameterM });
              }}
            >
              {BALLOON_PRESETS.map((b) => (
                <option key={b.massG} value={b.massG}>
                  {t('set.balloonOpt', { m: b.massG, d: fmt(b.burstDiameterM, 2, lang) })}
                </option>
              ))}
            </select>
          </div>
        </label>
        {field('heliumM3', t('u.m3'), true, 'note.helium')}

        <h2 className="sub">{t('set.q.cargo')}</h2>
        {field('payloadMassG', t('u.g'))}
        {field('parachuteDiameterM', t('u.m'), true, 'note.chute')}
        {field('insulationMm', t('u.mm'), true, tropo ? 'note.insulation' : undefined, { t: tropo ? fmt(tropo.tAir, 0, lang) : '' })}
        {field('batteryMah', t('u.mah'))}
      </section>

      <section className="panel">
        <h2>{t('set.electronics')}</h2>
        {field('telemetryIntervalS', t('u.s'), true, 'note.interval')}
        {field('txPowerDbm', t('u.dbm'))}
        <label className="field">
          <span>{t('set.spreadingFactor')}</span>
          <div className="field-in">
            <select value={cfg.spreadingFactor} disabled={locked}
              onChange={(e) => sim.updateConfig({ spreadingFactor: Number(e.target.value) as MissionConfig['spreadingFactor'] })}>
              {[7, 8, 9, 10, 11, 12].map((sf) => <option key={sf} value={sf}>SF{sf}</option>)}
            </select>
          </div>
          <small className="team-note">{t('note.sf')}</small>
        </label>

        <h2 className="sub">{t('set.q.which')}</h2>
        {field('seed', '', false)}
        <p className="muted">{t('set.seed.d')}</p>
        <button className="btn ghost" disabled={locked} onClick={() => sim.updateConfig(DEFAULT_CONFIG)}>{t('set.defaults')}</button>
      </section>
    </div>
  );
}
