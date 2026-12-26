import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpDown, Edit2, Eye, Plus, Search, Server as ServerIcon, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { Server } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

function formatUptime(sec: number) {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  return `${days}d ${hours}h`;
}

export const ServerInventoryPage: React.FC = () => {
  const { environment, globalSearch } = useApp();
  const navigate = useNavigate();

  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"hostname" | "cpu_usage">("hostname");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Server | null>(null);

  const [form, setForm] = useState({
    hostname: "",
    ip_address: "",
    os_name: "Ubuntu 24.04 LTS",
    environment: "production",
    region: "us-east-1",
    role: "application",
    cpu_cores: 8,
    memory_gb: 32,
    disk_gb: 250,
    status: "healthy",
  });

  const loadServers = useCallback(async () => {
    try {
      const effectiveSearch = (search || globalSearch).trim() || undefined;
      const res = await api.get<Server[]>("/api/servers", {
        params: {
          search: effectiveSearch,
          status: statusFilter,
          environment,
          sort_by: sortBy,
          sort_dir: sortDir,
        },
      });
      setServers(res.data);
    } catch {
      toast.error("Failed to fetch server inventory.");
    } finally {
      setLoading(false);
    }
  }, [search, globalSearch, statusFilter, environment, sortBy, sortDir]);

  useEffect(() => {
    loadServers();
  }, [loadServers]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      hostname: "",
      ip_address: "",
      os_name: "Ubuntu 24.04 LTS",
      environment: environment === "all" ? "production" : environment,
      region: "us-east-1",
      role: "application",
      cpu_cores: 8,
      memory_gb: 32,
      disk_gb: 250,
      status: "healthy",
    });
    setModalOpen(true);
  };

  const openEdit = (srv: Server) => {
    setEditing(srv);
    setForm({
      hostname: srv.hostname,
      ip_address: srv.ip_address,
      os_name: srv.os_name,
      environment: srv.environment,
      region: srv.region,
      role: srv.role,
      cpu_cores: srv.cpu_cores,
      memory_gb: srv.memory_gb,
      disk_gb: srv.disk_gb,
      status: srv.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/api/servers/${editing.id}`, form);
        toast.success(`Updated server ${form.hostname}`);
      } else {
        await api.post("/api/servers", form);
        toast.success(`Added server ${form.hostname}`);
      }
      setModalOpen(false);
      await loadServers();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Failed to save server.");
    }
  };

  const handleDelete = async (srv: Server) => {
    if (!window.confirm(`Remove server '${srv.hostname}' from inventory?`)) return;
    try {
      await api.delete(`/api/servers/${srv.id}`);
      toast.success(`Removed ${srv.hostname}`);
      await loadServers();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Only administrators can remove servers.");
    }
  };

  const toggleCpuSort = () => {
    if (sortBy === "cpu_usage") {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy("cpu_usage");
      setSortDir("desc");
    }
  };

  if (loading) return <LoadingSkeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Server Inventory</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Full fleet registry with live health checks, utilization metrics, and host management.
          </p>
        </div>
        <button
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 hover:opacity-95 transition"
        >
          <Plus className="w-4 h-4" /> Add Server
        </button>
      </div>

      {/* Filters */}
      <div className="glass-card p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by hostname, IP, OS, or ID..."
            className="glass-input w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="glass-input px-3 py-2 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="healthy">Healthy</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
            <option value="offline">Offline</option>
          </select>

          <button
            onClick={toggleCpuSort}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs hover:bg-white/[0.08]"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            Sort by CPU ({sortBy === "cpu_usage" ? sortDir.toUpperCase() : "OFF"})
          </button>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="glass-card p-5 overflow-x-auto">
        {servers.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#64748B]">
            No servers match your current filters.
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                <th className="py-3 pr-4">Server ID / Hostname</th>
                <th className="py-3 pr-4">IP Address</th>
                <th className="py-3 pr-4">OS</th>
                <th className="py-3 pr-4">CPU</th>
                <th className="py-3 pr-4">RAM</th>
                <th className="py-3 pr-4">Disk</th>
                <th className="py-3 pr-4">Uptime</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Last Check</th>
                <th className="py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {servers.map((srv) => (
                <tr key={srv.id} className="hover:bg-white/[0.02] transition">
                  <td className="py-3.5 pr-4">
                    <div className="flex items-center gap-2">
                      <ServerIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                      <div>
                        <button
                          onClick={() => navigate(`/inventory/${srv.id}`)}
                          className="font-semibold text-white hover:text-indigo-300 text-left"
                        >
                          {srv.hostname}
                        </button>
                        <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                          <span className="font-mono">{srv.server_code}</span>
                          <span>·</span>
                          <span className="capitalize">{srv.environment}</span>
                          {srv.is_demo && <StatusBadge value="demo" dot={false} />}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-[#94A3B8]">{srv.ip_address}</td>
                  <td className="py-3.5 pr-4 text-[#94A3B8]">{srv.os_name}</td>
                  <td className="py-3.5 pr-4 tabular-nums font-medium">{srv.cpu_usage}%</td>
                  <td className="py-3.5 pr-4 tabular-nums font-medium">{srv.ram_usage}%</td>
                  <td className="py-3.5 pr-4 tabular-nums font-medium">{srv.disk_usage}%</td>
                  <td className="py-3.5 pr-4 tabular-nums text-[#94A3B8]">{formatUptime(srv.uptime_seconds)}</td>
                  <td className="py-3.5 pr-4"><StatusBadge value={srv.status} /></td>
                  <td className="py-3.5 pr-4 text-[#64748B] whitespace-nowrap">
                    {new Date(srv.last_health_check).toLocaleTimeString()}
                  </td>
                  <td className="py-3.5 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => navigate(`/inventory/${srv.id}`)}
                      className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-indigo-500/20 text-[#94A3B8] hover:text-indigo-300"
                      title="View Details"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => openEdit(srv)}
                      className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-[#94A3B8] hover:text-white"
                      title="Edit Server"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(srv)}
                      className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-400"
                      title="Remove Server"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">{editing ? "Edit Server" : "Add New Server"}</h2>
              <button onClick={() => setModalOpen(false)} className="text-[#94A3B8] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">Hostname</label>
                <input
                  required
                  value={form.hostname}
                  onChange={(e) => setForm({ ...form, hostname: e.target.value })}
                  placeholder="prod-api-03"
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">IP Address</label>
                <input
                  required
                  value={form.ip_address}
                  onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                  placeholder="10.24.10.25"
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Operating System</label>
                <input
                  required
                  value={form.os_name}
                  onChange={(e) => setForm({ ...form, os_name: e.target.value })}
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Environment</label>
                <select
                  value={form.environment}
                  onChange={(e) => setForm({ ...form, environment: e.target.value })}
                  className="glass-input w-full px-3 py-2"
                >
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                </select>
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Region</label>
                <input
                  value={form.region}
                  onChange={(e) => setForm({ ...form, region: e.target.value })}
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="glass-input w-full px-3 py-2"
                >
                  <option value="healthy">Healthy</option>
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                  <option value="offline">Offline</option>
                </select>
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">CPU Cores</label>
                <input
                  type="number"
                  min={1}
                  value={form.cpu_cores}
                  onChange={(e) => setForm({ ...form, cpu_cores: Number(e.target.value) })}
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Memory (GB)</label>
                <input
                  type="number"
                  min={1}
                  value={form.memory_gb}
                  onChange={(e) => setForm({ ...form, memory_gb: Number(e.target.value) })}
                  className="glass-input w-full px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 font-semibold text-white"
                >
                  {editing ? "Save Changes" : "Register Server"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
