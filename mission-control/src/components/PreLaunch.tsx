import { Play } from 'lucide-react';
import type { Sim } from '../hooks/useSimulation';
import { useT } from '../i18n';

/** Экран вкладки до запуска: вместо пустых графиков и таблиц из прочерков — что здесь появится и кнопка запуска. */
export function PreLaunch({ sim, text }: { sim: Sim; text: string }) {
  const { t } = useT();
  return (
    <section className="panel wide prelaunch">
      <h2>{t('pre.title')}</h2>
      <p>{text}</p>
      <button className="btn primary big" onClick={sim.start} disabled={!sim.prediction.canFly}>
        <Play size={20} aria-hidden="true" />
        {t('brief.launch')}
      </button>
      {!sim.prediction.canFly && <div className="alert bad">✕ {t('ctl.cantFly')}</div>}
    </section>
  );
}
