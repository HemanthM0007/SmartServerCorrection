import React, { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  GitBranch,
  LayoutDashboard,
  Menu,
  Search,
  Server,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { EnvironmentFilter, useApp } from "../context/AppContext";
import { StatusBadge } from "../components/StatusBadge";

const NAV_ITEMS = [
  { label: "Overview", path: "/", icon: LayoutDashboard },
  { label: "Infrastructure", path: "/infrastructure", icon: Server },
  { label: "Live Monitoring", path: "/monitoring", icon: Activity },
  { label: "AI Insights", path: "/insights", icon: Sparkles },
  { label: "Incidents", path: "/incidents", icon: AlertTriangle },
  { label: "Automation", path: "/automation", icon: Bot },
  { label: "Deployment Pipelines", path: "/deployments", icon: GitBranch },
  { label: "Server Inventory", path: "/inventory", icon: Cpu },
  { label: "Logs & Events", path: "/logs", icon: FileText },
  { label: "Reports", path: "/reports", icon: BarChart3 },
  { label: "Settings", path: "/settings", icon: Settings },
];

const BREADCRUMB_MAP: Record<string, string> = {
  "/": "Infrastructure Overview",
  "/infrastructure": "Infrastructure & Observability",
  "/monitoring": "Live Monitoring",
  "/insights": "AI Anomaly Insights",
  "/incidents": "Incident Management",
  "/automation": "Automation & Self-Healing",
  "/deployments": "Deployment Pipelines",
  "/inventory": "Server Inventory",
  "/logs": "Logs & Events",
  "/reports": "Reports & Analytics",
  "/settings": "Platform Settings",
};

export const DashboardLayout: React.FC = () => {
  const { user } = useAuth();
  const {
    environment,
    setEnvironment,
    globalSearch,
    setGlobalSearch,
    notifications,
    unreadCount,
    monitoringMode,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  const currentTitle =
    BREADCRUMB_MAP[location.pathname] ||
    (location.pathname.startsWith("/inventory/") ? "Server Details" : "Control Center");

  return (
    <div className="min-h-screen bg-[#080B14] text-[#F8FAFC] flex">
      {/* Ambient background glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 left-1/4 w-[520px] h-[520px] bg-indigo-600/10 rounded-full blur-[130px]" />
        <div className="absolute bottom-0 right-1/4 w-[420px] h-[420px] bg-violet-600/10 rounded-full blur-[130px]" />
      </div>

      {/* Desktop Collapsible Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 80 : 264 }}
        transition={{ duration: 0.22, ease: "easeInOut" }}
        className="hidden lg:flex flex-col bg-[#0A0F1C]/95 backdrop-blur-xl border-r border-white/[0.08] sticky top-0 h-screen z-30 shrink-0"
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.07]">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0 relative">
              <Shield className="w-5 h-5 text-white" />
              <Activity className="w-2.5 h-2.5 text-emerald-300 absolute" />
            </div>
            {!collapsed && (
              <div className="leading-tight">
                <div className="text-sm font-bold tracking-wider text-white">AUTOHEAL</div>
                <div className="text-[10px] text-[#94A3B8] tracking-wide">Predict. Detect. Recover.</div>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.06] transition"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    isActive
                      ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shadow-sm shadow-indigo-500/10"
                      : "text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/[0.04] border border-transparent"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/[0.07] space-y-2">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <div className="w-8 h-8 rounded-full bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-xs font-semibold text-indigo-300 shrink-0">
              {user?.full_name?.charAt(0).toUpperCase() || "U"}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">{user?.full_name}</div>
                <div className="text-[11px] text-[#64748B] truncate capitalize">{user?.role}</div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => navigate("/settings")}
              className="flex-1 flex items-center justify-center gap-2 px-2.5 py-2 rounded-lg text-xs text-[#94A3B8] hover:text-white hover:bg-white/[0.05] transition"
              title="Account settings"
            >
              <UserIcon className="w-3.5 h-3.5" />
              {!collapsed && <span>Account Settings</span>}
            </button>
          </div>
        </div>
      </motion.aside>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden bg-black/70 backdrop-blur-sm flex"
          >
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              className="w-72 bg-[#0A0F1C] border-r border-white/10 h-full flex flex-col p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
                    <Shield className="w-4 h-4 text-white" />
                  </div>
                  <span className="font-bold tracking-wider">AUTOHEAL</span>
                </div>
                <button onClick={() => setMobileOpen(false)} className="p-1.5 text-[#94A3B8] hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto py-4 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === "/"}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                          isActive
                            ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                            : "text-[#94A3B8] hover:text-white hover:bg-white/[0.04]"
                        }`
                      }
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </motion.div>
            <div className="flex-1" onClick={() => setMobileOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Navigation Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-white/[0.07] bg-[#080B14]/80 backdrop-blur-xl sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#64748B]">
              <span>AutoHeal</span>
              <span>/</span>
              <span className="text-[#F8FAFC] font-medium truncate">{currentTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Global Search */}
            <div className="relative hidden md:block w-56 lg:w-64">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search servers, logs..."
                className="glass-input w-full pl-9 pr-3 py-1.5 text-xs"
              />
            </div>

            {/* Environment Selector */}
            <select
              aria-label="Environment selector"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as EnvironmentFilter)}
              className="glass-input px-2.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <option value="all">All Environments</option>
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>

            {/* System Status Pill */}
            <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[#94A3B8]">Engine:</span>
              <span className="font-medium text-emerald-400">Active</span>
              <StatusBadge value={monitoringMode} dot={false} className="ml-1" />
            </div>

            {/* Notifications Center */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[#94A3B8] hover:text-white transition"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#0D1220]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                      <span className="text-sm font-semibold">Notifications</span>
                      <button
                        onClick={markAllNotificationsRead}
                        className="text-xs text-indigo-400 hover:text-indigo-300"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#64748B]">No notifications yet.</div>
                      ) : (
                        notifications.slice(0, 12).map((n) => (
                          <div
                            key={n.id}
                            onClick={() => markNotificationRead(n.id)}
                            className={`p-3.5 cursor-pointer hover:bg-white/[0.03] transition ${
                              !n.is_read ? "bg-indigo-500/[0.05]" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#F8FAFC]">{n.title}</span>
                              <StatusBadge value={n.severity} dot={false} />
                            </div>
                            <p className="mt-1 text-xs text-[#94A3B8] line-clamp-2">{n.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* User Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:border-white/20 transition"
              >
                <div className="w-6 h-6 rounded-full bg-indigo-500/30 flex items-center justify-center text-xs font-semibold text-indigo-200">
                  {user?.full_name?.charAt(0).toUpperCase() || "U"}
                </div>
                <span className="hidden sm:inline text-xs font-medium max-w-[110px] truncate">
                  {user?.full_name}
                </span>
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="absolute right-0 mt-2 w-56 bg-[#0D1220]/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl p-2 z-50"
                  >
                    <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
                      <div className="text-xs font-semibold truncate">{user?.full_name}</div>
                      <div className="text-[11px] text-[#64748B] truncate">{user?.email}</div>
                    </div>
                    <button
                      onClick={() => {
                        setProfileOpen(false);
                        navigate("/settings");
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#94A3B8] hover:text-white hover:bg-white/[0.05] flex items-center gap-2"
                    >
                      <Settings className="w-3.5 h-3.5" /> Profile & Settings
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
};
