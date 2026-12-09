import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash, Clock, Info, XCircle } from 'lucide-react';
import { SENSOR, type SensorId } from '../core/sensors';
import type { Mode, Origin } from '../core/types';
import { useStore, useT } from '../store/store';

export function Panel({ title, right, children, className = '', pad = true }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`panel ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 md:px-6 md:pt-5">
          <h2 className="label">{title}</h2>
          <div className="flex flex-wrap items-center gap-2">{right}</div>
        </header>
      )}
      <div className={pad ? 'p-4 pt-3 md:p-6 md:pt-4' : ''}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="label">{title}</h1>
        {sub && <div className="mt-2 max-w-[70ch] text-[15px] text-ink-2">{sub}</div>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export type Status = 'ok' | 'warn' | 'bad' | 'off' | 'stale' | 'info';
const STATUS = {
  ok: { Icon: CheckCircle2, cls: 'text-good', ru: 'Норма', en: 'OK' },
  warn: { Icon: AlertTriangle, cls: 'text-warn', ru: 'Внимание', en: 'Warning' },
  bad: { Icon: XCircle, cls: 'text-bad', ru: 'Ошибка', en: 'Error' },
  off: { Icon: CircleSlash, cls: 'text-ink-3', ru: 'Нет', en: 'Off' },
  stale: { Icon: Clock, cls: 'text-warn', ru: 'Устарело', en: 'Stale' },
  info: { Icon: Info, cls: 'text-accent', ru: 'Инфо', en: 'Info' },
};

/** Статус всегда с иконкой и словом, не только цветом */
export function StatusPill({ status, label }: { status: Status; label?: string }) {
  const t = useT();
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${s.cls}`}>
      <s.Icon size={14} aria-hidden />
      <span>{label ?? t(s.ru, s.en)}</span>
    </span>
  );
}

export const MODE_META: Record<Mode, { name: string; color: string; ru: string; en: string }> = {
  sim: { name: 'SIMULATION', color: 'var(--color-mode-sim)', ru: 'искусственные данные', en: 'artificial data' },
  live: { name: 'LIVE LAB', color: 'var(--color-mode-live)', ru: 'реальный наземный прототип', en: 'real ground prototype' },
  replay: { name: 'REPLAY', color: 'var(--color-mode-replay)', ru: 'воспроизведение записи', en: 'recorded playback' },
};

export function ModeTag({ mode, small }: { mode: Mode; small?: boolean }) {
  const m = MODE_META[mode];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border font-bold tracking-wider ${small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-xs'}`}
      style={{ color: m.color, borderColor: `color-mix(in srgb, ${m.color} 45%, transparent)` }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
      {m.name}
    </span>
  );
}

export function OriginTag({ origin }: { origin: Origin }) {
  const t = useT();
  if (origin === 'sim') return <span className="rounded-md bg-mode-sim/14 px-2 py-0.5 text-[11px] font-medium tracking-wide text-mode-sim">SIMULATED</span>;
  if (origin === 'microsd') return <span className="rounded-md bg-mode-live/14 px-2 py-0.5 text-[11px] font-medium tracking-wide text-mode-live">{t('РЕАЛЬНЫЕ · MicroSD', 'REAL · MicroSD')}</span>;
  return <span className="rounded-md bg-mode-live/14 px-2 py-0.5 text-[11px] font-medium tracking-wide text-mode-live">{t('РЕАЛЬНЫЕ · LIVE', 'REAL · LIVE')}</span>;
}

/** Источник показателя: датчик + «измерено» / «вычислено» / «симуляция» */
export function SourceChip({ sensor, kind = 'measured', origin }: { sensor?: SensorId | string; kind?: 'measured' | 'calculated' | 'model'; origin?: Origin }) {
  const t = useT();
  const name = sensor ? SENSOR[sensor as SensorId]?.name ?? sensor : '';
  const k = kind === 'measured' ? t('измерено', 'measured') : kind === 'calculated' ? t('вычислено', 'calculated') : t('модель', 'model');
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
      {name && <span className="font-semibold text-ink-2">{name}</span>}
      {name && '·'} <span className={kind === 'measured' ? '' : 'italic'}>{k}</span>
      {origin === 'sim' && <span className="font-bold text-mode-sim">· SIM</span>}
    </span>
  );
}

/** Подсказка: по наведению на компьютере, по нажатию на телефоне */
export function Hint({ children, label }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <span ref={ref} className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={label ?? 'info'} className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:text-accent" onClick={() => setOpen((o) => !o)}>
        <Info size={15} />
      </button>
      {open && (
        <span role="tooltip" className="absolute right-0 top-7 z-50 w-72 max-w-[80vw] rounded-xl bg-raised p-3 shadow-[0_12px_32px_rgb(0_0_0/.6)] text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-ink-2 shadow-2xl fade-in">
          {children}
        </span>
      )}
    </span>
  );
}

export function SensorHint({ id }: { id: SensorId }) {
  const lang = useStore((s) => s.settings.lang);
  const s = SENSOR[id];
  return (
    <Hint label={s.name}>
      <b className="block text-ink">{s.name} — {s.measures[lang]}</b>
      <span className="mt-1 block">{s.purpose[lang]}</span>
      <span className="mt-1 block text-ink-3">{lang === 'ru' ? 'Погрешность: ' : 'Accuracy: '}{s.accuracy[lang]}</span>
    </Hint>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-ink-3">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, size = 'md', mono }: { value: T; options: { value: NoInfer<T>; label: ReactNode }[]; onChange(v: NoInfer<T>): void; size?: 'sm' | 'md'; mono?: boolean }) {
  return (
    <div className={`seg ${size === 'sm' ? 'sm' : ''} ${mono ? 'mono' : ''}`}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="subtle px-4 py-3">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="num mt-1 text-xl font-semibold">{value}</div>
      {sub && <div className="text-[11px] text-ink-3">{sub}</div>}
    </div>
  );
}
