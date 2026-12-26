import React, { useCallback, useEffect, useState } from "react";
import { Check, Plus, ShieldCheck, X, Zap } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Incident, Server } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

const CATEGORIES = [
  "High CPU usage",
  "High memory usage",
  "Disk exhaustion",
  "Server unavailable",
  "Container failure",
  "Kubernetes pod failure",
  "Network anomaly",
  "Application health check failure",
];

export const IncidentsPage: React.FC = () => {
  const { environment, refreshNotifications } = useApp();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [servers, setServers] = useState<Server[]>([]);
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [simScenario, setSimScenario] = useState<"high_cpu" | "container_failure" | "high_memory" | "pod_crash">("high_cpu");
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<any>(null);

  const [newForm, setNewForm] = useState({
    server_name: "",
    category: "High CPU usage",
    severity: "high",
    description: "",
    root_cause: "",
    environment: "production",
  });

  const loadData = useCallback(async () => {
    try {
      const [incRes, srvRes] = await Promise.all([
        api.get<Incident[]>("/api/incidents", {
          params: { severity: severityFilter, status: statusFilter, environment },
        }),
        api.get<Server[]>("/api/servers"),
      ]);
      setIncidents(incRes.data);
      setServers(srvRes.data);
      if (srvRes.data.length && !newForm.server_name) {
        setNewForm((f) => ({ ...f, server_name: srvRes.data[0].hostname }));
      }
    } catch {
      toast.error("Failed to load incidents.");
    } finally {
      setLoading(false);
    }
  }, [severityFilter, statusFilter, environment]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAcknowledge = async (id: number) => {
    await api.post(`/api/incidents/${id}/acknowledge`);
    toast.info("Incident acknowledged.");
    await loadData();
  };

  const handleClose = async (id: number) => {
    await api.post(`/api/incidents/${id}/close`);
    toast.success("Incident closed.");
    await loadData();
  };

  const handleRecover = async (inc: Incident) => {
    try {
      const res = await api.post("/api/recovery/manual", {
        incident_id: inc.id,
        server_name: inc.server_name,
        mechanism: inc.category.toLowerCase().includes("container")
          ? "docker"
          : inc.category.toLowerCase().includes("pod")
          ? "kubernetes"
          : "ansible",
      });
      toast.success(`Recovery ${res.data.recovery_code}: ${res.data.status}`);
      await Promise.all([loadData(), refreshNotifications()]);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Manual recovery failed.");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/incidents", newForm);
      toast.success("Incident created.");
      setCreateOpen(false);
      setNewForm((f) => ({ ...f, description: "", root_cause: "" }));
      await Promise.all([loadData(), refreshNotifications()]);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Failed to create incident.");
    }
  };

  const handleSimulate = async () => {
    setSimulating(true);
    try {
      const res = await api.post("/api/recovery/simulate-failure", { scenario: simScenario });
      setSimResult(res.data);
      toast.success(`[DEMO] Simulated ${simScenario.replace("_", " ")} recovered in ${res.data.recovery.duration_seconds}s.`);
      await Promise.all([loadData(), refreshNotifications()]);
    } catch {
      toast.error("Simulation failed.");
    } finally {
      setSimulating(false);
    }
  };

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Incident Management</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Track fault lifecycle from detection through automated self-healing verification and closure.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={simScenario}
            onChange={(e) => setSimScenario(e.target.value as any)}
            className="glass-input px-3 py-2 text-xs"
          >
            <option value="high_cpu">Demo: High CPU Spike</option>
            <option value="container_failure">Demo: Container Crash</option>
            <option value="high_memory">Demo: Memory Exhaustion</option>
            <option value="pod_crash">Demo: K8s Pod CrashLoop</option>
          </select>
          <button
            onClick={handleSimulate}
            disabled={simulating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600/80 hover:bg-violet-500 text-xs font-semibold text-white transition"
          >
            <Zap className="w-3.5 h-3.5" /> {simulating ? "Simulating..." : "Simulate Infrastructure Failure"}
          </button>
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-xs font-semibold text-white transition"
          >
            <Plus className="w-3.5 h-3.5" /> Log Incident
          </button>
        </div>
      </div>

      {/* Simulation Result Banner */}
      {simResult && (
        <div className="glass-card p-5 border-violet-500/40 bg-violet-500/[0.06] space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <StatusBadge value="demo" />
              <span className="text-sm font-semibold text-white">Self-Healing Demonstration Completed</span>
            </div>
            <button onClick={() => setSimResult(null)} className="text-xs text-[#94A3B8] hover:text-white">
              Dismiss
            </button>
          </div>
          <p className="text-xs text-violet-200">{simResult.notice}</p>
          <pre className="p-3 rounded-xl bg-[#080B14] border border-white/10 text-[11px] font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap">
            {simResult.recovery.logs}
          </pre>
        </div>
      )}

      {/* Filters */}
      <div className="glass-card p-4 flex flex-wrap items-center gap-3">
        <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="glass-input px-3 py-2 text-xs">
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="glass-input px-3 py-2 text-xs">
          <option value="all">All Lifecycle Stages</option>
          <option value="detected">Detected</option>
          <option value="investigating">Investigating</option>
          <option value="recovery_initiated">Recovery Initiated</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      {/* Incidents List */}
      <div className="space-y-3">
        {incidents.length === 0 ? (
          <div className="glass-card p-10 text-center text-sm text-[#64748B]">No incidents match the selected filters.</div>
        ) : (
          incidents.map((inc) => (
            <div key={inc.id} className="glass-card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-indigo-300 font-semibold">{inc.incident_code}</span>
                    <span className="text-sm font-semibold text-white">{inc.server_name}</span>
                    {inc.target_resource && (
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/[0.05] text-[#94A3B8]">
                        {inc.target_resource}
                      </span>
                    )}
                    <StatusBadge value={inc.severity} />
                    <StatusBadge value={inc.status} />
                    {inc.is_demo && <StatusBadge value="demo" dot={false} />}
                  </div>
                  <p className="text-sm text-[#E2E8F0]">{inc.description}</p>
                  <div className="text-xs text-[#64748B] flex flex-wrap gap-4">
                    <span>Category: <strong className="text-[#94A3B8]">{inc.category}</strong></span>
                    <span>Detected: {new Date(inc.detected_at).toLocaleString()}</span>
                    {inc.resolution_seconds && <span>MTTR: <strong className="text-emerald-400 tabular-nums">{inc.resolution_seconds}s</strong></span>}
                  </div>
                  {inc.root_cause && (
                    <div className="text-xs text-[#94A3B8]">
                      <strong>Root Cause:</strong> {inc.root_cause}
                    </div>
                  )}
                  {inc.recovery_action && (
                    <div className="text-xs text-emerald-300">
                      <strong>Recovery Action:</strong> {inc.recovery_action} ({inc.recovery_status})
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {inc.status === "detected" && (
                    <button
                      onClick={() => handleAcknowledge(inc.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium"
                    >
                      <Check className="w-3.5 h-3.5" /> Acknowledge
                    </button>
                  )}
                  {inc.status !== "resolved" && inc.status !== "closed" && (
                    <button
                      onClick={() => handleRecover(inc)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 text-xs font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Trigger Recovery
                    </button>
                  )}
                  {inc.status !== "closed" && (
                    <button
                      onClick={() => handleClose(inc.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-medium"
                    >
                      Close
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Incident Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">Report New Incident</h2>
              <button onClick={() => setCreateOpen(false)} className="text-[#94A3B8] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">Server</label>
                <select
                  value={newForm.server_name}
                  onChange={(e) => setNewForm({ ...newForm, server_name: e.target.value })}
                  className="glass-input w-full px-3 py-2"
                >
                  {servers.map((s) => (
                    <option key={s.id} value={s.hostname}>{s.hostname} ({s.environment})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Category</label>
                  <select
                    value={newForm.category}
                    onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                    className="glass-input w-full px-3 py-2"
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Severity</label>
                  <select
                    value={newForm.severity}
                    onChange={(e) => setNewForm({ ...newForm, severity: e.target.value })}
                    className="glass-input w-full px-3 py-2"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Description</label>
                <textarea
                  required
                  rows={3}
                  value={newForm.description}
                  onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
                  placeholder="Describe the observed failure..."
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Root Cause (optional)</label>
                <input
                  value={newForm.root_cause}
                  onChange={(e) => setNewForm({ ...newForm, root_cause: e.target.value })}
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl bg-white/[0.05]">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-500 text-white font-semibold">Create Incident</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
