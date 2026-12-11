import { memo, useState, type CSSProperties } from 'react';
import { PLANETS, TAB_PLANET } from '../content/planets';
import { FLIGHT_GROUP, SECTION_WHEN, type Tab, type When } from '../content/sections';
import { useT, type Key } from '../i18n';
import { PlanetBall } from './PlanetBall';

const FILTERS: (When | 'all')[] = ['all', 'before', 'during', 'after'];

/**
 * «Разделы полёта»: слева фильтр «когда нужен раздел», справа карточки с планетами.
 * Это единственный путь к системам, настройкам, отчёту, истории и приёмнику — в шапке их нет.
 */
export const ChooseSection = memo(function ChooseSection({ tab, id }: { tab: Tab; id?: string }) {
  const { t, lang } = useT();
  const [when, setWhen] = useState<When | 'all'>('all');
  const shown = FLIGHT_GROUP.filter((s) => when === 'all' || SECTION_WHEN[s] === when);

  return (
    <section className="choose" id={id} aria-labelledby="choose-title">
      <aside className="choose-side">
        <h2 id="choose-title" className="choose-title">{t('choose.title')}</h2>
        <p className="choose-lead">{t('choose.lead')}</p>
        <p className="choose-label">{t('choose.filter')}</p>
        <ul className="choose-filters">
          {FILTERS.map((f) => (
            <li key={f}>
              <button className={when === f ? 'on' : ''} aria-pressed={when === f} onClick={() => setWhen(f)}>
                {t(`choose.${f}` as Key)}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <ul className="choose-grid">
        {shown.map((s) => {
          const pid = TAB_PLANET[s];
          const th = PLANETS[pid].theme;
          const here = s === tab;
          return (
            <li key={s}>
              <a
                className={`pcard ${here ? 'is-here' : ''}`} href={`#${s}`} aria-current={here ? 'page' : undefined}
                style={{ '--c-top': th.top, '--c-deep': th.deep } as CSSProperties}
              >
                <PlanetBall planet={pid} diameter={pid === 'saturn' ? 70 : 128} className="pcard-ball" />
                <span className="pcard-name">{t(`hero.${s}.title` as Key)}</span>
                <span className="pcard-sub">{here ? t('choose.here') : PLANETS[pid][lang].name}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
