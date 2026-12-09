'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  fetchCurrentUser,
  loginWithEmail,
  loginWithGoogle,
  logoutSession,
  registerWithEmail,
  SESSION_EXPIRED_EVENT,
  type AuthSessionUser,
  type RegisterPending,
} from '@/lib/auth';
import { invalidateFeatureFlags } from '@/lib/use-feature-flags';

type AuthContextValue = {
  user: AuthSessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, username?: string) => Promise<RegisterPending>;
  loginGoogle: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  const refreshUser = useCallback(async () => {
    const next = await fetchCurrentUser();
    setUser(next);
    invalidateFeatureFlags(queryClient);
  }, [queryClient]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await fetchCurrentUser();
        if (!cancelled) {
          setUser(next);
          if (next) invalidateFeatureFlags(queryClient);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      async login(email, password) {
        const data = await loginWithEmail({ email, password });
        setUser({
          id: data.user.id,
          email: data.user.email,
          role: data.user.role,
        });
        invalidateFeatureFlags(queryClient);
        await refreshUser();
      },
      async register(email, password, username) {
        return registerWithEmail({ email, password, username });
      },
      async loginGoogle(idToken) {
        const data = await loginWithGoogle(idToken);
        setUser({
          id: data.user.id,
          email: data.user.email,
          role: data.user.role,
        });
        invalidateFeatureFlags(queryClient);
        await refreshUser();
      },
      async logout() {
        await logoutSession();
        setUser(null);
        invalidateFeatureFlags(queryClient);
      },
      refreshUser,
    }),
    [user, loading, refreshUser, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
