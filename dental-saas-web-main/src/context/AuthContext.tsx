"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient, tokenStorage, ApiError, apiEvents } from "@/lib/api";
import {
  createThrottledRunner,
  FOCUS_REFRESH_INTERVAL_MS,
  FORBIDDEN_REFRESH_INTERVAL_MS,
} from "@/lib/auth/permissionRefresh";
import { clearSessionData } from "@/lib/auth/clearSessionData";
import { destroyEcho } from "@/lib/echo";
import { AuthSession, User } from "@/types";

interface LoginCredentials {
  email: string;
  password: string;
  remember?: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  updateUser: (updatedUser: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const router = useRouter();
  const queryClient = useQueryClient();

  const handleUnauthorized = useCallback(() => {
    destroyEcho();
    setUser(null);
    setToken(null);
    tokenStorage.clear();
    clearSessionData(queryClient);
    if (
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/signin") &&
      !window.location.pathname.startsWith("/admin") &&
      !window.location.pathname.startsWith("/book") &&
      !window.location.pathname.startsWith("/manage")
    ) {
      router.push("/signin");
    }
  }, [router, queryClient]);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const storedToken = tokenStorage.get();
      if (!storedToken) {
        setUser(null);
        setToken(null);
        return null;
      }

      setToken(storedToken);
      const res = await apiClient.get<{ user: User }>("/auth/me");
      const fetchedUser = res.user;
      setUser(fetchedUser);
      return fetchedUser;
    } catch (err) {
      if (err instanceof ApiError && err.isUnauthorized()) {
        handleUnauthorized();
      }
      return null;
    }
  }, [handleUnauthorized]);

  // Initial session hydration
  useEffect(() => {
    const unsubscribe = tokenStorage.onUnauthorized(handleUnauthorized);

    const initializeAuth = async () => {
      setIsLoading(true);
      const storedToken = tokenStorage.get();
      if (storedToken) {
        await refreshUser();
      }
      setIsLoading(false);
    };

    initializeAuth();

    return () => {
      unsubscribe();
    };
  }, [handleUnauthorized, refreshUser]);

  useEffect(() => {
    if (!token) {
      return;
    }

    const refreshOnFocus = createThrottledRunner(FOCUS_REFRESH_INTERVAL_MS);
    const refreshOnForbidden = createThrottledRunner(FORBIDDEN_REFRESH_INTERVAL_MS);

    const tryRefreshUser = () => {
      void refreshUser();
    };

    const onVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      refreshOnFocus(tryRefreshUser);
    };

    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    const unsubscribeForbidden = apiEvents.onForbidden(() => {
      refreshOnForbidden(tryRefreshUser);
    });

    return () => {
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      unsubscribeForbidden();
    };
  }, [token, refreshUser]);

  const login = async ({ email, password, remember = false }: LoginCredentials): Promise<void> => {
    const session = await apiClient.post<AuthSession>(
      "/auth/login",
      {
        email,
        password,
        device_name: "web",
      },
      { skipAuth: true }
    );

    // Also covers signing in over another session without logging out first.
    clearSessionData(queryClient);
    tokenStorage.set(session.access_token, remember);
    setToken(session.access_token);
    setUser(session.user);
    router.push("/");
  };

  const logout = async (): Promise<void> => {
    try {
      await apiClient.post("/auth/logout");
    } catch {
      // Best effort logout - even if backend fails or 401s, purge client state
    } finally {
      handleUnauthorized();
    }
  };

  const updateUser = useCallback((updatedUser: User) => {
    setUser(updatedUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        login,
        logout,
        refreshUser,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
