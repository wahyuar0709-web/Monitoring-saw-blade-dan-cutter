import React from 'react';
import { ArrowDown, ArrowUp, type LucideIcon } from 'lucide-react';

export type KpiTone = 'blue' | 'green' | 'purple' | 'orange' | 'teal';

const KPI_TONES: Record<KpiTone, { iconBox: string; accentBar: string }> = {
  blue: {
    iconBox:
      'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30',
    accentBar: 'border-t-2 border-t-blue-600 dark:border-t-blue-500',
  },
  green: {
    iconBox:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30',
    accentBar: 'border-t-2 border-t-emerald-600 dark:border-t-emerald-500',
  },
  purple: {
    iconBox:
      'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30',
    accentBar: 'border-t-2 border-t-indigo-600 dark:border-t-indigo-500',
  },
  orange: {
    iconBox:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30',
    accentBar: 'border-t-2 border-t-amber-600 dark:border-t-amber-500',
  },
  teal: {
    iconBox:
      'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-500/30',
    accentBar: 'border-t-2 border-t-sky-600 dark:border-t-sky-500',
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
  const style = KPI_TONES[tone];
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`exec-kpi-card ${style.accentBar} p-4 flex items-center gap-3.5 text-left w-full min-w-0 ${
        onClick ? 'exec-kpi-interactive cursor-pointer' : ''
      }`}
    >
      <div
        className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${style.iconBox}`}
      >
        <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300 truncate">
          {label}
        </div>
        <div className="mt-0.5 font-display text-2xl font-extrabold leading-tight tracking-tight tabular-nums text-slate-900 dark:text-white">
          {loading ? '—' : value}
        </div>
        <div className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400 truncate flex items-center gap-1">
          {trend === 'up' && (
            <ArrowUp
              className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
              aria-hidden="true"
            />
          )}
          {trend === 'down' && (
            <ArrowDown
              className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400 shrink-0"
              aria-hidden="true"
            />
          )}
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
      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
      : rank === 2
      ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-600'
      : rank === 3
      ? 'bg-orange-100 dark:bg-orange-500/20 text-orange-900 dark:text-orange-300 border border-orange-300 dark:border-orange-500/40'
      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700';
  return (
    <span
      className={`h-6 w-6 rounded-full inline-flex items-center justify-center font-mono text-xs font-bold shrink-0 ${cls}`}
    >
      {rank}
    </span>
  );
};
