import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Box, Cpu, HardDrive, ShieldCheck, Terminal } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { Server } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

export const ServerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get(`/api/servers/${id}/details`)
      .then((res) => setData(res.data))
      .catch(() => toast.error("Failed to load server details."))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <LoadingSkeleton className="h-96" />;
  if (!data) return <div className="text-sm text-[#94A3B8]">Server not found.</div>;

  const srv: Server = data.server;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/inventory")}
            className="p-2 rounded-xl bg-white/[0.05] border border-white/10 hover:bg-white/[0.1]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-semibold">{srv.hostname}</h1>
              <StatusBadge value={srv.status} />
              {srv.is_demo && <StatusBadge value="demo" dot={false} />}
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5 font-mono">
              {srv.server_code} · {srv.ip_address} · {srv.os_name} · {srv.environment} ({srv.region})
            </p>
          </div>
        </div>
      </div>

      {/* Resource Specs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <div className="text-xs text-[#94A3B8] flex items-center gap-1.5"><Cpu className="w-3.5 h-3.5 text-indigo-400" /> CPU Usage</div>
          <div className="text-2xl font-semibold mt-1 tabular-nums">{srv.cpu_usage}%</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">{srv.cpu_cores} vCPU Cores</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-xs text-[#94A3B8] flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5 text-violet-400" /> Memory Usage</div>
          <div className="text-2xl font-semibold mt-1 tabular-nums">{srv.ram_usage}%</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">{srv.memory_gb} GB RAM</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-xs text-[#94A3B8]">Disk Utilization</div>
          <div className="text-2xl font-semibold mt-1 tabular-nums">{srv.disk_usage}%</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">{srv.disk_gb} GB Volume</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-xs text-[#94A3B8]">Network I/O</div>
          <div className="text-lg font-semibold mt-1 tabular-nums">
            {srv.network_in_mbps} / {srv.network_out_mbps} Mbps
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Ingress / Egress</div>
        </div>
      </div>

      {/* Resource Utilization Chart */}
      <div className="glass-card p-5">
        <h2 className="text-base font-semibold mb-4">Resource Utilization History</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.metrics_history}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 11 }} />
              <YAxis stroke="#64748B" tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ backgroundColor: "#0D1220", borderColor: "rgba(255,255,255,0.12)", borderRadius: "10px", fontSize: "12px" }} />
              <Area type="monotone" dataKey="cpu_usage" name="CPU %" stroke="#6366F1" fill="#6366F1" fillOpacity={0.2} />
              <Area type="monotone" dataKey="ram_usage" name="RAM %" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.18} />
              <Area type="monotone" dataKey="disk_usage" name="Disk %" stroke="#10B981" fill="#10B981" fillOpacity={0.12} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Running Containers */}
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2"><Box className="w-4 h-4 text-sky-400" /> Containers on Host</h3>
          {data.containers.length === 0 ? (
            <div className="text-xs text-[#64748B]">No containers reported for this host.</div>
          ) : (
            <div className="space-y-2">
              {data.containers.map((c: any) => (
                <div key={c.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-white">{c.name}</div>
                    <div className="text-[11px] font-mono text-[#64748B]">{c.image}</div>
                  </div>
                  <StatusBadge value={c.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Incidents */}
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold mb-3">Incidents</h3>
          {data.incidents.length === 0 ? (
            <div className="text-xs text-[#64748B]">No incidents recorded for this server.</div>
          ) : (
            <div className="space-y-2">
              {data.incidents.map((inc: any) => (
                <div key={inc.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-indigo-300">{inc.incident_code}</span>
                    <StatusBadge value={inc.status} />
                  </div>
                  <p className="mt-1 text-[#94A3B8]">{inc.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Logs */}
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2"><Terminal className="w-4 h-4 text-indigo-400" /> Recent Host Logs</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {data.logs.length === 0 ? (
              <div className="text-xs text-[#64748B]">No recent logs.</div>
            ) : (
              data.logs.map((l: any) => (
                <div key={l.id} className="p-2.5 rounded-lg bg-[#080B14] border border-white/[0.06] text-xs">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span>{l.source} / {l.component}</span>
                    <StatusBadge value={l.severity} dot={false} />
                  </div>
                  <p className="mt-1 text-[#E2E8F0]">{l.message}</p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Automation & Recovery History */}
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Automation & Recovery History</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {data.recovery_history.length === 0 && data.automation_history.length === 0 ? (
              <div className="text-xs text-[#64748B]">No automation or recovery records yet.</div>
            ) : (
              <>
                {data.recovery_history.map((r: any) => (
                  <div key={`r-${r.id}`} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs flex items-center justify-between">
                    <div>
                      <div className="font-medium">{r.action_taken}</div>
                      <div className="text-[11px] text-[#64748B]">{r.recovery_code} · {r.mechanism}</div>
                    </div>
                    <StatusBadge value={r.status} />
                  </div>
                ))}
                {data.automation_history.map((a: any) => (
                  <div key={`a-${a.id}`} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs flex items-center justify-between">
                    <div>
                      <div className="font-medium">{a.playbook_name}</div>
                      <div className="text-[11px] text-[#64748B]">{a.execution_code} · {a.execution_mode}</div>
                    </div>
                    <StatusBadge value={a.status} />
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
