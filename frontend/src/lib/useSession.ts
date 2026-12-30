import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { errorText } from './useData';

export type SessionUser = {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  matric: string | null;
  level: string | null;
  department_id: number | null;
  department_ids: number[];
  role: string;
  two_factor: boolean;
  must_change_password: number;
};
type Session = { user: SessionUser };
type Cache = { data?: Session; error: string; at: number; promise?: Promise<Session> };

const TTL = 30_000;
let cache: Cache = { error: '', at: 0 };
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function load(force = false) {
  if (!force && cache.data && Date.now() - cache.at < TTL) return Promise.resolve(cache.data);
  if (cache.promise) return cache.promise;
  cache.promise = apiClient.request<Session>('auth/me').then(
    (data) => { cache = { data, error: '', at: Date.now() }; notify(); return data; },
    (error) => { cache = { error: errorText(error), at: Date.now() }; notify(); throw error; },
  ).finally(() => { cache.promise = undefined; });
  return cache.promise;
}

export function clearSession() {
  cache = { error: '', at: 0 };
  notify();
}

export function useSession() {
  const [state, setState] = useState(() => ({ data: cache.data, error: cache.error }));
  useEffect(() => {
    let active = true;
    const sync = () => { if (active) setState({ data: cache.data, error: cache.error }); };
    listeners.add(sync);
    sync();
    if (!cache.data && !cache.promise) void load().catch(() => {});
    return () => { active = false; listeners.delete(sync); };
  }, []);
  useEffect(() => {
    if (!state.data && !state.error && !cache.promise) void load().catch(() => {});
  }, [state.data, state.error]);
  const reload = useCallback(() => load(true).catch(() => {}), []);
  return { ...state, reload };
}
