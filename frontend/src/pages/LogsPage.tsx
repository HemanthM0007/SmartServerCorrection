import React, { useCallback, useEffect, useState } from "react";
import { FileText, RefreshCw, Search, Shield, X } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { AuditLogItem, SystemLogItem } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

export const LogsPage: React.FC = () => {
  const [tab, setTab] = useState<"system" | "audit">("system");
  const [logs, setLogs] = useState<SystemLogItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [severity, setSeverity] = useState("all");
  const [source, setSource] = useState("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [selectedLog, setSelectedLog] = useState<SystemLogItem | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    try {
      const [sysRes, audRes] = await Promise.all([
        api.get<SystemLogItem[]>("/api/logs", {
          params: {
            severity,
            source,
            search: search.trim() || undefined,
            date_from: dateFrom || undefined,
          },
        }),
        api.get<AuditLogItem[]>("/api/audit-logs"),
      ]);
      setLogs(sysRes.data);
      setAuditLogs(audRes.data);
    } catch {
      toast.error("Failed to load logs.");
    } finally {
      setLoading(false);
    }
  }, [severity, source, search, dateFrom]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(loadLogs, 5000);
    return () => clearInterval(t);
  }, [autoRefresh, loadLogs]);

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Logs & Events</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Centralized telemetry stream and immutable security audit trail.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setAutoRefresh((a) => !a)}
            className={`px-3 py-2 rounded-xl text-xs font-medium border ${
              autoRefresh ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" : "bg-white/[0.04] text-[#94A3B8] border-white/10"
            }`}
          >
            Auto-Refresh: {autoRefresh ? "ON (5s)" : "OFF"}
          </button>
          <button
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs hover:bg-white/[0.1]"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab("system")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "system" ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08]"
          }`}
        >
          <FileText className="w-4 h-4" /> Infrastructure Logs ({logs.length})
        </button>
        <button
          onClick={() => setTab("audit")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border ${
            tab === "audit" ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08]"
          }`}
        >
          <Shield className="w-4 h-4" /> Audit Logs ({auditLogs.length})
        </button>
      </div>

      {tab === "system" && (
        <>
          <div className="glass-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search message, host, component..."
                className="glass-input w-full pl-8 pr-3 py-2"
              />
            </div>
            <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="glass-input px-3 py-2">
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="error">Error</option>
              <option value="warning">Warning</option>
              <option value="info">Information</option>
            </select>
            <select value={source} onChange={(e) => setSource(e.target.value)} className="glass-input px-3 py-2">
              <option value="all">All Sources</option>
              <option value="prometheus">Prometheus</option>
              <option value="self-healing">Self-Healing Engine</option>
              <option value="ansible">Ansible</option>
              <option value="docker">Docker</option>
              <option value="kubernetes">Kubernetes</option>
              <option value="jenkins">Jenkins</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="glass-input px-3 py-2"
            />
          </div>

          <div className="glass-card p-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                  <th className="py-2.5 pr-4">Timestamp</th>
                  <th className="py-2.5 pr-4">Source</th>
                  <th className="py-2.5 pr-4">Server</th>
                  <th className="py-2.5 pr-4">Component</th>
                  <th className="py-2.5 pr-4">Severity</th>
                  <th className="py-2.5">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {logs.map((l) => (
                  <tr key={l.id} onClick={() => setSelectedLog(l)} className="hover:bg-white/[0.03] cursor-pointer">
                    <td className="py-3 pr-4 font-mono text-[#64748B] whitespace-nowrap">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 font-medium text-indigo-300">{l.source}</td>
                    <td className="py-3 pr-4">{l.server_name}</td>
                    <td className="py-3 pr-4 font-mono text-[#94A3B8]">{l.component}</td>
                    <td className="py-3 pr-4"><StatusBadge value={l.severity === "error" ? "critical" : l.severity} /></td>
                    <td className="py-3 text-[#E2E8F0]">{l.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "audit" && (
        <div className="glass-card p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 pr-4">Actor</th>
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5 pr-4">Resource</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="py-3 pr-4 font-mono text-[#64748B] whitespace-nowrap">
                    {new Date(a.created_at).toLocaleString()}
                  </td>
                  <td className="py-3 pr-4 text-white">{a.actor_email}</td>
                  <td className="py-3 pr-4 font-mono text-indigo-300">{a.action}</td>
                  <td className="py-3 pr-4 text-[#94A3B8]">{a.resource_type} {a.resource_id ? `(${a.resource_id})` : ""}</td>
                  <td className="py-3 pr-4"><StatusBadge value={a.status} /></td>
                  <td className="py-3 text-[#E2E8F0]">{a.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Log Details Drawer */}
      {selectedLog && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-[#0D1220]/95 backdrop-blur-xl border-l border-white/10 p-6 shadow-2xl overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="text-sm font-semibold">Log Event Details</h3>
            <button onClick={() => setSelectedLog(null)} className="text-[#94A3B8] hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-3 text-xs">
            <div><span className="text-[#64748B] block">Timestamp</span>{new Date(selectedLog.timestamp).toISOString()}</div>
            <div><span className="text-[#64748B] block">Source & Component</span>{selectedLog.source} / {selectedLog.component}</div>
            <div><span className="text-[#64748B] block">Server</span>{selectedLog.server_name}</div>
            <div><span className="text-[#64748B] block mb-1">Severity</span><StatusBadge value={selectedLog.severity === "error" ? "critical" : selectedLog.severity} /></div>
            <div>
              <span className="text-[#64748B] block mb-1">Message</span>
              <p className="p-3 rounded-xl bg-[#080B14] border border-white/10 text-[#F8FAFC]">{selectedLog.message}</p>
            </div>
            <div>
              <span className="text-[#64748B] block mb-1">Metadata</span>
              <pre className="p-3 rounded-xl bg-[#080B14] border border-white/10 font-mono text-[11px] text-indigo-300 overflow-x-auto">
                {JSON.stringify(selectedLog.metadata_json, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
