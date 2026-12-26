import React, { useCallback, useEffect, useState } from "react";
import { Bell, Plug, Save, Shield, User as UserIcon } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

export const SettingsPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [profile, setProfile] = useState({ full_name: user?.full_name || "", job_title: user?.job_title || "" });
  const [notifPrefs, setNotifPrefs] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [shSettings, setShSettings] = useState({ enabled: true, auto_mode: true, cooldown_seconds: 300, max_retries: 3 });
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async () => {
    try {
      const [prefRes, intRes, shRes] = await Promise.all([
        api.get("/api/notifications/preferences"),
        api.get("/api/integrations/status"),
        api.get("/api/recovery/settings"),
      ]);
      setNotifPrefs(prefRes.data);
      setIntegrations(intRes.data.integrations || []);
      setShSettings(shRes.data);
    } catch {
      toast.error("Failed to load platform settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put("/api/auth/profile", profile);
      await refreshUser();
      toast.success("Profile updated.");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Failed to update profile.");
    }
  };

  const saveNotifPrefs = async () => {
    await api.put("/api/notifications/preferences", notifPrefs);
    toast.success("Notification preferences saved.");
  };

  const saveSelfHealing = async () => {
    await api.put("/api/recovery/settings", shSettings);
    toast.success("Self-healing policy defaults saved.");
  };

  const saveIntegrationEndpoint = async (key: string, endpointUrl: string, isEnabled: boolean) => {
    try {
      await api.put(`/api/integrations/${key}`, { endpoint_url: endpointUrl, is_enabled: isEnabled });
      toast.success(`Updated ${key} integration settings.`);
      await loadSettings();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Only administrators can modify integration endpoints.");
    }
  };

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-[#94A3B8] mt-1">
          Manage your profile, notification alerts, self-healing thresholds, and DevOps tool connections.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* User Profile */}
        <form onSubmit={saveProfile} className="glass-card p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <UserIcon className="w-4 h-4 text-indigo-400" /> User Profile
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[#94A3B8] mb-1">Full Name</label>
              <input
                value={profile.full_name}
                onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                className="glass-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1">Job Title</label>
              <input
                value={profile.job_title}
                onChange={(e) => setProfile({ ...profile, job_title: e.target.value })}
                className="glass-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1">Email</label>
              <input disabled value={user?.email || ""} className="glass-input w-full px-3 py-2 opacity-60" />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1">Role</label>
              <input disabled value={user?.role || ""} className="glass-input w-full px-3 py-2 opacity-60 capitalize" />
            </div>
          </div>
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 text-xs font-semibold text-white">
            <Save className="w-3.5 h-3.5" /> Save Profile
          </button>
        </form>

        {/* Notification Preferences */}
        {notifPrefs && (
          <div className="glass-card p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bell className="w-4 h-4 text-indigo-400" /> Notification Preferences
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                { key: "in_app_alerts", label: "In-app real-time incident & recovery alerts" },
                { key: "email_alerts", label: "Email alerts for critical server conditions" },
                { key: "notify_recovery_events", label: "Notify on automated self-healing actions" },
                { key: "notify_deployments", label: "Notify when Jenkins deployments finish" },
                { key: "critical_only", label: "Suppress non-critical informational alerts" },
              ].map((item) => (
                <label key={item.key} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-pointer">
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(notifPrefs[item.key])}
                    onChange={(e) => setNotifPrefs({ ...notifPrefs, [item.key]: e.target.checked })}
                    className="accent-indigo-500 w-4 h-4"
                  />
                </label>
              ))}
            </div>
            <button onClick={saveNotifPrefs} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 text-xs font-semibold text-white">
              <Save className="w-3.5 h-3.5" /> Save Preferences
            </button>
          </div>
        )}
      </div>

      {/* Self-Healing Global Guardrails */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Shield className="w-4 h-4 text-emerald-400" /> Self-Healing Guardrails
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <label className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between">
            <span>Engine Enabled</span>
            <input
              type="checkbox"
              checked={shSettings.enabled}
              onChange={(e) => setShSettings({ ...shSettings, enabled: e.target.checked })}
              className="accent-indigo-500 w-4 h-4"
            />
          </label>
          <label className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between">
            <span>Automatic Mode</span>
            <input
              type="checkbox"
              checked={shSettings.auto_mode}
              onChange={(e) => setShSettings({ ...shSettings, auto_mode: e.target.checked })}
              className="accent-indigo-500 w-4 h-4"
            />
          </label>
          <div>
            <label className="block text-[#94A3B8] mb-1">Cooldown Period (sec)</label>
            <input
              type="number"
              min={10}
              value={shSettings.cooldown_seconds}
              onChange={(e) => setShSettings({ ...shSettings, cooldown_seconds: Number(e.target.value) })}
              className="glass-input w-full px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[#94A3B8] mb-1">Max Retry Count</label>
            <input
              type="number"
              min={1}
              max={10}
              value={shSettings.max_retries}
              onChange={(e) => setShSettings({ ...shSettings, max_retries: Number(e.target.value) })}
              className="glass-input w-full px-3 py-2 tabular-nums"
            />
          </div>
        </div>
        <button onClick={saveSelfHealing} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 text-xs font-semibold text-white">
          <Save className="w-3.5 h-3.5" /> Save Self-Healing Settings
        </button>
      </div>

      {/* DevOps Integrations Configuration (Secrets Never Exposed) */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Plug className="w-4 h-4 text-sky-400" /> Infrastructure & DevOps Integrations
          </div>
          <span className="text-[11px] text-[#64748B]">API tokens, passwords, and SSH keys are managed securely via environment variables only.</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {integrations.map((intg, idx) => (
            <div key={intg.key} className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{intg.display_name}</span>
                <StatusBadge value={intg.connected ? "live" : "demo"} />
              </div>
              {intg.endpoint_url !== null && (
                <div>
                  <label className="block text-[#64748B] mb-1">Endpoint URL</label>
                  <input
                    value={intg.endpoint_url || ""}
                    onChange={(e) => {
                      const next = [...integrations];
                      next[idx] = { ...intg, endpoint_url: e.target.value };
                      setIntegrations(next);
                    }}
                    className="glass-input w-full px-3 py-1.5 font-mono"
                  />
                </div>
              )}
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-[#94A3B8]">
                  <input
                    type="checkbox"
                    checked={intg.is_enabled}
                    onChange={(e) => {
                      const next = [...integrations];
                      next[idx] = { ...intg, is_enabled: e.target.checked };
                      setIntegrations(next);
                    }}
                    className="accent-indigo-500"
                  />
                  Enabled
                </label>
                <button
                  onClick={() => saveIntegrationEndpoint(intg.key, intg.endpoint_url || "", intg.is_enabled)}
                  className="px-3 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] font-medium"
                >
                  Update
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
