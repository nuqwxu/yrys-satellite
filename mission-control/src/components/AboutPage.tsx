import { Fragment, useMemo, type ReactNode } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { ABOUT } from '../content/about';
import type { Sim } from '../hooks/useSimulation';
import { fmt, useT } from '../i18n';
import { flightFacts } from '../lib/flightFacts';
import { Ascent } from './about/Ascent';
import { BuildLog } from './about/BuildLog';
import { Exploded } from './about/Exploded';
import { HeroSat } from './Lazy';

/** Текст с выделениями: [[слова]] в двойных скобках становятся акцентными. */
function rich(text: string): ReactNode {
  return text.split(/\[\[(.+?)\]\]/g).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>));
}

/**
 * «О проекте» — история полёта сверху вниз: Земля → зачем летим → подъём → что внутри (→ журнал сборки, когда появятся записи).
 * Все тексты лежат в src/content/about.ts, цифры приходят из прогона симуляции (src/lib/flightFacts.ts).
 */
export function AboutPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const c = ABOUT[lang];
  const facts = useMemo(() => flightFacts(sim.cfg), [sim.cfg]);
  const alt = facts ? fmt(facts.burstKm, 0, lang) : '—';
  const launch = () => { if (sim.engine.phase === 'prelaunch' && sim.prediction.canFly) sim.start(); };

  return (
    <div className="page about">
      <section className="about-earth wrap">
        <div className="earth-copy">
          <h1 className="earth-phrase rise">{rich(c.earth.phrase.replace('{alt}', alt))}</h1>
          <p className="earth-note rise" style={{ animationDelay: '0.18s' }}>{c.earth.note}</p>
          <a className="btn primary big rise" style={{ animationDelay: '0.3s' }} href="#flight" onClick={launch}>
            {c.earth.cta}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        </div>
        <div className="earth-art"><HeroSat engineRef={sim.engineRef} /></div>
        <p className="earth-hint">{c.earth.hint}<ArrowDown size={16} aria-hidden="true" /></p>
      </section>

      <section className="about-why wrap">
        <p>{rich(c.why.text)}</p>
      </section>

      {facts && <Ascent c={c.ascent} facts={facts} lang={lang} km={t('u.km')} />}

      <section className="about-inside wrap">
        <h2 className="sec-title">{c.inside.title}</h2>
        <p className="sec-lead">{c.inside.lead}</p>
        <Exploded c={c.inside} />
        <p className="muted">{c.inside.note}</p>
      </section>

      <BuildLog c={c.log} lang={lang} />
    </div>
  );
}
