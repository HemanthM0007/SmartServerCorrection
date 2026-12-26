import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bot,
  Box,
  CheckCircle2,
  Cpu,
  HardDrive,
  Server,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { KpiCard } from "../components/KpiCard";
import { StatusBadge } from "../components/StatusBadge";
import { DashboardSkeleton } from "../components/LoadingSkeleton";

interface OverviewData {
  mode: string;
  kpis: {
    total_servers: number;
    healthy_servers: number;
    warning_servers: number;
    critical_servers: number;
    offline_servers: number;
    active_containers: number;
    avg_cpu_usage: number;
    avg_memory_usage: number;
    active_incidents: number;
    successful_recoveries: number;
  };
  health_distribution: { name: string; value: number; color: string }[];
  timeseries: {
    time: string;
    cpu: number;
    memory: number;
    disk: number;
    network: number;
    availability: number;
  }[];
  recent_incidents: {
    id: number;
    incident_code: string;
    server_name: string;
    severity: string;
    description: string;
    detected_at: string;
    status: string;
    recovery_status: string;
    is_demo: boolean;
  }[];
  recent_activity: {
    id: string;
    type: string;
    title: string;
    target: string;
    status: string;
    is_demo: boolean;
    timestamp: string;
  }[];
}

export const OverviewPage: React.FC = () => {
  const { environment, refreshNotifications } = useApp();
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartTab, setChartTab] = useState<"resources" | "network" | "availability">("resources");
  const [simulating, setSimulating] = useState(false);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await api.get<OverviewData>("/api/dashboard/overview", { params: { environment } });
      setData(res.data);
    } catch {
      toast.error("Failed to load overview metrics.");
    } finally {
      setLoading(false);
    }
  }, [environment]);

  useEffect(() => {
    fetchOverview();
    const timer = setInterval(fetchOverview, 10000);
    return () => clearInterval(timer);
  }, [fetchOverview]);

  const handleSimulateFailure = async () => {
    setSimulating(true);
    try {
      const res = await api.post("/api/recovery/simulate-failure", { scenario: "high_cpu" });
      toast.success(
        `[DEMO] Simulated failure (${res.data.incident.incident_code}) detected & recovered via ${res.data.recovery.mechanism}!`
      );
      await Promise.all([fetchOverview(), refreshNotifications()]);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Simulation failed.");
    } finally {
      setSimulating(false);
    }
  };

  if (loading || !data) return <DashboardSkeleton />;

  const { kpis } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">Infrastructure Overview</h1>
            <StatusBadge value={data.mode} />
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            Monitor, analyze and recover your infrastructure in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleSimulateFailure}
            disabled={simulating}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition disabled:opacity-60"
          >
            <Zap className="w-4 h-4" />
            {simulating ? "Running Recovery Demo..." : "Simulate Infrastructure Failure"}
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Servers"
          value={kpis.total_servers}
          icon={Server}
          statusColor="indigo"
          trend="Managed Fleet"
          sparkline={[6, 7, 7, 8, 8, 8, kpis.total_servers]}
        />
        <KpiCard
          title="Healthy Servers"
          value={kpis.healthy_servers}
          icon={CheckCircle2}
          statusColor="emerald"
          trend={kpis.total_servers ? `${Math.round((kpis.healthy_servers / kpis.total_servers) * 100)}% healthy` : "0%"}
          sparkline={[5, 6, 6, 7, 6, 7, kpis.healthy_servers]}
        />
        <KpiCard
          title="Critical Servers"
          value={kpis.critical_servers}
          icon={AlertOctagon}
          statusColor={kpis.critical_servers > 0 ? "rose" : "emerald"}
          trend={kpis.critical_servers > 0 ? "Action needed" : "Nominal"}
          trendPositive={kpis.critical_servers === 0}
          sparkline={[1, 0, 2, 1, 0, 0, kpis.critical_servers]}
        />
        <KpiCard
          title="Active Containers"
          value={kpis.active_containers}
          icon={Box}
          statusColor="sky"
          trend="Docker & cAdvisor"
          sparkline={[4, 5, 5, 6, 5, 5, kpis.active_containers]}
        />
        <KpiCard
          title="Average CPU Usage"
          value={`${kpis.avg_cpu_usage}%`}
          icon={Cpu}
          statusColor={kpis.avg_cpu_usage > 75 ? "amber" : "indigo"}
          trend="Real-time load"
          sparkline={data.timeseries.slice(-7).map((t) => t.cpu)}
        />
        <KpiCard
          title="Average Memory Usage"
          value={`${kpis.avg_memory_usage}%`}
          icon={HardDrive}
          statusColor={kpis.avg_memory_usage > 80 ? "amber" : "violet"}
          trend="Cluster RAM"
          sparkline={data.timeseries.slice(-7).map((t) => t.memory)}
        />
        <KpiCard
          title="Active Incidents"
          value={kpis.active_incidents}
          icon={AlertTriangle}
          statusColor={kpis.active_incidents > 0 ? "amber" : "emerald"}
          trend={kpis.active_incidents > 0 ? "Investigating" : "All clear"}
          trendPositive={kpis.active_incidents === 0}
          sparkline={[3, 2, 2, 1, 2, 1, kpis.active_incidents]}
        />
        <KpiCard
          title="Successful Recoveries"
          value={kpis.successful_recoveries}
          icon={ShieldCheck}
          statusColor="emerald"
          trend="Auto-remediated"
          sparkline={[1, 1, 2, 2, 2, 3, kpis.successful_recoveries]}
        />
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-5 lg:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold">Infrastructure Health Telemetry</h2>
              <p className="text-xs text-[#94A3B8]">
                Aggregated utilization across monitored nodes ({data.mode === "demo" ? "Demo Mode" : "Prometheus Live"})
              </p>
            </div>
            <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/[0.07]">
              {(["resources", "network", "availability"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setChartTab(tab)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition ${
                    chartTab === tab ? "bg-indigo-500 text-white" : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.timeseries}>
                <defs>
                  <linearGradient id="gradCpu" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradMem" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradDisk" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0D1220",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                {chartTab === "resources" && (
                  <>
                    <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#6366F1" fill="url(#gradCpu)" strokeWidth={2} />
                    <Area type="monotone" dataKey="memory" name="Memory %" stroke="#8B5CF6" fill="url(#gradMem)" strokeWidth={2} />
                    <Area type="monotone" dataKey="disk" name="Disk %" stroke="#10B981" fill="url(#gradDisk)" strokeWidth={1.8} />
                  </>
                )}
                {chartTab === "network" && (
                  <Area type="monotone" dataKey="network" name="Throughput (Mbps)" stroke="#38BDF8" fill="url(#gradCpu)" strokeWidth={2} />
                )}
                {chartTab === "availability" && (
                  <Area type="monotone" dataKey="availability" name="Availability %" stroke="#10B981" fill="url(#gradDisk)" strokeWidth={2} />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Server Health Distribution */}
        <div className="glass-card p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold">Server Health Distribution</h2>
            <p className="text-xs text-[#94A3B8]">Fleet condition breakdown</p>
          </div>

          <div className="h-52 my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.health_distribution}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={80}
                  paddingAngle={4}
                >
                  {data.health_distribution.map((entry, index) => (
                    <Cell key={index} fill={entry.color} stroke="transparent" />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0D1220",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {data.health_distribution.map((d) => (
              <div key={d.name} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                  <span>{d.name}</span>
                </div>
                <span className="text-sm font-semibold tabular-nums">{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Incidents & Recent Automation Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">Recent Incidents</h2>
              <p className="text-xs text-[#94A3B8]">Detected faults and recovery status</p>
            </div>
            <button onClick={() => navigate("/incidents")} className="text-xs text-indigo-400 hover:text-indigo-300 font-medium">
              View all
            </button>
          </div>
          <div className="space-y-3">
            {data.recent_incidents.length === 0 ? (
              <div className="text-xs text-[#64748B] py-8 text-center">No incidents recorded.</div>
            ) : (
              data.recent_incidents.map((inc) => (
                <div
                  key={inc.id}
                  onClick={() => navigate("/incidents")}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:border-indigo-500/30 cursor-pointer transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-indigo-300">{inc.incident_code}</span>
                      <span className="text-xs font-semibold text-white">{inc.server_name}</span>
                      {inc.is_demo && <StatusBadge value="demo" dot={false} />}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={inc.severity} />
                      <StatusBadge value={inc.recovery_status} dot={false} />
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-[#94A3B8] line-clamp-1">{inc.description}</p>
                  <div className="mt-1.5 text-[11px] text-[#64748B]">
                    Detected {new Date(inc.detected_at).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">Recent Automation Activity</h2>
              <p className="text-xs text-[#94A3B8]">Self-healing, Ansible, and Jenkins events</p>
            </div>
            <button onClick={() => navigate("/automation")} className="text-xs text-indigo-400 hover:text-indigo-300 font-medium">
              Automation Center
            </button>
          </div>
          <div className="space-y-3">
            {data.recent_activity.length === 0 ? (
              <div className="text-xs text-[#64748B] py-8 text-center">No automation activity yet.</div>
            ) : (
              data.recent_activity.map((act) => (
                <div
                  key={act.id}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-300 shrink-0">
                      {act.type === "recovery" ? <ShieldCheck className="w-4 h-4" /> : act.type === "ansible" ? <Bot className="w-4 h-4" /> : <Activity className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F8FAFC] truncate">{act.title}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        Target: <span className="text-[#94A3B8]">{act.target}</span> · {new Date(act.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {act.is_demo && <StatusBadge value="demo" dot={false} />}
                    <StatusBadge value={act.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
