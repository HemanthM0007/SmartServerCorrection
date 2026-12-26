import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";
import { User } from "../types";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("autoheal_token"));
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem("autoheal_user");
    return raw ? JSON.parse(raw) : null;
  });
  const [loading, setLoading] = useState<boolean>(true);

  const ensureSession = useCallback(async () => {
    const existingToken = localStorage.getItem("autoheal_token");
    if (existingToken) {
      try {
        const res = await api.get<User>("/api/auth/me");
        setUser(res.data);
        setToken(existingToken);
        localStorage.setItem("autoheal_user", JSON.stringify(res.data));
        setLoading(false);
        return;
      } catch {
        localStorage.removeItem("autoheal_token");
        localStorage.removeItem("autoheal_user");
      }
    }

    try {
      const res = await api.post<{ access_token: string; user: User }>("/api/auth/session");
      localStorage.setItem("autoheal_token", res.data.access_token);
      localStorage.setItem("autoheal_user", JSON.stringify(res.data.user));
      setToken(res.data.access_token);
      setUser(res.data.user);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    ensureSession();
  }, [ensureSession]);

  return (
    <AuthContext.Provider value={{ user, token, loading, refreshUser: ensureSession }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
