import { Fragment, useMemo, type ReactNode } from 'react';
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
import { Goal } from './about/Goal';
import { Landing } from './about/Landing';
import { EarthHero } from './earth/EarthHero';
import { EarthLayer } from './earth/EarthLayer';
import { horizonView } from './earth/views';

/** Текст с выделениями: [[слова]] в двойных скобках становятся акцентными. */
function rich(text: string): ReactNode {
  // после косой черты ставим «склейку», чтобы «м/с» не разрывалось между строками
  return text.replace(/\/(?=\S)/g, '/⁠').split(/\[\[(.+?)\]\]/g).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>));
}

/** Обложка: фраза с высотой разрыва, место старта и снос ветром — всё из прогона симуляции с текущими настройками. */
export function AboutHero({ sim, actions }: { sim: Sim; actions: ReactNode }) {
  const { lang } = useT();
  const facts = useMemo(() => flightFacts(sim.cfg), [sim.cfg]);
  const alt = facts ? fmt(facts.burstKm, 0, lang) : '—';
  const launch = useMemo(() => ({ lat: sim.cfg.launchLat, lon: sim.cfg.launchLon }), [sim.cfg.launchLat, sim.cfg.launchLon]);
  return (
    <EarthHero
      text={rich(ABOUT[lang].earth.phrase.replace('{alt}', alt))} actions={actions} lang={lang} launch={launch}
      driftKm={facts?.driftKm ?? null} altKm={facts?.burstKm ?? 30} diameterM={facts ? facts.diameterAt(facts.burstKm) : 8}
    />
  );
}

const goalHorizon = horizonView(150);

/**
 * «О проекте» — один полёт сверху вниз, и всё время одно и то же небо с одной Землёй:
 * обложка (её рисует App.tsx, компонент AboutHero) → весь полёт одной линией над горизонтом → цель с дугой полёта → подъём и разрыв → что внутри → посадка → пульт.
 * Прокруткой двигаются только обложка, «Подъём» и «Что внутри», остальное неподвижно.
 * Все тексты лежат в src/content/about.ts, фото — в src/content/photos.ts, цифры приходят из прогона симуляции (src/lib/flightFacts.ts).
 */
export function AboutPage({ sim }: { sim: Sim }) {
  const { t, lang } = useT();
  const c = ABOUT[lang];
  const facts = useMemo(() => flightFacts(sim.cfg), [sim.cfg]);
  const launch = useMemo(() => ({ lat: sim.cfg.launchLat, lon: sim.cfg.launchLon }), [sim.cfg.launchLat, sim.cfg.launchLon]);
  const alt = facts ? fmt(facts.burstKm, 0, lang) : '—';
  // кнопка не запускает полёт сама: она ведёт к плашке «Готовность к запуску» на вкладке «Полёт»
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => (k === 'alt' ? alt : k === 'land' && facts ? fmt(facts.landingSpeed, 1, lang) : '—'));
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

      {facts && <FlightProfile c={c.stats} facts={facts} lang={lang} u={{ km: t('u.km'), ms: t('u.ms') }} />}

      {facts ? <Goal c={c.why} note={c.earth.note} facts={facts} launch={launch} /> : (
        <section className="about-goal wrap">
          <EarthLayer view={goalHorizon} className="about-goal-earth" />
          <h2 className="about-title">{c.why.eyebrow}</h2>
          <p className="statement">{rich(c.why.text)}</p>
          <p className="about-note">{c.earth.note}</p>
        </section>
      )}

      {facts && <Ascent c={c.ascent} facts={facts} lang={lang} km={t('u.km')} />}

      {insidePhoto && (
        <figure className="photo wide wrap reveal">
          <img src={photoUrl(insidePhoto)} alt={insidePhoto[lang]} loading="lazy" decoding="async" />
          <figcaption>{insidePhoto[lang]}</figcaption>
        </figure>
      )}
      <div id="inside"><Exploded c={c.inside} /></div>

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

      {facts && <Landing facts={facts} lang={lang} />}

      <section className="about-try wrap">
        <h2 className="about-title">{c.landing.eyebrow}</h2>
        <p className="statement">{rich(fill(c.landing.text))}</p>
        <div className="hero-cta">
          <a className="btn primary big" href="#flight">
            {c.landing.cta}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a className="btn big" href="#models">{c.landing.models}</a>
        </div>
      </section>
    </div>
  );
}
