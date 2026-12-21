import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toQuery } from '../api/client';

/**
 * List state (page, search, filters) kept in the URL so admin tables are
 * shareable and survive reloads and the back button.
 * `defaults` lists every key the list understands.
 */
export function useListQuery(defaults) {
  const [params, setParams] = useSearchParams();

  const values = useMemo(() => {
    const out = {};
    Object.entries(defaults).forEach(([k, d]) => { out[k] = params.get(k) ?? d; });
    out.page = Math.max(1, Number(params.get('page')) || 1);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // Changing any filter returns to page 1; empty or default values are dropped.
  const update = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([k, v]) => {
        if (v === '' || v === undefined || v === null || (k in defaults && v === defaults[k])) next.delete(k);
        else next.set(k, String(v));
      });
      if (!('page' in changes)) next.delete('page');
      else if (Number(changes.page) <= 1) next.delete('page');
      return next;
    });
  }, [setParams, defaults]);

  const queryString = (extra = {}) => toQuery({ ...values, ...extra });

  return { values, update, queryString, params };
}
