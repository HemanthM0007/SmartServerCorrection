import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

export const ReportsPage: React.FC = () => {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    api
      .get("/api/reports/summary")
      .then((res) => setReport(res.data))
      .catch(() => toast.error("Failed to generate report."))
      .finally(() => setLoading(false));
  }, []);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await api.get("/api/reports/export", { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "autoheal-infrastructure-report.csv");
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success("CSV report downloaded.");
    } catch {
      toast.error("Failed to export CSV.");
    } finally {
      setExporting(false);
    }
  };

  if (loading || !report) return <LoadingSkeleton className="h-96" />;

  const m = report.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Infrastructure Reports</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Availability SLA, mean time to recovery (MTTR), automation, and deployment analytics.
          </p>
        </div>
        <button
          onClick={handleExportCsv}
          disabled={exporting}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20"
        >
          <Download className="w-4 h-4" /> {exporting ? "Exporting..." : "Export CSV Report"}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-5">
          <div className="text-xs text-[#94A3B8]">Infrastructure Availability</div>
          <div className="text-2xl font-semibold text-emerald-400 mt-1 tabular-nums">{m.infrastructure_availability_pct}%</div>
          <div className="text-[11px] text-[#64748B] mt-1">{m.total_servers} total managed servers</div>
        </div>
        <div className="glass-card p-5">
          <div className="text-xs text-[#94A3B8]">Mean Time to Recovery</div>
          <div className="text-2xl font-semibold text-indigo-300 mt-1 tabular-nums">{m.mttr_seconds}s</div>
          <div className="text-[11px] text-[#64748B] mt-1">Across resolved incidents</div>
        </div>
        <div className="glass-card p-5">
          <div className="text-xs text-[#94A3B8]">Recovery Success Rate</div>
          <div className="text-2xl font-semibold text-emerald-400 mt-1 tabular-nums">{m.recovery_success_pct}%</div>
          <div className="text-[11px] text-[#64748B] mt-1">{m.recovery_total} recovery attempts</div>
        </div>
        <div className="glass-card p-5">
          <div className="text-xs text-[#94A3B8]">Avg Fleet Utilization</div>
          <div className="text-xl font-semibold mt-1 tabular-nums">{m.avg_cpu_pct}% CPU · {m.avg_memory_pct}% RAM</div>
          <div className="text-[11px] text-[#64748B] mt-1">{m.automation_executions} Ansible runs · {m.deployments_count} builds</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-3">Incident Summary ({m.incident_count})</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {report.incidents.map((inc: any) => (
              <div key={inc.incident_code} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-indigo-300 mr-2">{inc.incident_code}</span>
                  <span className="font-semibold text-white">{inc.server_name}</span>
                  <span className="text-[#94A3B8] ml-2">{inc.category}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge value={inc.severity} />
                  <StatusBadge value={inc.status} dot={false} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card p-5">
          <h2 className="text-sm font-semibold mb-3">Deployment & Automation Summary</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {report.deployments.map((d: any, idx: number) => (
              <div key={idx} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-white">{d.pipeline_name}</span>
                  <span className="font-mono text-indigo-300 ml-2">#{d.build_number}</span>
                  <span className="text-[#64748B] ml-2">({d.environment})</span>
                </div>
                <StatusBadge value={d.build_status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
