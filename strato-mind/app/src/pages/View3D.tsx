import { useEffect, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import Scene3D from '../components/Scene3D';
import { useData, useT } from '../store/store';
import { tilt } from '../core/derived';
import { fmt } from '../core/units';
import { useGetter, useLast, useStale } from '../lib/hooks';
import { pickFile } from '../lib/files';
import { clearModel, loadModel, saveModel } from '../store/persist';
import { PageHeader, Panel, SourceChip, StatusPill } from '../components/ui';

export default function View3D() {
  const t = useT();
  const data = useData();
  const get = useGetter();
  const last = useLast(data);
  const { stale } = useStale(last);
  const [ver, setVer] = useState(0);
  const [modelName, setModelName] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [axes, setAxes] = useState(true);
  const tl = last ? tilt(last, get) : null;

  useEffect(() => { void loadModel().then((m) => setModelName(m?.name ?? null)).catch(() => {}); }, [ver]);

  async function upload() {
    setErr(null);
    const f = await pickFile('.glb,.gltf,model/gltf-binary,model/gltf+json');
    if (!f) return;
    if (f.size > 40 * 1024 * 1024) { setErr(t('Файл больше 40 МБ — упростите модель.', 'File is over 40 MB — simplify the model.')); return; }
    const buf = await f.arrayBuffer();
    const head = new TextDecoder().decode(buf.slice(0, 4));
    if (head !== 'glTF' && !f.name.endsWith('.gltf')) { setErr(t('Это не GLB/GLTF файл.', 'Not a GLB/GLTF file.')); return; }
    await saveModel(f.name, buf);
    setVer((v) => v + 1);
  }

  return (
    <>
      <PageHeader title={t('3D-модель', '3D View')}
        sub={t('Вращайте модель мышью или пальцем, масштаб — колесом или щипком. Наклоните прототип при наземных испытаниях — модель повторит крен и тангаж.', 'Rotate with mouse or finger, zoom with wheel or pinch. Tilt the prototype during ground tests — the model follows roll and pitch.')}
        right={<>
          <button className="btn btn-sm" onClick={() => setAxes((a) => !a)}>{axes ? t('Скрыть оси', 'Hide axes') : t('Оси MPU6050', 'MPU6050 axes')}</button>
          <button className="btn btn-sm" onClick={upload}><Upload size={14} />{t('Загрузить GLB/GLTF', 'Upload GLB/GLTF')}</button>
          {modelName && <button className="btn btn-sm btn-danger" onClick={async () => { await clearModel(); setVer((v) => v + 1); }}><Trash2 size={14} />{t('Вернуть временную', 'Use placeholder')}</button>}
        </>} />
      {err && <div className="mb-3 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{err}</div>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_300px]">
        <Panel pad={false}><div className="p-2"><Scene3D height="min(62vh, 560px)" showAxes={axes} modelVersion={ver} /></div></Panel>
        <div className="flex flex-col gap-3">
          <Panel title={t('Ориентация', 'Orientation')}>
            <SourceChip sensor="mpu6050" kind="calculated" origin={last?.origin} />
            <div className={`mt-3 grid grid-cols-3 gap-2 text-center ${stale ? 'opacity-45' : ''}`}>
              {[[t('Крен', 'Roll'), tl?.roll], [t('Тангаж', 'Pitch'), tl?.pitch], [t('Курс', 'Heading'), last?.sim?.yaw]].map(([l, v], i) => (
                <div key={i} className="subtle py-2"><div className="text-[11px] text-ink-3">{l as string}</div><div className={`num text-lg font-semibold ${i === 2 && last?.sim ? 'text-mode-sim' : ''}`}>{v == null ? '—' : `${fmt(v as number, 0)}°`}</div></div>
              ))}
            </div>
            {stale && <div className="mt-2"><StatusPill status="stale" /></div>}
            <p className="mt-3 text-xs leading-relaxed text-ink-3">
              {t('Крен и тангаж вычислены из вектора тяжести (акселерометр). Курс MPU6050 не измеряет — нет магнитометра, поэтому в LIVE LAB он равен 0°, а в симуляции берётся из модели (SIM).',
                'Roll and pitch are calculated from gravity (accelerometer). MPU6050 cannot measure heading — no magnetometer, so in LIVE LAB it is 0°, in simulation it comes from the model (SIM).')}
              {tl && !tl.reliable && <span className="mt-1 block text-warn">{t('Сейчас есть собственное ускорение — наклон определён неточно.', 'Linear acceleration present — tilt is approximate.')}</span>}
            </p>
          </Panel>
          <Panel title={t('Модель', 'Model')}>
            <div className="text-sm">{modelName ?? t('Временная модель: кубсат 1U (10×10×11 см)', 'Placeholder: 1U CubeSat (10×10×11 cm)')}</div>
            <p className="mt-2 text-xs leading-relaxed text-ink-3">
              {t('Fusion 360 не сохраняет GLB напрямую: экспортируйте OBJ/FBX, откройте в бесплатном Blender и выберите File → Export → glTF 2.0 (.glb). Ось Z прошивки должна смотреть вверх модели. Модель хранится на этом устройстве.',
                'Fusion 360 has no direct GLB export: export OBJ/FBX, open it in free Blender and use File → Export → glTF 2.0 (.glb). The firmware Z axis should point to the model top. The model is stored on this device.')}
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
