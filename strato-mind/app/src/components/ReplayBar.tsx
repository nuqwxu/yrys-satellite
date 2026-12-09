import { Pause, Play } from 'lucide-react';
import { useStore, useT } from '../store/store';
import { replay } from '../sources/controller';
import { OriginTag, Segmented } from './ui';

export default function ReplayBar() {
  const t = useT();
  const r = useStore((s) => s.replay);
  const go = useStore((s) => s.go);
  if (!r.exp) {
    return (
      <div className="flex items-center gap-3 px-3 py-2 text-sm md:px-6">
        <span className="text-ink-2">{t('Выберите запись для воспроизведения', 'Choose a recording to replay')}</span>
        <button className="btn btn-sm" onClick={() => go('history')}>{t('История', 'History')}</button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 md:px-6">
      {r.playing ? <button className="btn btn-sm" onClick={() => replay.pause()} aria-label="pause"><Pause size={14} /></button>
        : <button className="btn btn-sm btn-primary" onClick={() => replay.play()} aria-label="play"><Play size={14} /></button>}
      <span className="max-w-48 truncate text-sm font-semibold">{r.exp.name}</span>
      <OriginTag origin={r.exp.origin} />
      <input type="range" className="min-w-32 flex-1" min={0} max={r.total} value={r.pos} onChange={(e) => replay.seek(Number(e.target.value))} aria-label="seek" />
      <span className="num text-xs text-ink-3">{r.pos}/{r.total}</span>
      <Segmented value={r.speed} onChange={(v) => replay.setSpeed(v)} size="sm" options={[1, 10, 50].map((x) => ({ value: x, label: `×${x}` }))} />
    </div>
  );
}
