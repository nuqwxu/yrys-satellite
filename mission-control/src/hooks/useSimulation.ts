import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CONFIG, type MissionConfig } from '../sim/config';
import { SimEngine, type FaultId } from '../sim/engine';
import { predictFlight } from '../sim/flight';

const STORAGE_KEY = 'yrys.config.v1';
export const SPEEDS = [1, 10, 60, 120, 300] as const;

function loadConfig(): MissionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    /* повреждённые настройки — берём значения по умолчанию */
  }
  return DEFAULT_CONFIG;
}

export function useSimulation() {
  const [cfg, setCfg] = useState<MissionConfig>(loadConfig);
  const engineRef = useRef<SimEngine>(null as unknown as SimEngine);
  if (!engineRef.current) engineRef.current = new SimEngine(cfg);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<number>(60);
  /** растёт при каждом обновлении данных — по нему перерисовываются панели */
  const [version, setVersion] = useState(0);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const prediction = useMemo(() => predictFlight(cfg), [cfg]);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let prev = performance.now();
    let acc = 0;
    let lastPaint = 0;
    const frame = (now: number) => {
      const engine = engineRef.current;
      const dt = Math.max(0, Math.min(0.25, (now - prev) / 1000));
      prev = now;
      acc += dt * speedRef.current;
      let steps = Math.floor(acc);
      acc -= steps;
      steps = Math.min(steps, 2000);
      for (let i = 0; i < steps && !engine.finished; i++) engine.step();
      if (engine.finished) {
        setRunning(false);
        setVersion((v) => v + 1);
        return;
      }
      if (now - lastPaint > 150) {
        lastPaint = now;
        setVersion((v) => v + 1);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const start = useCallback(() => {
    const e = engineRef.current;
    if (e.finished) return;
    if (e.phase === 'prelaunch') {
      if (!predictFlight(e.cfg).canFly) return;
      e.launch();
    }
    setRunning(true);
    setVersion((v) => v + 1);
  }, []);

  const pause = useCallback(() => setRunning(false), []);

  const reset = useCallback(() => {
    setRunning(false);
    engineRef.current = new SimEngine(cfg);
    setVersion((v) => v + 1);
  }, [cfg]);

  const finish = useCallback(() => {
    const e = engineRef.current;
    if (!predictFlight(e.cfg).canFly) return;
    setRunning(false);
    e.runToEnd();
    setVersion((v) => v + 1);
  }, []);

  const updateConfig = useCallback((patch: Partial<MissionConfig>) => {
    if (engineRef.current.phase !== 'prelaunch') return;
    setCfg((old) => {
      const next = { ...old, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* хранилище недоступно */
      }
      engineRef.current = new SimEngine(next);
      return next;
    });
    setVersion((v) => v + 1);
  }, []);

  const setFault = useCallback((id: FaultId, on: boolean) => {
    engineRef.current.setFault(id, on);
    setVersion((v) => v + 1);
  }, []);

  return {
    engine: engineRef.current, engineRef, cfg, prediction, running, speed, version,
    start, pause, reset, finish, setSpeed, updateConfig, setFault,
  };
}

export type Sim = ReturnType<typeof useSimulation>;
