import React from "react";
import { motion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, LucideIcon } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";

interface KpiCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  statusColor?: "emerald" | "amber" | "rose" | "indigo" | "sky" | "violet";
  trend?: string;
  trendPositive?: boolean;
  sparkline?: number[];
  subtitle?: string;
}

const COLOR_MAP = {
  emerald: { stroke: "#10B981", bg: "bg-emerald-500/15", text: "text-emerald-400", dot: "bg-emerald-400" },
  amber: { stroke: "#F59E0B", bg: "bg-amber-500/15", text: "text-amber-400", dot: "bg-amber-400" },
  rose: { stroke: "#EF4444", bg: "bg-rose-500/15", text: "text-rose-400", dot: "bg-rose-400" },
  indigo: { stroke: "#6366F1", bg: "bg-indigo-500/15", text: "text-indigo-400", dot: "bg-indigo-400" },
  sky: { stroke: "#38BDF8", bg: "bg-sky-500/15", text: "text-sky-400", dot: "bg-sky-400" },
  violet: { stroke: "#8B5CF6", bg: "bg-violet-500/15", text: "text-violet-400", dot: "bg-violet-400" },
};

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  icon: Icon,
  statusColor = "indigo",
  trend,
  trendPositive = true,
  sparkline = [32, 38, 35, 42, 40, 44, 41],
  subtitle,
}) => {
  const theme = COLOR_MAP[statusColor];
  const chartData = sparkline.map((v, idx) => ({ idx, val: v }));

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18 }}
      className="glass-card glass-card-hover p-5 flex flex-col justify-between relative overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
            <span className={`w-2 h-2 rounded-full ${theme.dot}`} />
            <span>{title}</span>
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight text-[#F8FAFC] tabular-nums">
            {value}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p>}
        </div>
        <div className={`p-2.5 rounded-xl ${theme.bg} ${theme.text} shrink-0`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>

      <div className="mt-4 flex items-end justify-between gap-2">
        {trend ? (
          <div
            className={`inline-flex items-center gap-1 text-xs font-medium ${
              trendPositive ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {trendPositive ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
            <span>{trend}</span>
          </div>
        ) : (
          <span />
        )}
        <div className="w-24 h-10">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id={`spark-${title.replace(/\s+/g, "")}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={theme.stroke} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={theme.stroke} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey="val"
                stroke={theme.stroke}
                strokeWidth={1.75}
                fill={`url(#spark-${title.replace(/\s+/g, "")})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </motion.div>
  );
};
