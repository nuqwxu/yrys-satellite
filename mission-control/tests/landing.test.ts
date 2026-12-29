import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Landing } from '../src/components/about/Landing';
import { onSnapshot } from '../src/content/landing';
import { fmt, fmtDur } from '../src/i18n';
import { flightFacts } from '../src/lib/flightFacts';
import { utm } from '../src/lib/utm';
import { DEFAULT_CONFIG } from '../src/sim/config';

const facts = flightFacts(DEFAULT_CONFIG)!;
const last = facts.log.at(-1)!;

describe('«Мы едем его искать»', () => {
  it('переводит широту и долготу в UTM', () => {
    // на осевом меридиане у экватора — начало отсчёта
    expect(utm(0, 69, 42)).toEqual({ east: 500000, north: 0 });
    // углы сцены из каталога Sentinel-2: там есть и градусы, и метры, допуск — одна точка снимка, 10 м
    for (const [lat, lon, east, north] of [[51.415888362759155, 71.87573108663497, 699960, 5700000], [50.38213174426326, 73.35760869716225, 809760, 5590200]]) {
      const p = utm(lat, lon, 42);
      expect(Math.abs(p.east - east)).toBeLessThan(10);
      expect(Math.abs(p.north - north)).toBeLessThan(10);
    }
  });

  it('ставит посадку на её место на снимке', () => {
    const p = onSnapshot(last.lat, last.lon);
    expect(p.x).toBeCloseTo(.64, 2);
    expect(p.y).toBeCloseTo(.5, 2);
  });

  it.each([['ru', 'данные Copernicus Sentinel', 'Посадка по расчёту'], ['en', 'Copernicus Sentinel data', 'Calculated landing']] as const)('%s: числа из журнала, источник снимка подписан', (lang, source, point) => {
    const html = renderToStaticMarkup(createElement(Landing, { facts, lang }));
    expect(html).toContain(fmt(last.distanceKm, 0, lang));
    expect(html).toContain(fmt(facts.landingSpeed, 1, lang));
    expect(html).toContain(fmtDur(last.t, lang));
    expect(html).not.toMatch(/\{\w+\}/);
    expect(html).toContain(source);
    expect(html).toContain(point);
  });

  it('при посадке за краем снимка точку не рисует и говорит об этом', () => {
    const windy = flightFacts({ ...DEFAULT_CONFIG, windJet: 60, windGround: 10 })!;
    const html = renderToStaticMarkup(createElement(Landing, { facts: windy, lang: 'ru' }));
    expect(html).toContain('за краем этого снимка');
    expect(html).not.toContain('Посадка по расчёту');
  });
});
