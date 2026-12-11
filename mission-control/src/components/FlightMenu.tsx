import { useEffect, useId, useRef, useState, type FocusEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { FLIGHT_GROUP, FLIGHT_MENU, type Tab, type When } from '../content/sections';
import { useT, type Key } from '../i18n';

/** Подпись раздела в меню: сама вкладка «Полёт» здесь называется «Пульт». */
const label = (id: Tab) => (id === 'flight' ? 'nav.console' : `hero.${id}.title`) as Key;

/**
 * «Полёт» в шапке с выпадающим меню разделов. Этапы открываются по ходу полёта, вместе с прошлыми:
 * до старта — только «До полёта», в полёте — ещё «Во время полёта», после посадки — все три. Текущий этап отмечен.
 * На компьютере меню раскрывается при наведении или с клавиатуры, стрелка рядом открывает его нажатием
 * (для планшетов, где наведения нет). В меню телефона (variant="drawer") — раскрывающийся список под «Полётом».
 */
export function FlightMenu({ tab, faultCount, variant, stage }: { tab: Tab; faultCount: number; variant: 'drop' | 'drawer'; stage: When }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const here = FLIGHT_GROUP.includes(tab);

  // после перехода меню закрывается (иначе под курсором оно так и осталось бы открытым)
  useEffect(() => { if (variant === 'drop') setOpen(false); }, [tab, variant]);
  // клик мимо меню и Esc закрывают его
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const hover = variant === 'drop'
    ? {
        onMouseEnter: () => setOpen(true),
        onMouseLeave: () => setOpen(false),
        onBlur: (e: FocusEvent) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false); },
      }
    : {};

  return (
    <div ref={box} className={`fmenu fmenu-${variant} ${open ? 'is-open' : ''}`} {...hover}>
      <span className="fmenu-head">
        <a href="#flight" className={here ? 'on' : ''} aria-current={here ? 'page' : undefined} onFocus={() => variant === 'drop' && setOpen(true)}>
          {t('tab.short.flight')}
          {faultCount > 0 && <span className="pill">{faultCount}</span>}
        </a>
        <button
          type="button" className="fmenu-toggle" aria-expanded={open} aria-controls={panelId}
          aria-label={t('nav.flightMenu')} onClick={() => setOpen((v) => !v)}
        >
          <ChevronDown size={variant === 'drop' ? 14 : 18} aria-hidden="true" />
        </button>
      </span>
      <div id={panelId} className="fmenu-panel" hidden={!open}>
        {FLIGHT_MENU.slice(0, FLIGHT_MENU.findIndex((g) => g.when === stage) + 1).map((g) => (
          <div key={g.when} className={`fmenu-group ${g.when === stage ? 'is-now' : ''}`}>
            <p>{t(`choose.${g.when}` as Key)}{g.when === stage && <span className="fmenu-now">{t('nav.now')}</span>}</p>
            <ul>
              {g.tabs.map((id) => (
                <li key={id}>
                  <a href={`#${id}`} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined}>
                    {t(label(id))}
                    {id === 'systems' && faultCount > 0 && <span className="pill">{faultCount}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
