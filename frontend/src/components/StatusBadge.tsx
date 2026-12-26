import React from "react";

const VARIANT_STYLES: Record<string, string> = {
  healthy: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  success: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  succeeded: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  resolved: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  deployed: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  running: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  live: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  warning: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  medium: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  degraded: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  investigating: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  recovery_initiated: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  critical: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  high: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  failed: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  detected: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  offline: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  closed: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  low: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  info: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  demo: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  simulated: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  blocked: "bg-amber-500/15 text-amber-300 border-amber-500/30",
};

interface StatusBadgeProps {
  value: string;
  dot?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ value, dot = true, className = "" }) => {
  const key = (value || "").toLowerCase();
  const style = VARIANT_STYLES[key] || "bg-slate-500/15 text-slate-300 border-slate-500/30";
  const label = value.replace(/_/g, " ");

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize whitespace-nowrap ${style} ${className}`}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" />}
      {label}
    </span>
  );
};
