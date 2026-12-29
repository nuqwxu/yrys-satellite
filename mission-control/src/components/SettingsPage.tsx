import type { Sim } from '../hooks/useSimulation';
import { fmt, useT, type Key } from '../i18n';
import { BALLOON_PRESETS, DEFAULT_CONFIG, LIMITS, type MissionConfig } from '../sim/config';
import { ForecastPanel } from './settings/ForecastPanel';

type NumKey = { [K in keyof MissionConfig]: MissionConfig[K] extends number ? K : never }[keyof MissionConfig];

export function SettingsPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { cfg, engine } = sim;
  const locked = engine.phase !== 'prelaunch';

  /** Поле настройки. note — заметка команды на полях: почему значение такое. */
  const field = (key: NumKey, unit: string, slider = true, note?: Key) => {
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
        {note && <small className="team-note">{t(note)}</small>}
      </label>
    );
  };

  return (
    <div className="page settings">
      <div className="set-form">
        {locked && (
          <div className="set-lock wide">
            <p>{t('set.locked')}</p>
            <button className="btn" onClick={sim.reset}>{t('ctl.reset')}</button>
          </div>
        )}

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
          {field('insulationMm', t('u.mm'), true, 'note.insulation')}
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
        </section>

        <section className="panel">
          <h2>{t('set.q.which')}</h2>
          {field('seed', '', false)}
          <p className="muted">{t('set.seed.d')}</p>
          <button className="btn ghost" disabled={locked} onClick={() => sim.updateConfig(DEFAULT_CONFIG)}>{t('set.defaults')}</button>
        </section>
      </div>

      <ForecastPanel sim={sim} />
    </div>
  );
}
