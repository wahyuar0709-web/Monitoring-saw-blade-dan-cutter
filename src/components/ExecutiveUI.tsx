import React from 'react';
import type { LucideIcon } from 'lucide-react';

export type KpiTone = 'blue' | 'green' | 'purple' | 'orange' | 'teal';

const KPI_GRADIENTS: Record<KpiTone, { bg: string; iconText: string }> = {
  blue: {
    bg: 'bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#1E3A8A] dark:from-[#1D4ED8] dark:to-[#172554]',
    iconText: 'text-[#1D4ED8]',
  },
  green: {
    bg: 'bg-gradient-to-br from-[#22C55E] via-[#16A34A] to-[#14532D] dark:from-[#16A34A] dark:to-[#052E16]',
    iconText: 'text-[#16A34A]',
  },
  purple: {
    bg: 'bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4C1D95] dark:from-[#6D28D9] dark:to-[#2E1065]',
    iconText: 'text-[#6D28D9]',
  },
  orange: {
    bg: 'bg-gradient-to-br from-[#F59E0B] via-[#EA580C] to-[#C2410C] dark:from-[#D97706] dark:to-[#7C2D12]',
    iconText: 'text-[#EA580C]',
  },
  teal: {
    bg: 'bg-gradient-to-br from-[#06B6D4] via-[#0891B2] to-[#0E7490] dark:from-[#0891B2] dark:to-[#164E63]',
    iconText: 'text-[#0891B2]',
  },
};

export interface GradientKpiCardProps {
  tone: KpiTone;
  icon: LucideIcon;
  label: string;
  value: string | number;
  sub: string;
  trend?: 'up' | 'down' | 'neutral';
  loading?: boolean;
  onClick?: () => void;
}

export const GradientKpiCard: React.FC<GradientKpiCardProps> = ({
  tone,
  icon: Icon,
  label,
  value,
  sub,
  trend = 'neutral',
  loading,
  onClick,
}) => {
  const style = KPI_GRADIENTS[tone];
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`exec-kpi-card ${style.bg} text-white p-4 flex items-center gap-3.5 text-left w-full min-w-0 ${
        onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500' : ''
      }`}
    >
      <div className="h-12 w-12 rounded-full bg-white/95 shadow-sm flex items-center justify-center shrink-0">
        <Icon className={`h-6 w-6 ${style.iconText}`} strokeWidth={2.1} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold tracking-wide text-white/85 truncate">
          {label}
        </div>
        <div className="mt-0.5 font-display text-2xl sm:text-[26px] font-extrabold leading-tight tracking-tight tabular-nums text-white">
          {loading ? '—' : value}
        </div>
        <div className="mt-0.5 text-[11px] font-medium text-white/90 truncate flex items-center gap-1">
          {trend === 'up' && <span className="text-emerald-200 font-bold" aria-hidden="true">↑</span>}
          {trend === 'down' && <span className="text-rose-200 font-bold" aria-hidden="true">↓</span>}
          <span className="truncate">{sub}</span>
        </div>
      </div>
    </Comp>
  );
};

export const InlineSparkline: React.FC<{
  values: number[];
  positive?: boolean;
  tone?: 'positive' | 'negative' | 'neutral';
  width?: number;
  height?: number;
}> = ({ values, positive = true, tone, width = 76, height = 22 }) => {
  const pts = values.length >= 2 ? values : [0, 0, 0, 0];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const padY = 3;
  const padX = 2;
  const coords = pts.map((v, i) => {
    const x = padX + (i / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const y =
      max === min
        ? height / 2
        : height - padY - ((v - min) / span) * (height - padY * 2);
    return { x, y };
  });
  const d = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const stroke =
    max === min
      ? '#94A3B8'
      : tone === 'neutral'
      ? '#2563EB'
      : tone === 'positive'
      ? '#16A34A'
      : tone === 'negative'
      ? '#DC2626'
      : positive
      ? '#16A34A'
      : '#DC2626';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block overflow-visible"
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coords.map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r="1.6" fill={stroke} />
      ))}
    </svg>
  );
};

export const RankMedal: React.FC<{ rank: number }> = ({ rank }) => {
  const cls =
    rank === 1
      ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-amber-950 shadow-sm'
      : rank === 2
      ? 'bg-gradient-to-br from-slate-200 to-slate-400 text-slate-800 shadow-sm'
      : rank === 3
      ? 'bg-gradient-to-br from-orange-300 to-orange-600 text-white shadow-sm'
      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
  return (
    <span
      className={`h-6 w-6 rounded-full inline-flex items-center justify-center font-mono text-[11px] font-bold shrink-0 ${cls}`}
    >
      {rank}
    </span>
  );
};
