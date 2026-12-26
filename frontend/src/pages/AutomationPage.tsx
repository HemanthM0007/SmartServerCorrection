import React, { useCallback, useEffect, useState } from "react";
import { Bot, Play, Shield, ShieldCheck, Terminal, ToggleLeft, ToggleRight } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { AutomationExecution, AutomationPlaybook, RecoveryHistoryItem, RecoveryPolicy, Server } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

export const AutomationPage: React.FC = () => {
  const [tab, setTab] = useState<"playbooks" | "healing" | "history">("playbooks");
  const [playbooks, setPlaybooks] = useState<AutomationPlaybook[]>([]);
  const [executions, setExecutions] = useState<AutomationExecution[]>([]);
  const [policies, setPolicies] = useState<RecoveryPolicy[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryHistoryItem[]>([]);
  const [servers, setServers] = useState<Server[]>([]);
  const [engineCfg, setEngineCfg] = useState({ enabled: true, auto_mode: true, cooldown_seconds: 300, max_retries: 3 });
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [activeLogs, setActiveLogs] = useState<{ title: string; logs: string } | null>(null);
  const [runningSlug, setRunningSlug] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [pbRes, exRes, polRes, recRes, srvRes, cfgRes] = await Promise.all([
        api.get<AutomationPlaybook[]>("/api/automation/playbooks"),
        api.get<AutomationExecution[]>("/api/automation/history"),
        api.get<RecoveryPolicy[]>("/api/recovery/policies"),
        api.get<RecoveryHistoryItem[]>("/api/recovery/history"),
        api.get<Server[]>("/api/servers"),
        api.get("/api/recovery/settings"),
      ]);
      setPlaybooks(pbRes.data);
      setExecutions(exRes.data);
      setPolicies(polRes.data);
      setRecoveries(recRes.data);
      setServers(srvRes.data);
      setEngineCfg(cfgRes.data);
    } catch {
      toast.error("Failed to load automation center.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRunPlaybook = async (pb: AutomationPlaybook) => {
    const target = selectedTargets[pb.slug] || servers[0]?.hostname;
    if (!target) {
      toast.error("Select a target server first.");
      return;
    }
    if (pb.requires_confirmation) {
      const ok = window.confirm(
        `Confirm executing validated playbook "${pb.name}" (${pb.playbook_file}) on target server "${target}"?`
      );
      if (!ok) return;
    }
    setRunningSlug(pb.slug);
    try {
      const res = await api.post<AutomationExecution>("/api/automation/execute", {
        playbook_slug: pb.slug,
        target_server: target,
        confirmed: true,
      });
      toast.success(`Playbook "${pb.name}" finished (${res.data.status}) on ${target}.`);
      setActiveLogs({ title: `${res.data.execution_code} — ${pb.name} @ ${target}`, logs: res.data.logs });
      await loadAll();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Execution failed.");
    } finally {
      setRunningSlug(null);
    }
  };

  const toggleEngineField = async (field: "enabled" | "auto_mode") => {
    const updated = { ...engineCfg, [field]: !engineCfg[field] };
    await api.put("/api/recovery/settings", updated);
    setEngineCfg(updated);
    toast.success("Self-healing engine configuration updated.");
  };

  const togglePolicy = async (pol: RecoveryPolicy) => {
    await api.put(`/api/recovery/policies/${pol.id}`, { is_enabled: !pol.is_enabled });
    toast.success(`Policy "${pol.name}" ${!pol.is_enabled ? "enabled" : "disabled"}.`);
    await loadAll();
  };

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Automation & Self-Healing Center</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Execute predefined, validated Ansible playbooks and govern rule-based automated recovery policies.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => toggleEngineField("enabled")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              engineCfg.enabled
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-slate-500/15 text-slate-300 border-slate-500/30"
            }`}
          >
            {engineCfg.enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
            Self-Healing: {engineCfg.enabled ? "ENABLED" : "DISABLED"}
          </button>
          <button
            onClick={() => toggleEngineField("auto_mode")}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              engineCfg.auto_mode
                ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                : "bg-amber-500/15 text-amber-300 border-amber-500/30"
            }`}
          >
            Mode: {engineCfg.auto_mode ? "Automatic" : "Manual Approval"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setTab("playbooks")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "playbooks" ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08]"
          }`}
        >
          <Bot className="w-4 h-4" /> Ansible Playbooks ({playbooks.length})
        </button>
        <button
          onClick={() => setTab("healing")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "healing" ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08]"
          }`}
        >
          <ShieldCheck className="w-4 h-4" /> Recovery Policies & Logs ({recoveries.length})
        </button>
        <button
          onClick={() => setTab("history")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "history" ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08]"
          }`}
        >
          <Terminal className="w-4 h-4" /> Playbook Execution History ({executions.length})
        </button>
      </div>

      {/* Playbooks Grid */}
      {tab === "playbooks" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {playbooks.map((pb) => (
            <div key={pb.id} className="glass-card glass-card-hover p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{pb.name}</h3>
                    <span className="text-[11px] font-mono text-indigo-300">{pb.playbook_file}</span>
                  </div>
                  <StatusBadge value={pb.risk_level === "high" ? "critical" : pb.risk_level === "medium" ? "warning" : "low"} dot={false} />
                </div>
                <p className="text-xs text-[#94A3B8] mt-2">{pb.description}</p>
              </div>

              <div className="space-y-3 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>Last Status: {pb.last_status || "never"}</span>
                  <span>Duration: {pb.last_duration_seconds ? `${pb.last_duration_seconds}s` : "-"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedTargets[pb.slug] || servers[0]?.hostname || ""}
                    onChange={(e) => setSelectedTargets({ ...selectedTargets, [pb.slug]: e.target.value })}
                    className="glass-input flex-1 px-3 py-1.5 text-xs"
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.hostname}>{s.hostname} ({s.environment})</option>
                    ))}
                  </select>
                  <button
                    onClick={() => handleRunPlaybook(pb)}
                    disabled={runningSlug === pb.slug}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-xs font-semibold text-white transition shrink-0 disabled:opacity-60"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {runningSlug === pb.slug ? "Running..." : "Execute"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Self-Healing Policies & Recovery History */}
      {tab === "healing" && (
        <div className="space-y-6">
          <div className="glass-card p-5">
            <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Shield className="w-4 h-4 text-indigo-400" /> Rule-Based Recovery Policies
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {policies.map((p) => (
                <div key={p.id} className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white">{p.name}</div>
                    <div className="text-[11px] text-[#94A3B8] mt-0.5">
                      Trigger: {p.trigger_category} · Mechanism: <span className="text-indigo-300 uppercase">{p.action_type}</span>
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                      Max Retries: {p.max_retries} · Cooldown: {p.cooldown_seconds}s
                    </div>
                  </div>
                  <button
                    onClick={() => togglePolicy(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      p.is_enabled
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : "bg-slate-500/15 text-slate-400 border-slate-500/30"
                    }`}
                  >
                    {p.is_enabled ? "Enabled" : "Disabled"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card p-5">
            <h2 className="text-sm font-semibold mb-3">Self-Healing Recovery Logs</h2>
            <div className="space-y-2.5">
              {recoveries.map((r) => (
                <div key={r.id} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-indigo-300">{r.recovery_code}</span>
                      <span className="text-xs font-semibold text-white">{r.server_name}</span>
                      <StatusBadge value={r.status} />
                      {r.is_demo && <StatusBadge value="demo" dot={false} />}
                    </div>
                    <div className="text-xs text-[#E2E8F0] mt-1">{r.action_taken}</div>
                    {r.verification_result && (
                      <div className="text-[11px] text-emerald-300 mt-0.5">Verification: {r.verification_result}</div>
                    )}
                  </div>
                  <button
                    onClick={() => setActiveLogs({ title: `${r.recovery_code} — ${r.policy_name}`, logs: r.logs })}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs self-start sm:self-center shrink-0"
                  >
                    View Logs
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Automation Execution History */}
      {tab === "history" && (
        <div className="glass-card p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                <th className="py-3 pr-4">Execution ID</th>
                <th className="py-3 pr-4">Playbook</th>
                <th className="py-3 pr-4">Target</th>
                <th className="py-3 pr-4">Mode</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Duration</th>
                <th className="py-3 pr-4">Triggered By</th>
                <th className="py-3 text-right">Logs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {executions.map((ex) => (
                <tr key={ex.id}>
                  <td className="py-3 pr-4 font-mono text-indigo-300">{ex.execution_code}</td>
                  <td className="py-3 pr-4 font-medium text-white">{ex.playbook_name}</td>
                  <td className="py-3 pr-4">{ex.target_server}</td>
                  <td className="py-3 pr-4"><StatusBadge value={ex.execution_mode} dot={false} /></td>
                  <td className="py-3 pr-4"><StatusBadge value={ex.status} /></td>
                  <td className="py-3 pr-4 tabular-nums">{ex.duration_seconds ? `${ex.duration_seconds}s` : "-"}</td>
                  <td className="py-3 pr-4 text-[#94A3B8]">{ex.triggered_by}</td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => setActiveLogs({ title: `${ex.execution_code} — ${ex.playbook_name}`, logs: ex.logs })}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Live Output / Logs Panel */}
      {activeLogs && (
        <div className="glass-card p-5 space-y-3 border-indigo-500/30">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-400" /> {activeLogs.title}
            </h3>
            <button onClick={() => setActiveLogs(null)} className="text-xs text-[#94A3B8] hover:text-white">
              Close
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-[#080B14] border border-white/10 text-xs font-mono text-emerald-300 overflow-x-auto max-h-72 whitespace-pre-wrap">
            {activeLogs.logs}
          </pre>
        </div>
      )}
    </div>
  );
};
