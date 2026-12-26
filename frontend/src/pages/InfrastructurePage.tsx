import React, { useCallback, useEffect, useState } from "react";
import {
  Box,
  ExternalLink,
  Layers,
  RefreshCw,
  RotateCw,
  Scaling,
  Terminal,
  BarChart2,
} from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

interface DockerContainer {
  id: string;
  name: string;
  image: string;
  status: string;
  health: string;
  cpu_percent: number;
  memory_mb: number;
  server: string;
  uptime: string;
  is_demo: boolean;
}

interface K8sOverview {
  mode: string;
  connected: boolean;
  cluster_name: string;
  cluster_status: string;
  nodes: { name: string; status: string; role: string; cpu_allocatable: string; memory_allocatable: string; pods: number }[];
  deployments: { name: string; namespace: string; desired: number; ready: number; available: number; status: string }[];
  pods: { name: string; namespace: string; phase: string; ready: boolean; restarts: number; node: string }[];
  services: { name: string; namespace: string; type: string; cluster_ip: string; ports: string }[];
}

interface GrafanaDashboard {
  uid: string;
  title: string;
  category: string;
  description: string;
  url: string;
  embed_url: string;
}

export const InfrastructurePage: React.FC = () => {
  const [tab, setTab] = useState<"docker" | "kubernetes" | "grafana">("docker");
  const [containers, setContainers] = useState<DockerContainer[]>([]);
  const [dockerMode, setDockerMode] = useState("demo");
  const [k8s, setK8s] = useState<K8sOverview | null>(null);
  const [grafanaDashboards, setGrafanaDashboards] = useState<GrafanaDashboard[]>([]);
  const [grafanaConnected, setGrafanaConnected] = useState(false);
  const [grafanaUrl, setGrafanaUrl] = useState("http://localhost:3001");
  const [selectedEmbed, setSelectedEmbed] = useState<GrafanaDashboard | null>(null);
  const [podLogsModal, setPodLogsModal] = useState<{ pod: string; logs: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [dockerRes, k8sRes, grafRes] = await Promise.all([
        api.get("/api/integrations/docker/containers"),
        api.get("/api/integrations/kubernetes/overview"),
        api.get("/api/integrations/grafana/dashboards"),
      ]);
      setContainers(dockerRes.data.containers || []);
      setDockerMode(dockerRes.data.mode || "demo");
      setK8s(k8sRes.data);
      setGrafanaDashboards(grafRes.data.dashboards || []);
      setGrafanaConnected(Boolean(grafRes.data.status?.connected));
      setGrafanaUrl(grafRes.data.status?.url || "http://localhost:3001");
    } catch {
      toast.error("Failed to fetch infrastructure state.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRestartContainer = async (id: string, name: string) => {
    try {
      const res = await api.post(`/api/integrations/docker/containers/${id}/restart`);
      toast.success(res.data.message || `Restarted ${name}`);
      await loadAll();
    } catch {
      toast.error(`Failed to restart container ${name}`);
    }
  };

  const handleRestartDeployment = async (name: string, namespace: string) => {
    try {
      const res = await api.post(`/api/integrations/kubernetes/deployments/${name}/restart`, null, {
        params: { namespace },
      });
      toast.success(res.data.message);
      await loadAll();
    } catch {
      toast.error(`Failed to restart deployment ${name}`);
    }
  };

  const handleScaleDeployment = async (name: string, namespace: string, current: number) => {
    const target = window.prompt(`Enter desired replica count for ${name}:`, String(current));
    if (target === null) return;
    const replicas = Number(target);
    if (Number.isNaN(replicas) || replicas < 0 || replicas > 50) {
      toast.error("Enter a valid replica count between 0 and 50.");
      return;
    }
    try {
      const res = await api.post(`/api/integrations/kubernetes/deployments/${name}/scale`, {
        namespace,
        replicas,
      });
      toast.success(res.data.message);
      await loadAll();
    } catch {
      toast.error("Failed to scale deployment.");
    }
  };

  const handleViewPodLogs = async (pod: string, namespace: string) => {
    try {
      const res = await api.get(`/api/integrations/kubernetes/pods/${pod}/logs`, { params: { namespace } });
      setPodLogsModal({ pod, logs: res.data.logs });
    } catch {
      toast.error("Failed to fetch pod logs.");
    }
  };

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Infrastructure & Observability</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Manage Docker containers, Kubernetes workloads, and Grafana observability dashboards.
          </p>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-medium hover:bg-white/[0.08] transition"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh State
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setTab("docker")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition ${
            tab === "docker"
              ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
              : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08] hover:text-white"
          }`}
        >
          <Box className="w-4 h-4" /> Docker Containers ({containers.length})
        </button>
        <button
          onClick={() => setTab("kubernetes")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition ${
            tab === "kubernetes"
              ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
              : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08] hover:text-white"
          }`}
        >
          <Layers className="w-4 h-4" /> Kubernetes Cluster
        </button>
        <button
          onClick={() => setTab("grafana")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition ${
            tab === "grafana"
              ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
              : "bg-white/[0.03] text-[#94A3B8] border-white/[0.08] hover:text-white"
          }`}
        >
          <BarChart2 className="w-4 h-4" /> Grafana Observability
        </button>
      </div>

      {/* Docker Tab */}
      {tab === "docker" && (
        <div className="glass-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Docker Container Runtime</h2>
              <p className="text-xs text-[#94A3B8]">
                Running: {containers.filter((c) => c.status === "running").length} · Stopped:{" "}
                {containers.filter((c) => c.status !== "running").length}
              </p>
            </div>
            <StatusBadge value={dockerMode} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                  <th className="py-3 pr-4">Container</th>
                  <th className="py-3 pr-4">Image</th>
                  <th className="py-3 pr-4">Host</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Health</th>
                  <th className="py-3 pr-4">CPU</th>
                  <th className="py-3 pr-4">Memory</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {containers.map((c) => (
                  <tr key={c.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-white">{c.name}</div>
                      <div className="text-[11px] font-mono text-[#64748B]">{c.id}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[#94A3B8]">{c.image}</td>
                    <td className="py-3 pr-4 text-[#94A3B8]">{c.server}</td>
                    <td className="py-3 pr-4"><StatusBadge value={c.status} /></td>
                    <td className="py-3 pr-4"><StatusBadge value={c.health} /></td>
                    <td className="py-3 pr-4 tabular-nums">{c.cpu_percent}%</td>
                    <td className="py-3 pr-4 tabular-nums">{c.memory_mb} MB</td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => handleRestartContainer(c.id, c.name)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 border border-indigo-500/30 transition"
                      >
                        <RotateCw className="w-3 h-3" /> Restart
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Kubernetes Tab */}
      {tab === "kubernetes" && k8s && (
        <div className="space-y-6">
          <div className="glass-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">{k8s.cluster_name}</h2>
                <StatusBadge value={k8s.mode} />
              </div>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Nodes: {k8s.nodes.length} · Deployments: {k8s.deployments.length} · Pods: {k8s.pods.length} · Failed/Pending Pods:{" "}
                {k8s.pods.filter((p) => !p.ready).length}
              </p>
            </div>
            <StatusBadge value={k8s.cluster_status} />
          </div>

          {/* Deployments */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-semibold mb-3">Deployments</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                    <th className="py-2.5 pr-4">Deployment</th>
                    <th className="py-2.5 pr-4">Namespace</th>
                    <th className="py-2.5 pr-4">Replicas (Ready / Desired)</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Operations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {k8s.deployments.map((d) => (
                    <tr key={`${d.namespace}-${d.name}`}>
                      <td className="py-3 pr-4 font-semibold text-white">{d.name}</td>
                      <td className="py-3 pr-4 font-mono text-[#94A3B8]">{d.namespace}</td>
                      <td className="py-3 pr-4 tabular-nums">
                        {d.ready} / {d.desired}
                      </td>
                      <td className="py-3 pr-4"><StatusBadge value={d.status} /></td>
                      <td className="py-3 text-right space-x-2">
                        <button
                          onClick={() => handleScaleDeployment(d.name, d.namespace, d.desired)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] transition"
                        >
                          <Scaling className="w-3 h-3" /> Scale
                        </button>
                        <button
                          onClick={() => handleRestartDeployment(d.name, d.namespace)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 transition"
                        >
                          <RotateCw className="w-3 h-3" /> Rollout Restart
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pods & Nodes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold mb-3">Pods</h3>
              <div className="space-y-2.5">
                {k8s.pods.map((p) => (
                  <div key={p.name} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-white truncate">{p.name}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {p.namespace} · Node: {p.node} · Restarts: <span className="tabular-nums">{p.restarts}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge value={p.phase === "Running" ? "healthy" : "critical"} />
                      <button
                        onClick={() => handleViewPodLogs(p.name, p.namespace)}
                        className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#94A3B8] hover:text-white"
                        title="View Pod Logs"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-card p-5 space-y-5">
              <div>
                <h3 className="text-sm font-semibold mb-3">Cluster Nodes</h3>
                <div className="space-y-2">
                  {k8s.nodes.map((n) => (
                    <div key={n.name} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-white">{n.name}</div>
                        <div className="text-[#64748B]">Role: {n.role} · {n.cpu_allocatable} vCPU · {n.memory_allocatable}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[#94A3B8] tabular-nums">{n.pods} pods</span>
                        <StatusBadge value={n.status === "Ready" ? "healthy" : "critical"} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold mb-3">Services</h3>
                <div className="space-y-2">
                  {k8s.services.map((s) => (
                    <div key={s.name} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-white">{s.name}</div>
                        <div className="text-[#64748B] font-mono">{s.namespace} · {s.cluster_ip}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white/[0.06] font-mono text-[11px]">{s.ports}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Grafana Tab */}
      {tab === "grafana" && (
        <div className="space-y-6">
          <div className="glass-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">Grafana Observability Suite</h2>
                <StatusBadge value={grafanaConnected ? "live" : "demo"} />
              </div>
              <p className="text-xs text-[#94A3B8] mt-1">
                Provisioned Prometheus datasource dashboards for hosts, cAdvisor containers, and Kubernetes clusters.
              </p>
            </div>
            <a
              href={grafanaUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-xs font-semibold text-white transition"
            >
              Open Grafana UI <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {grafanaDashboards.map((dash) => (
              <div key={dash.uid} className="glass-card glass-card-hover p-5 flex flex-col justify-between gap-4">
                <div>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    {dash.category}
                  </span>
                  <h3 className="text-sm font-semibold mt-3">{dash.title}</h3>
                  <p className="text-xs text-[#94A3B8] mt-1.5">{dash.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSelectedEmbed(dash)}
                    className="flex-1 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium transition"
                  >
                    Preview Panel
                  </button>
                  <a
                    href={dash.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-xl bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25"
                    title="Open in Grafana"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {selectedEmbed && (
            <div className="glass-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{selectedEmbed.title}</h3>
                <button onClick={() => setSelectedEmbed(null)} className="text-xs text-[#94A3B8] hover:text-white">
                  Close Preview
                </button>
              </div>
              {grafanaConnected ? (
                <iframe
                  src={selectedEmbed.embed_url}
                  title={selectedEmbed.title}
                  className="w-full h-96 rounded-xl border border-white/10 bg-[#0D1220]"
                />
              ) : (
                <div className="p-8 rounded-xl border border-dashed border-white/15 bg-white/[0.02] text-center space-y-2">
                  <p className="text-sm font-medium text-white">Grafana server is not reachable at {grafanaUrl}</p>
                  <p className="text-xs text-[#94A3B8]">
                    Start the observability stack via <code className="text-indigo-300">docker compose up -d</code> to embed live Grafana panels.
                    Pre-built JSON dashboards are provisioned in <code className="text-indigo-300">infrastructure/grafana/dashboards/</code>.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Pod Logs Modal */}
      {podLogsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold font-mono">Pod Logs: {podLogsModal.pod}</h3>
              <button onClick={() => setPodLogsModal(null)} className="text-xs text-[#94A3B8] hover:text-white">
                Close
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-[#080B14] border border-white/10 text-xs font-mono text-emerald-300 overflow-x-auto max-h-80 whitespace-pre-wrap">
              {podLogsModal.logs}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
