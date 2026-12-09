/** Хранилище на устройстве (IndexedDB): симуляции и импорт MicroSD без сервера, 3D-модель.
 *  Реальные данные LIVE LAB хранит сервер (SQLite). */
import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import type { ExperimentMeta, Measurement } from '../core/types';

let store: UseStore | undefined;
const db = () => (store ??= createStore('strato-mind', 'kv'));

export async function listLocal(): Promise<ExperimentMeta[]> {
  return (await get<ExperimentMeta[]>('exp:index', db())) ?? [];
}

export async function saveLocal(name: string, origin: ExperimentMeta['origin'], data: Measurement[]): Promise<ExperimentMeta> {
  const id = `loc:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const meta: ExperimentMeta = {
    id, name, origin, where: 'device', count: data.length,
    startedAt: data[0]?.t ?? Date.now(), endedAt: data[data.length - 1]?.t ?? Date.now(),
  };
  await set(`exp:data:${id}`, data, db());
  await set('exp:index', [meta, ...(await listLocal())], db());
  return meta;
}

export async function loadLocal(id: string): Promise<Measurement[]> {
  return (await get<Measurement[]>(`exp:data:${id}`, db())) ?? [];
}

export async function deleteLocal(id: string) {
  await del(`exp:data:${id}`, db());
  await set('exp:index', (await listLocal()).filter((e) => e.id !== id), db());
}

export async function renameLocal(id: string, name: string) {
  await set('exp:index', (await listLocal()).map((e) => (e.id === id ? { ...e, name } : e)), db());
}

export async function saveModel(name: string, buf: ArrayBuffer) { await set('model', { name, buf }, db()); }
export async function loadModel() { return get<{ name: string; buf: ArrayBuffer }>('model', db()); }
export async function clearModel() { await del('model', db()); }
