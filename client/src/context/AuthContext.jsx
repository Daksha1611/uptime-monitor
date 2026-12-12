import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from '../api.js';
import { DEMO_USER } from '../demo/data.js';
import { isDemo } from '../demo/flag.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // The demo has no accounts: everyone is the sample user.
  const [user, setUser] = useState(isDemo ? DEMO_USER : null);
  // True until we know whether a stored token is still valid.
  const [loading, setLoading] = useState(!isDemo && Boolean(tokenStore.get()));

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (isDemo || !tokenStore.get()) return;
    api
      .me()
      .then(({ user: me }) => setUser(me))
      .catch(() => logout())
      .finally(() => setLoading(false));
  }, [logout]);

  const handleAuth = useCallback(({ token, user: authed }) => {
    tokenStore.set(token);
    setUser(authed);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login: async (credentials) => handleAuth(await api.login(credentials)),
      register: async (details) => handleAuth(await api.register(details)),
      logout,
    }),
    [user, loading, handleAuth, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
