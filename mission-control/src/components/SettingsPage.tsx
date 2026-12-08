import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT, type Key } from '../i18n';
import { BALLOON_PRESETS, DEFAULT_CONFIG, LIMITS, type MissionConfig } from '../sim/config';

type NumKey = { [K in keyof MissionConfig]: MissionConfig[K] extends number ? K : never }[keyof MissionConfig];

export function SettingsPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const { cfg, prediction: p, engine } = sim;
  const locked = engine.phase !== 'prelaunch';

  const field = (key: NumKey, unit: string, slider = true) => {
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
      </label>
    );
  };

  return (
    <div className="page settings">
      {locked && <div className="alert warn wide">! {t('set.locked')}</div>}
      <section className="panel">
        <h2>{t('set.site')}</h2>
        {field('launchLat', '°', false)}
        {field('launchLon', '°', false)}
        {field('groundElevation', t('u.m'))}
        {field('groundTempC', '°C')}
        {field('groundRH', '%')}
        {field('windGround', t('u.ms'))}
        {field('windJet', t('u.ms'))}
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
        {field('heliumM3', t('u.m3'))}
        {field('payloadMassG', t('u.g'))}
        {field('parachuteDiameterM', t('u.m'))}
        {field('insulationMm', t('u.mm'))}

        <h2 className="sub">{t('set.electronics')}</h2>
        {field('batteryMah', t('u.mah'))}
        {field('telemetryIntervalS', t('u.s'))}
        {field('txPowerDbm', t('u.dbm'))}
        <label className="field">
          <span>{t('set.spreadingFactor')}</span>
          <div className="field-in">
            <select value={cfg.spreadingFactor} disabled={locked}
              onChange={(e) => sim.updateConfig({ spreadingFactor: Number(e.target.value) as MissionConfig['spreadingFactor'] })}>
              {[7, 8, 9, 10, 11, 12].map((sf) => <option key={sf} value={sf}>SF{sf}</option>)}
            </select>
          </div>
        </label>
        {field('seed', '', false)}
        <p className="muted">{t('set.seed')}: {t('set.seed.d')}</p>
        <button className="btn ghost" disabled={locked} onClick={() => sim.updateConfig(DEFAULT_CONFIG)}>{t('set.defaults')}</button>
      </section>

      <section className="panel forecast">
        <h2>{t('set.forecast')}</h2>
        {!p.canFly && <div className="alert bad">✕ {t('ctl.cantFly')}</div>}
        <div className="kv-grid one">
          <div className="kv"><span>{t('set.f.freeLift')}</span><b>{fmt(p.freeLiftG, 0, lang)} {t('u.g')}</b></div>
          <div className="kv"><span>{t('set.f.ascent')}</span><b>{p.canFly ? fmt(p.ascentRate0, 1, lang) : '—'} {t('u.ms')}</b></div>
          <div className="kv"><span>{t('set.f.burst')}</span><b>{p.canFly ? fmt(p.burstAltitude / 1000, 1, lang) : '—'} {t('u.km')}</b></div>
          <div className="kv"><span>{t('set.f.time')}</span><b>{p.canFly ? fmtTime(p.flightTimeS) : '—'}</b></div>
          <div className="kv"><span>{t('set.f.landing')}</span><b>{fmt(p.landingSpeed, 1, lang)} {t('u.ms')}</b></div>
          <div className="kv"><span>{t('set.f.drift')}</span><b>{p.canFly ? fmt(p.driftKm, 0, lang) : '—'} {t('u.km')}</b></div>
        </div>
        <p className="muted">{t('set.f.note')}</p>
      </section>
    </div>
  );
}
