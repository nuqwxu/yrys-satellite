import { Fragment, useMemo, useRef, type ReactNode } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { ABOUT } from '../content/about';
import { PHOTOS, photoUrl } from '../content/photos';
import type { Sim } from '../hooks/useSimulation';
import { fmt, fmtTime, useT } from '../i18n';
import { flightFacts } from '../lib/flightFacts';
import { intent } from '../lib/intent';
import { reducedMotion } from '../lib/motion';
import { Ascent } from './about/Ascent';
import { BuildLog } from './about/BuildLog';
import { Exploded } from './about/Exploded';
import { StatCount } from './about/StatCount';
import { HeroSat } from './Lazy';

/** Текст с выделениями: [[слова]] в двойных скобках становятся акцентными. */
function rich(text: string): ReactNode {
  // после косой черты ставим «склейку», чтобы «м/с» не разрывалось между строками
  return text.replace(/\/(?=\S)/g, '/⁠').split(/\[\[(.+?)\]\]/g).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>));
}

const scrollTo = (el: Element | null) => el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });

/**
 * «О проекте» — история полёта сверху вниз, экран за экраном:
 * первый экран → крупные цифры миссии → зачем летим → подъём → что внутри (→ фото, журнал сборки, когда появятся) → возвращение.
 * Все тексты лежат в src/content/about.ts, фото — в src/content/photos.ts, цифры приходят из прогона симуляции (src/lib/flightFacts.ts).
 */
export function AboutPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const c = ABOUT[lang];
  const facts = useMemo(() => flightFacts(sim.cfg), [sim.cfg]);
  const alt = facts ? fmt(facts.burstKm, 0, lang) : '—';
  const stats = useRef<HTMLElement>(null);
  const inside = useRef<HTMLElement>(null);
  // кнопка не запускает полёт сама: она ведёт к плашке «Готовность к запуску» на вкладке «Полёт»
  const toBrief = () => { intent.showBrief = true; };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => (k === 'alt' ? alt : k === 'land' && facts ? fmt(facts.landingSpeed, 1, lang) : '—'));
  const partCount = Object.keys(c.inside.parts).length;
  const hero = PHOTOS.hero.src ? PHOTOS.hero : null;
  const insidePhoto = PHOTOS.inside.src ? PHOTOS.inside : null;
  const gallery = PHOTOS.gallery.filter((p) => p.src).slice(0, 3);

  return (
    <div className="page about">
      <section className={`about-hero ${hero ? 'has-photo' : ''}`}>
        {hero ? (
          <img className="hero-photo" src={photoUrl(hero)} alt={hero[lang]} fetchPriority="high" />
        ) : (
          <div className="hero-art"><HeroSat engineRef={sim.engineRef} /></div>
        )}
        <div className="hero-copy wrap">
          <p className="eyebrow rise">{c.earth.eyebrow}</p>
          <h1 className="display rise" style={{ animationDelay: '0.08s' }}>{rich(fill(c.earth.phrase))}</h1>
          <p className="hero-note rise" style={{ animationDelay: '0.2s' }}>{c.earth.note}</p>
          <div className="hero-cta rise" style={{ animationDelay: '0.32s' }}>
            <a className="btn primary big" href="#flight" onClick={toBrief}>
              {c.earth.cta}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <button className="btn big" onClick={() => scrollTo(inside.current)}>{c.earth.more}</button>
          </div>
        </div>
        <button className="scroll-cue" onClick={() => scrollTo(stats.current)}>
          <span>{c.earth.hint}</span>
          <ArrowDown size={16} aria-hidden="true" />
        </button>
      </section>

      {facts && (
        <section ref={stats} className="about-stats wrap" aria-label={c.earth.eyebrow}>
          <dl>
            <div className="reveal">
              <dd><StatCount value={facts.burstKm} format={(v) => fmt(v, 0, lang)} /><small>{t('u.km')}</small></dd>
              <dt>{c.stats.alt}</dt>
            </div>
            <div className="reveal">
              <dd><StatCount value={facts.flightTimeS} format={(v) => fmtTime(v).slice(0, 5)} /><small>{lang === 'ru' ? 'ч:мин' : 'h:min'}</small></dd>
              <dt>{c.stats.time}</dt>
            </div>
            <div className="reveal">
              <dd><StatCount value={facts.ascentRate} format={(v) => fmt(v, 1, lang)} /><small>{t('u.ms')}</small></dd>
              <dt>{c.stats.rate}</dt>
            </div>
            <div className="reveal">
              <dd><StatCount value={partCount} format={(v) => fmt(Math.round(v), 0, lang)} /></dd>
              <dt>{c.stats.parts}</dt>
            </div>
          </dl>
          <p className="stats-note reveal">{c.stats.note}</p>
        </section>
      )}

      <section className="about-why wrap">
        <p className="eyebrow reveal">{c.why.eyebrow}</p>
        <p className="statement reveal">{rich(c.why.text)}</p>
      </section>

      {facts && <Ascent c={c.ascent} facts={facts} lang={lang} km={t('u.km')} />}

      <section ref={inside} className="about-inside wrap">
        <header className="sec-head">
          <p className="eyebrow reveal">{c.inside.eyebrow}</p>
          <h2 className="sec-title reveal">{c.inside.title}</h2>
          <p className="sec-lead reveal">{c.inside.lead}</p>
        </header>
        {insidePhoto && (
          <figure className="photo wide reveal">
            <img src={photoUrl(insidePhoto)} alt={insidePhoto[lang]} loading="lazy" decoding="async" />
            <figcaption>{insidePhoto[lang]}</figcaption>
          </figure>
        )}
        <div className="reveal"><Exploded c={c.inside} /></div>
        <p className="muted fine">{c.inside.note}</p>
      </section>

      {gallery.length > 0 && (
        <section className="about-gallery wrap">
          {gallery.map((p) => (
            <figure key={p.src} className="photo reveal">
              <img src={photoUrl(p)} alt={p[lang]} loading="lazy" decoding="async" />
              <figcaption>{p[lang]}</figcaption>
            </figure>
          ))}
        </section>
      )}

      <BuildLog c={c.log} lang={lang} />

      <section className="about-landing wrap">
        <p className="eyebrow reveal">{c.landing.eyebrow}</p>
        <p className="statement reveal">{rich(fill(c.landing.text))}</p>
        <div className="hero-cta reveal">
          <a className="btn primary big" href="#flight" onClick={toBrief}>
            {c.landing.cta}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a className="btn big" href="#models">{c.landing.models}</a>
        </div>
      </section>
    </div>
  );
}
