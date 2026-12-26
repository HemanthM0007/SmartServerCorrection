import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle, Cpu, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { toast } from "react-toastify";
import { api } from "../services/api";
import { useApp } from "../context/AppContext";
import { StatusBadge } from "../components/StatusBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

interface Finding {
  id: string;
  server_id: number;
  server_name: string;
  environment: string;
  classification: "observed_anomaly" | "risk_estimate" | "confirmed_failure";
  category: string;
  severity: string;
  confidence_note: string;
  explanation: string;
  metrics_summary: {
    cpu_usage: number;
    ram_usage: number;
    disk_usage: number;
    z_score_cpu: number;
    moving_avg_cpu: number;
  };
  recommendations: string[];
  is_demo: boolean;
  detected_at: string;
}

export const AIInsightsPage: React.FC = () => {
  const { environment } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  const loadInsights = useCallback(async () => {
    try {
      const res = await api.get("/api/insights/anomalies", { params: { environment } });
      setData(res.data);
    } catch {
      toast.error("Failed to run anomaly analysis.");
    } finally {
      setLoading(false);
    }
  }, [environment]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const handleReanalyze = async () => {
    setAnalyzing(true);
    try {
      const res = await api.post("/api/insights/analyze", null, { params: { environment } });
      setData(res.data);
      toast.success("Anomaly detection analysis completed.");
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading || !data) return <LoadingSkeleton className="h-96" />;

  const summary = data.summary || { observed_anomalies: 0, risk_estimates: 0, confirmed_failures: 0 };
  const findings: Finding[] = data.findings || [];

  const classificationLabel = (c: string) => {
    if (c === "confirmed_failure") return { label: "Confirmed Failure", style: "bg-rose-500/15 text-rose-300 border-rose-500/30" };
    if (c === "observed_anomaly") return { label: "Observed Anomaly", style: "bg-amber-500/15 text-amber-300 border-amber-500/30" };
    return { label: "Risk Estimate", style: "bg-sky-500/15 text-sky-300 border-sky-500/30" };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">AI Anomaly Insights</h1>
            <Sparkles className="w-5 h-5 text-indigo-400" />
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            Statistical moving averages, z-score deviation, and Isolation Forest telemetry diagnostics.
          </p>
        </div>

        <button
          onClick={handleReanalyze}
          disabled={analyzing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? "animate-spin" : ""}`} />
          {analyzing ? "Analyzing..." : "Run Anomaly Scan"}
        </button>
      </div>

      {/* Classification Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-300">Observed Anomalies</span>
            <AlertCircle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-semibold mt-2 tabular-nums">{summary.observed_anomalies}</div>
          <p className="text-[11px] text-[#64748B] mt-1">Statistical deviations or threshold crossings observed in telemetry</p>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-sky-300">Risk Estimates</span>
            <Cpu className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-semibold mt-2 tabular-nums">{summary.risk_estimates}</div>
          <p className="text-[11px] text-[#64748B] mt-1">Resource saturation trends indicating elevated operational risk</p>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-rose-300">Confirmed Failures</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-semibold mt-2 tabular-nums">{summary.confirmed_failures}</div>
          <p className="text-[11px] text-[#64748B] mt-1">Active critical incidents or failed health checks verified on hosts</p>
        </div>
      </div>

      {/* Engine Methodology Note */}
      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-xs text-[#94A3B8] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-white">Active Methods:</strong> {(data.engine_details?.methods || []).join(" · ")}
        </span>
        <span className="text-[#64748B]">{data.engine_details?.note}</span>
      </div>

      {/* Findings List */}
      {findings.length === 0 ? (
        <div className="glass-card p-10 text-center space-y-2">
          <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto" />
          <div className="text-sm font-semibold">No Statistical Anomalies Detected</div>
          <p className="text-xs text-[#94A3B8]">
            All {data.analyzed_servers} analyzed servers are operating within normal statistical baselines.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {findings.map((f) => {
            const cls = classificationLabel(f.classification);
            return (
              <div key={f.id} className="glass-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls.style}`}>
                      {cls.label}
                    </span>
                    <span className="text-sm font-semibold text-white">{f.server_name}</span>
                    <span className="text-xs text-[#94A3B8]">· {f.category}</span>
                    {f.is_demo && <StatusBadge value="demo" dot={false} />}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#64748B]">{f.confidence_note}</span>
                    <StatusBadge value={f.severity} />
                  </div>
                </div>

                <p className="text-sm text-[#E2E8F0]">{f.explanation}</p>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1 text-xs tabular-nums">
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                    <span className="text-[#64748B] block text-[10px]">CPU</span>
                    <span className="font-semibold">{f.metrics_summary.cpu_usage}%</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                    <span className="text-[#64748B] block text-[10px]">6-Int Avg CPU</span>
                    <span className="font-semibold">{f.metrics_summary.moving_avg_cpu}%</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                    <span className="text-[#64748B] block text-[10px]">CPU Z-Score</span>
                    <span className="font-semibold">{f.metrics_summary.z_score_cpu}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                    <span className="text-[#64748B] block text-[10px]">RAM</span>
                    <span className="font-semibold">{f.metrics_summary.ram_usage}%</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                    <span className="text-[#64748B] block text-[10px]">Disk</span>
                    <span className="font-semibold">{f.metrics_summary.disk_usage}%</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.06]">
                  <div className="text-xs font-semibold text-indigo-300 mb-1.5">Recommended Actions</div>
                  <ul className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {f.recommendations.map((rec, i) => (
                      <li key={i} className="text-xs text-[#94A3B8] bg-white/[0.02] border border-white/[0.05] rounded-lg px-3 py-2">
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
