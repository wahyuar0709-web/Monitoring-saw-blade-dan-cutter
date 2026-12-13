import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { SortDirection, SortState } from '../lib/tableSort';

export type KpiTone = 'blue' | 'green' | 'purple' | 'orange' | 'teal';

const KPI_TONES: Record<KpiTone, { iconBox: string }> = {
  blue: {
    iconBox:
      'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30',
  },
  green: {
    iconBox:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30',
  },
  purple: {
    iconBox:
      'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30',
  },
  orange: {
    iconBox:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30',
  },
  teal: {
    iconBox:
      'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-500/30',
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
      className={`exec-kpi-card p-4 flex items-center gap-3.5 text-left w-full min-w-0 ${
        onClick ? 'exec-kpi-interactive cursor-pointer' : ''
      }`}
    >
      <div
        className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${style.iconBox}`}
      >
        <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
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

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
    <div className="min-w-0">
      <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
    )}
  </div>
);

export const SearchInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}> = ({
  value,
  onChange,
  placeholder = 'Cari data...',
  ariaLabel,
  className = '',
}) => (
  <div className={`relative ${className}`}>
    <Search
      className="h-4 w-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
      aria-hidden="true"
    />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel || placeholder}
      className="w-full rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[#0B1220] pl-9 pr-9 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 min-h-10"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Hapus pencarian"
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    )}
  </div>
);

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  tabs: Array<SegmentedTabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-100 dark:bg-[#0B1220] p-1 ${className}`}
    >
      {tabs.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-white dark:bg-[#19263D] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active
                    ? 'text-blue-700 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
}> = ({ page, totalPages, totalItems, itemLabel = 'data', onPageChange }) => {
  if (totalItems === 0) return null;
  const safeTotalPages = Math.max(1, totalPages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-600 dark:text-slate-400">
      <span className="tabular-nums">
        Halaman <strong className="text-slate-900 dark:text-white">{page}</strong> dari{' '}
        <strong className="text-slate-900 dark:text-white">{safeTotalPages}</strong> ·{' '}
        <span className="font-mono">{totalItems}</span> {itemLabel}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Prev</span>
        </button>
        <button
          type="button"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(Math.min(safeTotalPages, page + 1))}
          className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon: Icon, title, description, action }) => (
  <div className="exec-card py-10 px-6 text-center space-y-2.5">
    {Icon && (
      <div className="mx-auto h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 flex items-center justify-center">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
    )}
    <div className="font-display text-sm font-bold text-slate-900 dark:text-white">{title}</div>
    {description && (
      <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
    )}
    {action && <div className="pt-1 flex justify-center">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Memuat data...' }) => (
  <div className="exec-card py-10 px-6 flex items-center justify-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
    <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-cyan-400" aria-hidden="true" />
    <span>{label}</span>
  </div>
);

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

export function SortableTh<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  align = 'left',
  className = '',
  title,
}: {
  label: string;
  sortKey: K;
  sort: SortState<K>;
  onSort: (key: K) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
  title?: string;
}) {
  const active = sort.key === sortKey;
  const ariaSort: 'ascending' | 'descending' | 'none' = active
    ? sort.dir === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';
  const alignCls =
    align === 'right'
      ? 'text-right'
      : align === 'center'
      ? 'text-center'
      : 'text-left';
  const flexCls =
    align === 'right'
      ? 'justify-end w-full'
      : align === 'center'
      ? 'justify-center w-full'
      : 'justify-start';

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      title={title}
      className={`${alignCls} ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`group inline-flex items-center gap-1 ${flexCls} font-semibold select-none cursor-pointer transition-colors rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
          active
            ? 'text-blue-700 dark:text-cyan-300'
            : 'hover:text-blue-700 dark:hover:text-cyan-300'
        }`}
      >
        <span>{label}</span>
        {active ? (
          sort.dir === 'asc' ? (
            <ArrowUp className="h-3 w-3 text-blue-700 dark:text-cyan-400 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3 w-3 text-blue-700 dark:text-cyan-400 shrink-0" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown
            className="h-3 w-3 text-slate-400 dark:text-slate-500 opacity-65 group-hover:opacity-100 shrink-0"
            aria-hidden="true"
          />
        )}
      </button>
    </th>
  );
}

export function MobileSortBar<K extends string>({
  options,
  sort,
  onSelectKey,
  onToggleDir,
  ariaLabel = 'Urutkan daftar',
  className = '',
}: {
  options: Array<{ key: K; label: string }>;
  sort: SortState<K>;
  onSelectKey: (key: K | null, dir?: SortDirection) => void;
  onToggleDir: () => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`md:hidden flex items-center gap-2 text-xs ${className}`}>
      <select
        aria-label={ariaLabel}
        value={sort.key || ''}
        onChange={(e) => {
          const val = e.target.value as K | '';
          onSelectKey(val ? val : null, 'asc');
        }}
        className="exec-touch flex-1 rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
      >
        <option value="">Urutan Bawaan</option>
        {options.map((opt) => (
          <option key={opt.key} value={opt.key}>
            Urut: {opt.label}
          </option>
        ))}
      </select>
      {sort.key && (
        <button
          type="button"
          onClick={onToggleDir}
          aria-label={`Ubah arah urutan (${sort.dir === 'asc' ? 'naik ke turun' : 'turun ke naik'})`}
          className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer shrink-0"
        >
          {sort.dir === 'asc' ? (
            <>
              <ArrowUp className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
              <span>Naik</span>
            </>
          ) : (
            <>
              <ArrowDown className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
              <span>Turun</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
