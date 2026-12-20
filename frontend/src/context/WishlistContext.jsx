import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const WishlistContext = createContext(null);

export function WishlistProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  // Items are tagged with the user they belong to, so a logout/login switch
  // never shows the previous person's wishlist.
  const [state, setState] = useState({ userId: null, items: [], loaded: false });
  const userId = user?._id || null;

  useEffect(() => {
    if (!userId) return undefined;
    const controller = new AbortController();
    api('/wishlist', { signal: controller.signal }).then(
      (items) => setState({ userId, items, loaded: true }),
      () => {}
    );
    return () => controller.abort();
  }, [userId]);

  const items = useMemo(() => (state.userId === userId ? state.items : []), [state, userId]);
  const ids = useMemo(() => new Set(items.map((p) => p._id)), [items]);

  const toggle = useCallback(
    async (product) => {
      const has = ids.has(product._id);
      // Optimistic update, rolled back if the server refuses.
      setState((s) => ({
        ...s,
        userId,
        items: has ? s.items.filter((p) => p._id !== product._id) : [...s.items, product],
      }));
      try {
        const next = await api(`/wishlist/${product._id}`, { method: has ? 'DELETE' : 'POST' });
        setState({ userId, items: next, loaded: true });
        toast.success(has ? 'Removed from wishlist' : 'Saved to wishlist');
      } catch (err) {
        setState((s) => ({ ...s, items: has ? [...s.items, product] : s.items.filter((p) => p._id !== product._id) }));
        toast.error(err.message);
      }
    },
    [ids, userId, toast]
  );

  const value = useMemo(
    () => ({ items, ids, toggle, loading: Boolean(userId) && !(state.userId === userId && state.loaded) }),
    [items, ids, toggle, userId, state]
  );
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useWishlist = () => useContext(WishlistContext);
