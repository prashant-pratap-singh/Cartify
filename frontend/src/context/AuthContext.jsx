import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { api, getStoredSession, SESSION_EXPIRED_EVENT, SESSION_KEY } from '../api/client';
import { clearCart } from '../redux/cartSlice';
import { useToast } from './ToastContext';

export const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(getStoredSession);
  const dispatch = useDispatch();
  const toast = useToast();

  const persist = useCallback((next) => {
    setUser(next);
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  }, []);

  const login = useCallback((data) => persist(data), [persist]);

  // Explicit logout also empties the cart so the next person on a shared
  // device doesn't inherit it.
  const logout = useCallback(() => {
    persist(null);
    dispatch(clearCart());
  }, [persist, dispatch]);

  // Merge profile changes (e.g. a new name) while keeping the token.
  const updateUser = useCallback(
    (changes) => {
      const current = getStoredSession();
      if (current) persist({ ...current, ...changes });
    },
    [persist]
  );

  // Re-validate a stored session once on load and pick up role/name changes.
  useEffect(() => {
    const session = getStoredSession();
    if (!session?.token) return;
    const controller = new AbortController();
    api('/auth/me', { signal: controller.signal })
      .then((me) => updateUser({ name: me.name, email: me.email, role: me.role }))
      .catch(() => {}); // a 401 is handled by the session-expired listener
    return () => controller.abort();
  }, [updateUser]);

  useEffect(() => {
    const onExpired = (e) => {
      if (!getStoredSession()) return;
      persist(null);
      toast.error(e.detail?.message || 'Your session has expired. Please log in again.');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [persist, toast]);

  const value = useMemo(() => ({ user, login, logout, updateUser }), [user, login, logout, updateUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
