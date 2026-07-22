import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authApi, type AuthUser } from '@/api/auth';
import { creditsApi } from '@/api/credits';
import { authSession } from '@/shared/auth/auth-session';
import { tokenStore } from '@/shared/auth/token-store';
import { ApiError } from '@/shared/errors/ApiError';
import { getBusinessErrorMessage } from '@/shared/errors/business-errors';

interface AuthContextValue {
  user: AuthUser | null;
  credits: number | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<void>;
  register: (email: string, password: string, invitationCode: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  const refreshProfile = useCallback(async () => {
    if (!tokenStore.getAccessToken()) {
      setUser(null);
      setCredits(null);
      return;
    }

    const [me, account] = await Promise.all([authApi.me(), creditsApi.getAccount()]);
    setUser(me);
    setCredits(account.available);
  }, []);

  useEffect(() => {
    authSession.setRefreshHandler(async () => {
      const refreshToken = tokenStore.getRefreshToken();
      if (!refreshToken) return null;

      try {
        const tokens = await authApi.refresh(refreshToken);
        if (tokens.accessToken) {
          authApi.persistTokens(tokens, !!localStorage.getItem('shopagent_access_token'));
          return tokens.accessToken;
        }
      } catch {
        // fall through
      }
      return null;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      if (!tokenStore.getAccessToken()) {
        if (!cancelled) setIsBootstrapping(false);
        return;
      }

      try {
        await refreshProfile();
      } catch {
        authApi.clearTokens();
        if (!cancelled) {
          setUser(null);
          setCredits(null);
        }
      } finally {
        if (!cancelled) setIsBootstrapping(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [refreshProfile]);

  const login = useCallback(
    async (email: string, password: string, remember = false) => {
      const response = await authApi.login({ email, password });
      authApi.persistTokens(response.tokens, remember);
      setUser(response.user);
      const account = await creditsApi.getAccount();
      setCredits(account.available);
    },
    [],
  );

  const register = useCallback(
    async (email: string, password: string, invitationCode: string) => {
      const response = await authApi.register({ email, password, invitationCode });
      authApi.persistTokens(response.tokens, false);
      setUser(response.user);
      const account = await creditsApi.getAccount();
      setCredits(account.available);
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      if (tokenStore.getAccessToken()) {
        await authApi.logout();
      }
    } catch {
      // ignore network errors on logout
    } finally {
      authApi.clearTokens();
      authSession.clear();
      setUser(null);
      setCredits(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      credits,
      isAuthenticated: !!user,
      isBootstrapping,
      login,
      register,
      logout,
      refreshProfile,
    }),
    [user, credits, isBootstrapping, login, register, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function getAuthErrorMessage(error: unknown, locale: 'zh' | 'en'): string {
  if (error instanceof ApiError) {
    return getBusinessErrorMessage(error.code, error.message, locale);
  }
  if (error instanceof Error) return error.message;
  return locale === 'zh' ? '操作失败，请稍后重试' : 'Something went wrong. Please try again.';
}
