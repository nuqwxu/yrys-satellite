import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useCountUp } from '../hooks/useCountUp';
import { fmt, useT } from '../i18n';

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
  return (
    <div className={`tile ${tone ?? ''}`}>
      <div className="tile-label">
        {Icon && <Icon size={14} aria-hidden="true" />}
        <span>{label}</span>
      </div>
      <div className={`tile-value ${isText && value !== '—' ? 'is-text' : ''}`}>
        {text}
        {unit && <small>{unit}</small>}
      </div>
      {note !== undefined && <div className="tile-note">{note}</div>}
    </div>
  );
}
