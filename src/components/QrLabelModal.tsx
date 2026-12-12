import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode } from 'lucide-react';
import { Modal } from './Modal';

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
    <Modal
      open={true}
      onClose={onClose}
      size="2xl"
      title={`Label QR Code (${items.length} unit)`}
      subtitle="QR hanya memuat identifier Unit_ID yang aman untuk pemindaian gudang."
      closeLabel="Tutup label QR"
      headerExtra={
        <div className="no-print flex items-center gap-2">
          {items.length === 1 && qrMap[items[0].unitId] && (
            <button
              type="button"
              onClick={() => downloadSingle(items[0].unitId)}
              className="exec-btn-secondary exec-touch inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              PNG
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Cetak Label
          </button>
        </div>
      }
    >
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
              <div className="h-36 w-36 rounded border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center gap-1.5 text-slate-600">
                <QrCode className="h-7 w-7" aria-hidden="true" />
                <span className="text-xs font-medium">Membuat QR...</span>
              </div>
            )}
            <div className="mt-2 text-center w-full">
              <div className="font-mono text-sm font-semibold tracking-tight text-slate-950">
                {it.unitId}
              </div>
              {it.specification && (
                <div className="mt-0.5 font-mono text-xs font-bold text-slate-900 truncate">
                  {it.specification}
                </div>
              )}
              <div className="mt-0.5 text-xs font-medium text-slate-700 truncate">
                {it.toolCode} {it.rack ? `· Rak ${it.rack}` : ''}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
};
