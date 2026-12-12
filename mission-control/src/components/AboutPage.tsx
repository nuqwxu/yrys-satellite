import { Fragment, useMemo, useRef, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { ABOUT } from '../content/about';
import { PHOTOS, photoUrl } from '../content/photos';
import type { Sim } from '../hooks/useSimulation';
import { fmt, useT } from '../i18n';
import { flightFacts } from '../lib/flightFacts';
import { Ascent } from './about/Ascent';
import { BuildLog } from './about/BuildLog';
import { Exploded } from './about/Exploded';
import { FlightProfile } from './about/FlightProfile';

/** Текст с выделениями: [[слова]] в двойных скобках становятся акцентными. */
function rich(text: string): ReactNode {
  // после косой черты ставим «склейку», чтобы «м/с» не разрывалось между строками
  return text.replace(/\/(?=\S)/g, '/⁠').split(/\[\[(.+?)\]\]/g).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>));
}

/** Главная фраза первого экрана «О проекте»: высота разрыва подставляется из прогона симуляции. */
export function AboutHeroText({ sim }: { sim: Sim }) {
  const { lang } = useT();
  const facts = useMemo(() => flightFacts(sim.cfg), [sim.cfg]);
  const alt = facts ? fmt(facts.burstKm, 0, lang) : '—';
  return <>{rich(ABOUT[lang].earth.phrase.replace('{alt}', alt))}</>;
}

/**
 * «О проекте» — история полёта сверху вниз, экран за экраном:
 * первый экран (общий PageHero, его рисует App.tsx; текст — AboutHeroText ниже) → крупные цифры миссии → зачем летим → подъём → что внутри (→ фото, журнал сборки, когда появятся) → возвращение.
 * Все тексты лежат в src/content/about.ts, фото — в src/content/photos.ts, цифры приходят из прогона симуляции (src/lib/flightFacts.ts).
 */
export function AboutPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const c = ABOUT[lang];
  const facts = useMemo(() => flightFacts(sim.cfg), [sim.cfg]);
  const alt = facts ? fmt(facts.burstKm, 0, lang) : '—';
  const inside = useRef<HTMLElement>(null);
  // кнопка не запускает полёт сама: она ведёт к плашке «Готовность к запуску» на вкладке «Полёт»
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => (k === 'alt' ? alt : k === 'land' && facts ? fmt(facts.landingSpeed, 1, lang) : '—'));
  const partCount = Object.keys(c.inside.parts).length;
  const hero = PHOTOS.hero.src ? PHOTOS.hero : null;
  const insidePhoto = PHOTOS.inside.src ? PHOTOS.inside : null;
  const gallery = PHOTOS.gallery.filter((p) => p.src).slice(0, 3);

  return (
    <div className="page about">
      {hero && (
        <figure className="photo wide wrap reveal">
          <img src={photoUrl(hero)} alt={hero[lang]} fetchPriority="high" />
          <figcaption>{hero[lang]}</figcaption>
        </figure>
      )}

      {facts && <FlightProfile c={c.stats} facts={facts} parts={partCount} lang={lang} u={{ km: t('u.km'), ms: t('u.ms') }} />}

      <section className="about-why wrap">
        <h2 className="side-title">{c.why.eyebrow}</h2>
        <div>
          <p className="statement reveal">{rich(c.why.text)}</p>
          <p className="about-note">{c.earth.note}</p>
        </div>
      </section>

      {facts && <Ascent c={c.ascent} facts={facts} lang={lang} km={t('u.km')} />}

      <section ref={inside} className="about-inside wrap" id="inside">
        <header className="sec-head">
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
        <h2 className="side-title">{c.landing.eyebrow}</h2>
        <div>
        <p className="statement reveal">{rich(fill(c.landing.text))}</p>
        <div className="hero-cta reveal">
          <a className="btn primary big" href="#flight">
            {c.landing.cta}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a className="btn big" href="#models">{c.landing.models}</a>
        </div>
        </div>
      </section>
    </div>
  );
}
