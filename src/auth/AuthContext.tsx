import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  apiRequest,
  setAuthToken,
  setTokenRefresher,
  setUnauthorizedHandler,
} from "../lib/api";
import type { AuthUser } from "../types";
import {
  cognitoConfirmSignUp,
  cognitoLogin,
  cognitoLogout,
  cognitoRefreshSession,
  cognitoResendCode,
  cognitoSignUp,
  isCognitoConfigured,
} from "./cognito";

export interface RegisterResult {
  requiresConfirmation: boolean;
  email: string;
  user: AuthUser | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  authMode: "cognito" | "local_preview";
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<RegisterResult>;
  confirmEmail: (email: string, code: string) => Promise<void>;
  resendCode: (email: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // Tokens live strictly in JS memory (never localStorage/sessionStorage).
  const [user, setUser] = useState<AuthUser | null>(null);
  const refreshTimerRef = useRef<number | null>(null);
  const cognitoEnabled = isCognitoConfigured();

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const logout = useCallback(() => {
    clearRefreshTimer();
    if (cognitoEnabled) {
      cognitoLogout();
    }
    setAuthToken(null);
    setUser(null);
  }, [clearRefreshTimer, cognitoEnabled]);

  const scheduleCognitoRefresh = useCallback(
    (expiresAtMs: number) => {
      clearRefreshTimer();
      if (!cognitoEnabled || !expiresAtMs) return;
      // Refresh 2 minutes before ID token expiration.
      const delayMs = Math.max(30_000, expiresAtMs - Date.now() - 120_000);
      refreshTimerRef.current = window.setTimeout(async () => {
        const refreshed = await cognitoRefreshSession();
        if (refreshed) {
          setAuthToken(refreshed.idToken);
          setUser(refreshed.user);
          scheduleCognitoRefresh(refreshed.expiresAtMs);
        } else {
          logout();
        }
      }, delayMs);
    },
    [clearRefreshTimer, cognitoEnabled, logout]
  );

  useEffect(() => {
    if (cognitoEnabled) {
      setTokenRefresher(async () => {
        const refreshed = await cognitoRefreshSession();
        if (!refreshed) return null;
        setAuthToken(refreshed.idToken);
        setUser(refreshed.user);
        scheduleCognitoRefresh(refreshed.expiresAtMs);
        return refreshed.idToken;
      });
    } else {
      setTokenRefresher(null);
    }
    setUnauthorizedHandler(() => {
      logout();
    });
    return () => {
      setTokenRefresher(null);
      setUnauthorizedHandler(null);
      clearRefreshTimer();
    };
  }, [clearRefreshTimer, cognitoEnabled, logout, scheduleCognitoRefresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      if (cognitoEnabled) {
        const res = await cognitoLogin(email, password);
        setAuthToken(res.idToken);
        setUser(res.user);
        scheduleCognitoRefresh(res.expiresAtMs);
        return res.user;
      }

      const res = await apiRequest<{ token: string; user: AuthUser }>(
        "/api/v1/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        }
      );
      setAuthToken(res.token);
      setUser(res.user);
      return res.user;
    },
    [cognitoEnabled, scheduleCognitoRefresh]
  );

  const register = useCallback(
    async (
      email: string,
      password: string,
      displayName: string
    ): Promise<RegisterResult> => {
      if (cognitoEnabled) {
        const res = await cognitoSignUp(email, password, displayName);
        if (!res.userConfirmed) {
          return {
            requiresConfirmation: true,
            email: res.email,
            user: null,
          };
        }
        const signedIn = await cognitoLogin(email, password);
        setAuthToken(signedIn.idToken);
        setUser(signedIn.user);
        scheduleCognitoRefresh(signedIn.expiresAtMs);
        return {
          requiresConfirmation: false,
          email: signedIn.user.email,
          user: signedIn.user,
        };
      }

      const res = await apiRequest<{ token: string; user: AuthUser }>(
        "/api/v1/auth/register",
        {
          method: "POST",
          body: JSON.stringify({ email, password, displayName }),
        }
      );
      setAuthToken(res.token);
      setUser(res.user);
      return {
        requiresConfirmation: false,
        email: res.user.email,
        user: res.user,
      };
    },
    [cognitoEnabled, scheduleCognitoRefresh]
  );

  const confirmEmail = useCallback(async (email: string, code: string) => {
    await cognitoConfirmSignUp(email, code);
  }, []);

  const resendCode = useCallback(async (email: string) => {
    await cognitoResendCode(email);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        authMode: cognitoEnabled ? "cognito" : "local_preview",
        login,
        register,
        confirmEmail,
        resendCode,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
