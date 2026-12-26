import React from "react";

export const LoadingSkeleton: React.FC<{ className?: string }> = ({ className = "h-28 w-full" }) => (
  <div className={`animate-pulse rounded-2xl bg-white/[0.04] border border-white/[0.06] ${className}`} />
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 8 }).map((_, idx) => (
        <LoadingSkeleton key={idx} className="h-32" />
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <LoadingSkeleton className="h-80 lg:col-span-2" />
      <LoadingSkeleton className="h-80" />
    </div>
  </div>
);
