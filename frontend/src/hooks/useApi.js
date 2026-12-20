import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

/**
 * GET `path` and track loading / error state. Changing `path` refetches and
 * aborts the previous request. Pass a falsy path to skip fetching.
 * `previous` keeps the last successful data visible while a new page loads.
 */
export function useApi(path) {
  const [state, setState] = useState({ key: null, data: null, error: null, previous: null });
  const [nonce, setNonce] = useState(0);
  const key = path ? `${path}#${nonce}` : null;

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then(
      (data) => setState({ key, data, error: null, previous: data }),
      (error) => {
        if (error.name !== 'AbortError') setState((s) => ({ ...s, key, data: null, error }));
      }
    );
    return () => controller.abort();
  }, [path, key]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback(
    (update) => setState((s) => {
      const data = typeof update === 'function' ? update(s.data) : update;
      return { ...s, data, previous: data };
    }),
    []
  );

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    previous: state.previous,
    error: current ? state.error : null,
    loading: Boolean(path) && !current,
    reload,
    setData,
  };
}
