import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { selectCartItems, syncWithQuote } from '../redux/cartSlice';

/**
 * Price the cart on the server whenever its contents change. The server's
 * numbers are the only ones shown as totals; local prices are just a hint.
 */
export function useCartQuote() {
  const items = useSelector(selectCartItems);
  const dispatch = useDispatch();
  const signature = useMemo(() => items.map((i) => `${i.productId}:${i.qty}`).join(','), [items]);
  const [state, setState] = useState({ signature: null, quote: null, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!signature) return undefined;
    const controller = new AbortController();
    const body = { items: signature.split(',').map((s) => { const [productId, qty] = s.split(':'); return { productId, qty: Number(qty) }; }) };
    const t = setTimeout(() => {
      api('/orders/quote', { method: 'POST', body, signal: controller.signal }).then(
        (quote) => {
          setState({ signature, quote, error: null });
          dispatch(syncWithQuote(quote.lines));
        },
        (error) => {
          if (error.name !== 'AbortError') setState({ signature, quote: null, error });
        }
      );
    }, 250); // debounce rapid quantity clicks
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [signature, nonce, dispatch]);

  const current = state.signature === signature;
  const issuesById = useMemo(
    () => new Map((state.quote?.lines || []).filter((l) => !l.available).map((l) => [l.productId, l])),
    [state.quote]
  );

  return {
    items,
    quote: current ? state.quote : null,
    stale: state.quote,
    error: current ? state.error : null,
    loading: Boolean(signature) && !current,
    issuesById,
    refresh: () => setNonce((n) => n + 1),
  };
}
