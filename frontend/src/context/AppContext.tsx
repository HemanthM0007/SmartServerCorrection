import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";
import { NotificationItem } from "../types";
import { useAuth } from "./AuthContext";

export type EnvironmentFilter = "all" | "development" | "staging" | "production";

interface AppContextValue {
  environment: EnvironmentFilter;
  setEnvironment: (env: EnvironmentFilter) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  monitoringMode: "live" | "demo";
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  setMonitoringMode: (mode: "live" | "demo") => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token } = useAuth();
  const [environment, setEnvironment] = useState<EnvironmentFilter>("all");
  const [globalSearch, setGlobalSearch] = useState("");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [monitoringMode, setMonitoringModeState] = useState<"live" | "demo">("demo");

  const refreshNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const [notifRes, healthRes] = await Promise.all([
        api.get<NotificationItem[]>("/api/notifications"),
        api.get<{ mode: "live" | "demo" }>("/api/monitoring/health"),
      ]);
      setNotifications(notifRes.data);
      setMonitoringModeState(healthRes.data.mode);
    } catch {
      // ignore transient errors
    }
  }, [token]);

  useEffect(() => {
    refreshNotifications();
    if (!token) return;
    const timer = setInterval(refreshNotifications, 10000);
    return () => clearInterval(timer);
  }, [token, refreshNotifications]);

  const markNotificationRead = async (id: number) => {
    await api.post(`/api/notifications/${id}/read`);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const markAllNotificationsRead = async () => {
    await api.post("/api/notifications/read-all");
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const setMonitoringMode = async (mode: "live" | "demo") => {
    await api.post("/api/monitoring/mode", { mode });
    setMonitoringModeState(mode);
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <AppContext.Provider
      value={{
        environment,
        setEnvironment,
        globalSearch,
        setGlobalSearch,
        notifications,
        unreadCount,
        monitoringMode,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        setMonitoringMode,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
