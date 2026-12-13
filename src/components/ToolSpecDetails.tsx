import React from 'react';
import { getToolDetailFields } from '../lib/toolDetails';
import type { ToolType } from '../types/domain';

interface InlineProps {
  toolType?: Partial<ToolType> | null;
  fallbackCode?: string;
  extra?: React.ReactNode;
  className?: string;
}

export const ToolSpecInline: React.FC<InlineProps> = ({
  toolType,
  fallbackCode,
  extra,
  className = '',
}) => {
  const d = getToolDetailFields(toolType, fallbackCode);
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-snug text-slate-600 dark:text-slate-300 ${className}`}
    >
      <span>
        <span className="text-slate-500 dark:text-slate-400">Brand:</span>{' '}
        <span className="font-medium text-slate-800 dark:text-slate-100">{d.brand}</span>
      </span>
      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
        ·
      </span>
      <span>
        <span className="text-slate-500 dark:text-slate-400">Tipe:</span>{' '}
        <span className="font-medium text-slate-800 dark:text-slate-100">{d.toolType}</span>
      </span>
      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
        ·
      </span>
      <span>
        <span className="text-slate-500 dark:text-slate-400">Material:</span>{' '}
        <span className="font-medium text-slate-800 dark:text-slate-100">{d.material}</span>
      </span>
      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
        ·
      </span>
      <span>
        <span className="text-slate-500 dark:text-slate-400">Spek:</span>{' '}
        <span className="font-mono font-semibold text-blue-700 dark:text-cyan-300">
          {d.specification}
        </span>
      </span>
      {extra && (
        <>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>{extra}</span>
        </>
      )}
    </div>
  );
};

interface SummaryBoxProps {
  toolType?: Partial<ToolType> | null;
  toolCode?: string;
  extraNote?: React.ReactNode;
  className?: string;
}

export const ToolSpecSummaryBox: React.FC<SummaryBoxProps> = ({
  toolType,
  toolCode,
  extraNote,
  className = '',
}) => {
  const d = getToolDetailFields(toolType, toolCode);
  return (
    <div
      className={`rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-slate-50/90 dark:bg-[#0B1220] px-3 py-2 text-xs ${className}`}
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Brand</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={d.brand}>
            {d.brand}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Tipe Alat</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={d.toolType}>
            {d.toolType}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Material</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={d.material}>
            {d.material}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Spesifikasi</div>
          <div
            className="font-mono font-semibold text-blue-700 dark:text-cyan-300 truncate"
            title={d.specification}
          >
            {d.specification}
          </div>
        </div>
      </div>
      {extraNote && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-200 dark:border-[#1E2D45] font-mono text-[11px] text-slate-600 dark:text-slate-400">
          {extraNote}
        </div>
      )}
    </div>
  );
};
