import { useEffect, useRef, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useCountUp } from '../hooks/useCountUp';
import { fmt, useT } from '../i18n';
import { reducedMotion } from '../lib/motion';

interface Props {
  icon?: LucideIcon;
  label: string;
  /** число (плавно «доезжает» до нового значения) или готовая строка */
  value: number | string | null;
  digits?: number;
  /** знак после числа без пробела, например «°» */
  suffix?: string;
  unit?: string;
  note?: ReactNode;
  tone?: 'ok' | 'warn' | 'bad';
}

/** Плитка телеметрии: иконка, подпись, крупное значение моноширинным шрифтом, пояснение. */
export function Tile({ icon: Icon, label, value, digits = 0, suffix = '', unit, note, tone }: Props) {
  const { t, lang } = useT();
  const animated = useCountUp(typeof value === 'number' ? value : null);
  const text =
    typeof value === 'string' ? value : value === null ? t('tile.noData') : `${fmt(animated ?? value, digits, lang)}${suffix}`;
  const isText = typeof value !== 'number';

  // короткая вспышка, когда значение изменилось (не чаще раза в 0,9 с, чтобы плитки не рябили)
  const valueRef = useRef<HTMLDivElement>(null);
  const lastFlash = useRef(0);
  const mounted = useRef(false);
  const target = typeof value === 'number' ? fmt(value, digits, lang) : String(value);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const now = performance.now();
    if (now - lastFlash.current < 900 || reducedMotion()) return;
    lastFlash.current = now;
    // вспышка — в цвете планеты текущей страницы (--accent), а не в постоянном сиреневом из старого оформления
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#fff';
    valueRef.current?.animate?.([{ color: accent, textShadow: `0 0 14px color-mix(in srgb, ${accent} 70%, transparent)`, offset: 0 }], { duration: 650, easing: 'ease-out' });
  }, [target]);
  return (
    <div className={`tile ${tone ?? ''}`}>
      <div className="tile-label">
        {Icon && <Icon size={14} aria-hidden="true" />}
        <span>{label}</span>
      </div>
      <div ref={valueRef} className={`tile-value ${isText && value !== '—' ? 'is-text' : ''}`}>
        {text}
        {unit && <small>{unit}</small>}
      </div>
      {note !== undefined && <div className="tile-note">{note}</div>}
    </div>
  );
}
