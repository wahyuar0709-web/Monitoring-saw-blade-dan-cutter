import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, Download } from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';

interface LabelItem {
  unitId: string;
  toolCode: string;
  toolName?: string;
  specification?: string;
  rack?: string;
}

interface Props {
  items: LabelItem[];
  onClose: () => void;
}

export const QrLabelModal: React.FC<Props> = ({ items, onClose }) => {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  useEscapeKey(true, onClose);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const it of items) {
        try {
          // Only encode safe Unit_ID identifier (never sensitive data)
          next[it.unitId] = await QRCode.toDataURL(it.unitId, {
            width: 240,
            margin: 1,
            color: { dark: '#0B1220', light: '#FFFFFF' },
          });
        } catch {
          next[it.unitId] = '';
        }
      }
      if (!cancelled) setQrMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [items]);

  const downloadSingle = (unitId: string) => {
    const url = qrMap[unitId];
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `QR-${unitId}.png`;
    a.click();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E]"
      >
        <div className="no-print flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Label QR Code ({items.length} unit)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              QR hanya memuat identifier Unit_ID yang aman untuk pemindaian gudang.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {items.length === 1 && qrMap[items[0].unitId] && (
              <button
                type="button"
                onClick={() => downloadSingle(items[0].unitId)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Label
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {items.map((it) => (
              <div
                key={it.unitId}
                className="flex flex-col items-center rounded-md border border-slate-300 bg-white p-4 text-slate-950"
              >
                {qrMap[it.unitId] ? (
                  <img
                    src={qrMap[it.unitId]}
                    alt={`QR Code ${it.unitId}`}
                    className="h-36 w-36 object-contain"
                  />
                ) : (
                  <div className="h-36 w-36 bg-slate-100 animate-pulse rounded" />
                )}
                <div className="mt-2 text-center w-full">
                  <div className="font-mono text-sm font-semibold tracking-tight text-slate-950">
                    {it.unitId}
                  </div>
                  {it.specification && (
                    <div className="mt-0.5 font-mono text-[11px] font-bold text-slate-900 truncate">
                      {it.specification}
                    </div>
                  )}
                  <div className="mt-0.5 text-[10px] font-medium text-slate-600 truncate">
                    {it.toolCode} {it.rack ? `· Rak ${it.rack}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
