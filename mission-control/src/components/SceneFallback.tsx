import { Satellite } from 'lucide-react';
import { useT } from '../i18n';

/** Заглушка на месте 3D-сцены: нет WebGL или сцена не смогла запуститься. */
export function SceneFallback() {
  const { t } = useT();
  return (
    <div className="scene scene-fallback" role="img" aria-label={t('scene.unavailable')}>
      <Satellite size={48} strokeWidth={1.25} aria-hidden="true" />
      <b>{t('scene.unavailable')}</b>
      <span>{t('scene.unavailableHint')}</span>
    </div>
  );
}
