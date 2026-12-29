import { useEffect, useState } from 'react';
import type { ApiResourceState } from '../types/api';

/**
 * Small cancellable read pattern. Keep `load` stable (for example with useCallback)
 * when it is created inside a component. No loader means no request is attempted.
 */
export function useApiResource<T>(load?: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<ApiResourceState<T>>({ status: 'idle' });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!load) { setState({ status: 'idle' }); return; }
    const controller = new AbortController();
    setState({ status: 'loading' });
    Promise.resolve().then(() => load(controller.signal)).then(
      data => { if (!controller.signal.aborted) setState({ status: 'success', data }); },
      reason => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', error: reason instanceof Error ? reason : new Error('The request failed.') });
        }
      },
    );
    return () => controller.abort();
  }, [load, revision]);

  return { state, refresh: () => setRevision(value => value + 1) };
}
