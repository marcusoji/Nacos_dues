import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'nacos:chunk-reload-at';
const RELOAD_WINDOW = 15_000;

/** A route chunk can disappear during a deploy. Reload once so the browser picks up the new index. */
export function lazyWithRetry<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch((error: unknown) => {
    if (typeof window === 'undefined') throw error;
    let last = 0;
    try { last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0); } catch { last = 0; }
    if (Date.now() - last > RELOAD_WINDOW) {
      try { window.sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* storage can be unavailable */ }
      window.location.reload();
      return new Promise<{ default: T }>(() => {});
    }
    throw error;
  }));
}
