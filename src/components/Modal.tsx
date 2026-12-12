import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | 'drawer-right';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  '2xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  'drawer-right': 'max-w-lg h-full max-h-none rounded-none border-y-0 border-r-0',
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerExtra?: React.ReactNode;
  size?: ModalSize;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  labelledById?: string;
  closeLabel?: string;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  closeDisabled = false,
  title,
  subtitle,
  headerExtra,
  size = 'lg',
  maxWidthClass,
  children,
  footer,
  labelledById,
  closeLabel = 'Tutup dialog',
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const autoId = React.useId();
  const titleId = labelledById || autoId;

  useDialogA11y({
    open,
    onClose,
    closeDisabled,
    containerRef: panelRef,
  });

  if (!open) return null;

  const isDrawer = size === 'drawer-right';
  const widthCls = maxWidthClass || SIZE_CLASSES[size];

  const handleBackdropClick = () => {
    if (!closeDisabled) onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      onClick={handleBackdropClick}
      className={
        isDrawer
          ? 'no-print fixed inset-0 z-50 flex justify-end bg-slate-950/65'
          : 'no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4'
      }
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${widthCls} ${
          isDrawer
            ? 'h-full flex flex-col border-l'
            : 'max-h-[90vh] flex flex-col rounded-xl border shadow-2xl overflow-hidden'
        } border-slate-200 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] text-slate-900 dark:text-slate-100 outline-none`}
      >
        {(title || headerExtra) && (
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-[var(--surface-border)] shrink-0">
            <div className="min-w-0">
              {title && (
                <h2
                  id={titleId}
                  className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug"
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{subtitle}</p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {headerExtra}
              <button
                type="button"
                disabled={closeDisabled}
                onClick={onClose}
                aria-label={closeLabel}
                className="exec-touch inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220]/60 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
