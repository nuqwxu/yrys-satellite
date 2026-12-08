import { useEffect } from 'react';
import { reducedMotion } from '../lib/motion';

/**
 * Фон «вид из стратосферы»: два слоя звёзд (медленно дрейфуют), падающая звезда
 * и край Земли. При прокрутке Земля немного уходит вниз (параллакс).
 */
export function SpaceBackdrop() {
  useEffect(() => {
    if (reducedMotion()) return;
    const root = document.documentElement;
    const onScroll = () => root.style.setProperty('--earth-shift', `${Math.min(64, window.scrollY * 0.06).toFixed(1)}px`);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      root.style.removeProperty('--earth-shift');
    };
  }, []);

  return (
    <div className="space" aria-hidden="true">
      <div className="stars-far" />
      <div className="stars-near" />
      <div className="shooting-star" />
      <div className="earth" />
    </div>
  );
}
