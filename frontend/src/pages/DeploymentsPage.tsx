import React, { useCallback, useEffect, useState } from "react";
import { GitBranch, Play, RefreshCw, Terminal } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { DeploymentItem } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

export const DeploymentsPage: React.FC = () => {
  const [deployments, setDeployments] = useState<DeploymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pipelineName, setPipelineName] = useState("autoheal-core-api");
  const [branch, setBranch] = useState("main");
  const [env, setEnv] = useState<"development" | "staging" | "production">("staging");
  const [triggering, setTriggering] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<{ title: string; logs: string } | null>(null);

  const loadDeployments = useCallback(async () => {
    try {
      const res = await api.get<DeploymentItem[]>("/api/deployments");
      setDeployments(res.data);
    } catch {
      toast.error("Failed to fetch Jenkins deployments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeployments();
  }, [loadDeployments]);

  const handleTrigger = async (e: React.FormEvent) => {
    e.preventDefault();
    setTriggering(true);
    try {
      const res = await api.post<DeploymentItem>("/api/deployments/trigger", {
        pipeline_name: pipelineName,
        branch,
        environment: env,
      });
      toast.success(`Triggered ${res.data.pipeline_name} #${res.data.build_number}`);
      await loadDeployments();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Failed to trigger Jenkins build.");
    } finally {
      setTriggering(false);
    }
  };

  const viewLogs = async (dep: DeploymentItem) => {
    const res = await api.get(`/api/deployments/${dep.id}/logs`);
    setSelectedLogs({ title: `${dep.pipeline_name} #${dep.build_number}`, logs: res.data.logs });
  };

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Deployment Pipelines (Jenkins)</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Trigger CI/CD builds, inspect console output, and track deployment rollout history.
          </p>
        </div>
        <button
          onClick={loadDeployments}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-medium hover:bg-white/[0.1]"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Status
        </button>
      </div>

      {/* Trigger Form */}
      <form onSubmit={handleTrigger} className="glass-card p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
        <div>
          <label className="block text-[#94A3B8] mb-1">Pipeline Name</label>
          <select value={pipelineName} onChange={(e) => setPipelineName(e.target.value)} className="glass-input w-full px-3 py-2">
            <option value="autoheal-core-api">autoheal-core-api</option>
            <option value="autoheal-web-dashboard">autoheal-web-dashboard</option>
            <option value="autoheal-worker-service">autoheal-worker-service</option>
          </select>
        </div>
        <div>
          <label className="block text-[#94A3B8] mb-1">Git Branch</label>
          <input value={branch} onChange={(e) => setBranch(e.target.value)} required className="glass-input w-full px-3 py-2" />
        </div>
        <div>
          <label className="block text-[#94A3B8] mb-1">Target Environment</label>
          <select value={env} onChange={(e) => setEnv(e.target.value as any)} className="glass-input w-full px-3 py-2">
            <option value="development">Development</option>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={triggering}
          className="inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-white font-semibold shadow-lg shadow-indigo-500/20"
        >
          <Play className="w-3.5 h-3.5" /> {triggering ? "Triggering..." : "Trigger Build"}
        </button>
      </form>

      {/* Deployment History Table */}
      <div className="glass-card p-5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-[#94A3B8]">
              <th className="py-3 pr-4">Pipeline</th>
              <th className="py-3 pr-4">Build #</th>
              <th className="py-3 pr-4">Branch</th>
              <th className="py-3 pr-4">Environment</th>
              <th className="py-3 pr-4">Build Status</th>
              <th className="py-3 pr-4">Deployment</th>
              <th className="py-3 pr-4">Duration</th>
              <th className="py-3 pr-4">Executed</th>
              <th className="py-3 text-right">Logs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {deployments.map((d) => (
              <tr key={d.id} className="hover:bg-white/[0.02]">
                <td className="py-3 pr-4 font-semibold text-white flex items-center gap-2">
                  <GitBranch className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{d.pipeline_name}</span>
                  {d.is_demo && <StatusBadge value="demo" dot={false} />}
                </td>
                <td className="py-3 pr-4 font-mono tabular-nums text-indigo-300">#{d.build_number}</td>
                <td className="py-3 pr-4 font-mono text-[#94A3B8]">{d.branch}</td>
                <td className="py-3 pr-4 capitalize">{d.environment}</td>
                <td className="py-3 pr-4"><StatusBadge value={d.build_status} /></td>
                <td className="py-3 pr-4"><StatusBadge value={d.deployment_status} /></td>
                <td className="py-3 pr-4 tabular-nums">{d.duration_seconds}s</td>
                <td className="py-3 pr-4 text-[#64748B]">{new Date(d.executed_at).toLocaleString()}</td>
                <td className="py-3 text-right">
                  <button
                    onClick={() => viewLogs(d)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1]"
                  >
                    <Terminal className="w-3 h-3" /> Logs
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedLogs && (
        <div className="glass-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Build Console: {selectedLogs.title}</h3>
            <button onClick={() => setSelectedLogs(null)} className="text-xs text-[#94A3B8] hover:text-white">
              Close
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-[#080B14] border border-white/10 text-xs font-mono text-sky-300 overflow-x-auto whitespace-pre-wrap">
            {selectedLogs.logs}
          </pre>
        </div>
      )}
    </div>
  );
};
