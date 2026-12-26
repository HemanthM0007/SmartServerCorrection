import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Radio, Save, Sliders } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { MonitoringThreshold } from "../types";
import { StatusBadge } from "../components/StatusBadge";

export const LiveMonitoringPage: React.FC = () => {
  const { environment, monitoringMode, setMonitoringMode } = useApp();
  const { token } = useAuth();

  const [servers, setServers] = useState<any[]>([]);
  const [containers, setContainers] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [thresholds, setThresholds] = useState<MonitoringThreshold[]>([]);
  const [isDemoData, setIsDemoData] = useState(true);
  const [promConnected, setPromConnected] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [savingThresholds, setSavingThresholds] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const loadSnapshot = useCallback(async () => {
    try {
      const [metricsRes, histRes, threshRes] = await Promise.all([
        api.get("/api/monitoring/metrics", { params: { environment } }),
        api.get("/api/monitoring/history"),
        api.get<MonitoringThreshold[]>("/api/monitoring/thresholds"),
      ]);
      setServers(metricsRes.data.servers || []);
      setContainers(metricsRes.data.containers || []);
      setIsDemoData(Boolean(metricsRes.data.is_demo_data));
      setPromConnected(Boolean(metricsRes.data.prometheus_connected));
      setHistory(histRes.data || []);
      setThresholds(threshRes.data || []);
    } catch {
      toast.error("Failed to load monitoring stream.");
    }
  }, [environment]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  // WebSocket live streaming every 4 seconds
  useEffect(() => {
    if (!token) return;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws/monitoring?token=${encodeURIComponent(token)}&environment=${environment}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        setIsDemoData(Boolean(msg.is_demo_data));
        setPromConnected(Boolean(msg.prometheus_connected));
        if (msg.servers) {
          setServers(msg.servers);
          const avgCpu =
            msg.servers.reduce((acc: number, s: any) => acc + (s.cpu_usage || 0), 0) /
            Math.max(1, msg.servers.length);
          const avgRam =
            msg.servers.reduce((acc: number, s: any) => acc + (s.ram_usage || 0), 0) /
            Math.max(1, msg.servers.length);
          const avgNetIn =
            msg.servers.reduce((acc: number, s: any) => acc + (s.network_in_mbps || 0), 0) /
            Math.max(1, msg.servers.length);
          const avgNetOut =
            msg.servers.reduce((acc: number, s: any) => acc + (s.network_out_mbps || 0), 0) /
            Math.max(1, msg.servers.length);

          setHistory((prev) => [
            ...prev.slice(-29),
            {
              time: new Date().toLocaleTimeString(),
              cpu_usage: Number(avgCpu.toFixed(2)),
              ram_usage: Number(avgRam.toFixed(2)),
              network_in_mbps: Number(avgNetIn.toFixed(2)),
              network_out_mbps: Number(avgNetOut.toFixed(2)),
            },
          ]);
        }
        if (msg.containers) {
          setContainers(msg.containers);
        }
      } catch {
        // ignore parse errors
      }
    };

    return () => {
      ws.close();
    };
  }, [token, environment]);

  const handleModeSwitch = async (mode: "live" | "demo") => {
    await setMonitoringMode(mode);
    toast.info(`Switched monitoring to ${mode.toUpperCase()} mode.`);
    await loadSnapshot();
  };

  const handleThresholdChange = (name: string, field: "warning_threshold" | "critical_threshold", val: number) => {
    setThresholds((prev) => prev.map((t) => (t.metric_name === name ? { ...t, [field]: val } : t)));
  };

  const saveThresholds = async () => {
    setSavingThresholds(true);
    try {
      const payload = thresholds.map((t) => ({
        metric_name: t.metric_name,
        warning_threshold: Number(t.warning_threshold),
        critical_threshold: Number(t.critical_threshold),
      }));
      const res = await api.put<MonitoringThreshold[]>("/api/monitoring/thresholds", payload);
      setThresholds(res.data);
      toast.success("Monitoring thresholds updated.");
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Invalid threshold values.");
    } finally {
      setSavingThresholds(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">Live Monitoring</h1>
            <StatusBadge value={isDemoData ? "demo" : "live"} />
            <span className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
              <Radio className={`w-3.5 h-3.5 ${wsConnected ? "text-emerald-400 animate-pulse" : "text-[#64748B]"}`} />
              {wsConnected ? "WebSocket Stream (4s)" : "Polling"}
            </span>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            Prometheus + Node Exporter + cAdvisor telemetry stream. Prometheus status:{" "}
            <span className={promConnected ? "text-emerald-400" : "text-amber-400"}>
              {promConnected ? "Connected" : "Unreachable (Demo fallback active)"}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white/[0.04] p-1 rounded-xl border border-white/[0.08] self-start">
          <button
            onClick={() => handleModeSwitch("live")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              monitoringMode === "live" ? "bg-emerald-500 text-white" : "text-[#94A3B8] hover:text-white"
            }`}
          >
            LIVE MODE
          </button>
          <button
            onClick={() => handleModeSwitch("demo")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              monitoringMode === "demo" ? "bg-violet-500 text-white" : "text-[#94A3B8] hover:text-white"
            }`}
          >
            DEMO MODE
          </button>
        </div>
      </div>

      {isDemoData && (
        <div className="p-3.5 rounded-xl bg-violet-500/10 border border-violet-500/30 text-xs text-violet-200 flex items-center gap-2">
          <Activity className="w-4 h-4 shrink-0 text-violet-300" />
          <span>
            <strong>Demo Mode Active:</strong> Graphs and host cards below show clearly labeled simulated telemetry. Connect Prometheus & Node Exporter for live metrics.
          </span>
        </div>
      )}

      {/* Real-time Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-3">Real-Time CPU & Memory Utilization (%)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} stroke="#64748B" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: "#0D1220", borderColor: "rgba(255,255,255,0.12)", borderRadius: "10px", fontSize: "12px" }} />
                <Area type="monotone" dataKey="cpu_usage" name="CPU %" stroke="#6366F1" fill="#6366F1" fillOpacity={0.22} isAnimationActive={false} />
                <Area type="monotone" dataKey="ram_usage" name="RAM %" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.18} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-3">Network Throughput (Mbps)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: "#0D1220", borderColor: "rgba(255,255,255,0.12)", borderRadius: "10px", fontSize: "12px" }} />
                <Area type="monotone" dataKey="network_in_mbps" name="Ingress Mbps" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.2} isAnimationActive={false} />
                <Area type="monotone" dataKey="network_out_mbps" name="Egress Mbps" stroke="#10B981" fill="#10B981" fillOpacity={0.16} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Host Telemetry Grid & Container cAdvisor Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold mb-4">Node Exporter Host Metrics</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {servers.map((s) => (
              <div key={s.hostname} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-white">{s.hostname}</span>
                  <StatusBadge value={s.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <div className="text-[10px] text-[#64748B]">CPU</div>
                    <div className="font-semibold text-indigo-300">{s.cpu_usage}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#64748B]">RAM</div>
                    <div className="font-semibold text-violet-300">{s.ram_usage}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#64748B]">DISK</div>
                    <div className="font-semibold text-emerald-300">{s.disk_usage}%</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-3">cAdvisor Container CPU %</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={containers} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis type="number" stroke="#64748B" tick={{ fontSize: 10 }} />
                <YAxis dataKey="name" type="category" width={110} stroke="#94A3B8" tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: "#0D1220", borderColor: "rgba(255,255,255,0.12)", borderRadius: "10px", fontSize: "12px" }} />
                <Bar dataKey="cpu_percent" name="CPU %" fill="#6366F1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Configurable Warning & Critical Thresholds */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold">Alert & Self-Healing Thresholds</h2>
              <p className="text-xs text-[#94A3B8]">Configure warning and critical levels evaluated across monitored hosts.</p>
            </div>
          </div>
          <button
            onClick={saveThresholds}
            disabled={savingThresholds}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-xs font-semibold text-white transition"
          >
            <Save className="w-3.5 h-3.5" /> {savingThresholds ? "Saving..." : "Save Thresholds"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {thresholds.map((t) => (
            <div key={t.id} className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                {t.metric_name} ({t.unit})
              </div>
              <div>
                <label className="block text-[11px] text-amber-400 mb-1">Warning Threshold</label>
                <input
                  type="number"
                  value={t.warning_threshold}
                  onChange={(e) => handleThresholdChange(t.metric_name, "warning_threshold", Number(e.target.value))}
                  className="glass-input w-full px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-rose-400 mb-1">Critical Threshold</label>
                <input
                  type="number"
                  value={t.critical_threshold}
                  onChange={(e) => handleThresholdChange(t.metric_name, "critical_threshold", Number(e.target.value))}
                  className="glass-input w-full px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
