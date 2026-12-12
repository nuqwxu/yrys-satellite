import { memo, useState, type CSSProperties } from 'react';
import { ArrowRight } from 'lucide-react';
import { PLANETS, TAB_PLANET } from '../content/planets';
import { FLIGHT_GROUP, SECTION_WHEN, type Tab, type When } from '../content/sections';
import { useT, type Key } from '../i18n';
import { PlanetBall } from './PlanetBall';

const FILTERS: (When | 'all')[] = ['all', 'before', 'during', 'after'];

/**
 * «Разделы полёта»: оглавление. В строке — название раздела, что в нём есть и когда он нужен.
 * Сверху фильтр «когда нужен раздел». Отсюда открываются системы, настройки, отчёт, история и приёмник.
 */
export const ChooseSection = memo(function ChooseSection({ tab, id }: { tab: Tab; id?: string }) {
  const { t } = useT();
  const [when, setWhen] = useState<When | 'all'>('all');
  const shown = FLIGHT_GROUP.filter((s) => when === 'all' || SECTION_WHEN[s] === when);

  return (
    <section className="choose" id={id} aria-labelledby="choose-title">
      <header className="choose-head">
        <h2 id="choose-title" className="choose-title">{t('choose.title')}</h2>
        <p className="choose-lead">{t('choose.lead')}</p>
        <div className="choose-filters" role="group" aria-label={t('choose.filter')}>
          {FILTERS.map((f) => (
            <button key={f} className={when === f ? 'on' : ''} aria-pressed={when === f} onClick={() => setWhen(f)}>
              {t(`choose.${f}` as Key)}
            </button>
          ))}
        </div>
      </header>
      <ul className="toc">
        {shown.map((s) => {
          const pid = TAB_PLANET[s];
          const here = s === tab;
          const { top, mid, accent } = PLANETS[pid].theme; // при наведении строка красится в цвет своей планеты
          return (
            <li key={s} style={{ '--row-a': top, '--row-b': mid, '--row-name': accent } as CSSProperties}>
              <a className={`toc-row ${here ? 'is-here' : ''}`} href={`#${s}`} aria-current={here ? 'page' : undefined}>
                <span className="toc-ball"><PlanetBall planet={pid} diameter={pid === 'saturn' ? 34 : 56} /></span>
                <span className="toc-name">{t(`hero.${s}.title` as Key)}</span>
                <span className="toc-text">{t(`hero.${s}.text` as Key)}</span>
                <span className="toc-when">{here ? t('choose.here') : t(`choose.${SECTION_WHEN[s]}` as Key)}</span>
                <ArrowRight size={22} aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
