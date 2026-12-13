import React, { useId, useMemo, useRef, useState } from 'react';
import { Download, Printer, Search, Sparkles, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { exportAoaSheetToXlsx } from '../lib/excel';
import { sanitizeExcelCell } from '../lib/security';
import { matchesToolSearch } from '../lib/toolDetails';
import { todayISO, type RegrindOrder, type ToolType, type ToolUnit } from '../types/domain';
import { ToolSpecInline } from './ToolSpecDetails';

interface Props {
  order?: RegrindOrder | null;
  toolUnits: ToolUnit[];
  toolTypeMap: Record<string, ToolType>;
  reservedUnitOrderMap?: Record<string, string>;
  defaultPreparedBy?: string;
  onClose: () => void;
}

const DEFAULT_ITEM_LABEL = '锯片与刀具磨削服务 (Jasa Pengasahan Saw Blade & Cutter)';

const FOOTER_REMARKS = [
  '1. The procurement of regular goods will be completed within 3-10 working days;/常规货物的请购将在3-10个工作日完成;',
  '2. For urgent goods, please fill in the expected delivery date in the remarks column;/加急货物请将期望交期填写在备注栏中;',
  '3. Please indicate the application quantity in the purpose;/请在用途中说明申请数量的依据;',
  '4. Please fill in the remarks column with the current inventory and the last requisition time (if it has been purchased before)./请在备注栏中填写目前的库存和上一次的请购时间（如果之前请购过）',
];

function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${Number(d)}/${Number(m)}/${y}`;
}

export const PurchaseRequisitionModal: React.FC<Props> = ({
  order,
  toolUnits,
  toolTypeMap,
  reservedUnitOrderMap,
  defaultPreparedBy = '',
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const deptId = useId();
  const reqDateId = useId();
  const docCodeId = useId();
  const prepId = useId();
  const apprId = useId();
  const pickerSearchId = useId();

  useDialogA11y({ open: true, onClose, containerRef: panelRef });

  const unitById = useMemo(() => {
    const map: Record<string, ToolUnit> = {};
    toolUnits.forEach((u) => {
      map[u.unitId] = u;
    });
    return map;
  }, [toolUnits]);

  const readyStockByCode = useMemo(() => {
    const counts: Record<string, number> = {};
    toolUnits.forEach((u) => {
      if (u.currentStatus === 'SIAP PAKAI') {
        counts[u.toolCode] = (counts[u.toolCode] || 0) + 1;
      }
    });
    return counts;
  }, [toolUnits]);

  const initialSelected = useMemo(() => {
    if (order && (order.unitIdsSent || []).length > 0) {
      return [...order.unitIdsSent];
    }
    if (order && (order.unitIdsPlanned || []).length > 0) {
      return [...(order.unitIdsPlanned || [])];
    }
    return toolUnits
      .filter(
        (u) =>
          u.currentStatus === 'MENUNGGU ASAH' &&
          (!reservedUnitOrderMap?.[u.unitId] ||
            reservedUnitOrderMap[u.unitId] === order?.orderId)
      )
      .map((u) => u.unitId);
  }, [order, toolUnits, reservedUnitOrderMap]);

  const selectablePool = useMemo(() => {
    const ids = new Set<string>();
    const list: ToolUnit[] = [];
    if (order) {
      [...(order.unitIdsSent || []), ...(order.unitIdsPlanned || [])].forEach((id) => {
        const u = unitById[id];
        if (u && !ids.has(id)) {
          ids.add(id);
          list.push(u);
        }
      });
    }
    toolUnits.forEach((u) => {
      if (
        u.currentStatus === 'MENUNGGU ASAH' &&
        !ids.has(u.unitId) &&
        (!reservedUnitOrderMap?.[u.unitId] ||
          reservedUnitOrderMap[u.unitId] === order?.orderId)
      ) {
        ids.add(u.unitId);
        list.push(u);
      }
    });
    return list;
  }, [order, toolUnits, unitById, reservedUnitOrderMap]);

  const excludedReservedCount = useMemo(() => {
    const ownSet = new Set([
      ...(order?.unitIdsSent || []),
      ...(order?.unitIdsPlanned || []),
    ]);
    return toolUnits.filter(
      (u) =>
        u.currentStatus === 'MENUNGGU ASAH' &&
        !ownSet.has(u.unitId) &&
        Boolean(reservedUnitOrderMap?.[u.unitId]) &&
        reservedUnitOrderMap?.[u.unitId] !== order?.orderId
    ).length;
  }, [toolUnits, reservedUnitOrderMap, order]);

  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelected);
  const [pickerOpen, setPickerOpen] = useState(
    !order ||
      ((order.unitIdsSent || []).length === 0 && (order.unitIdsPlanned || []).length === 0)
  );
  const [pickerSearch, setPickerSearch] = useState('');

  const [docCode, setDocCode] = useState('RDI-A-CG-01');
  const [department, setDepartment] = useState('Warehouse & Production');
  const [requestDate, setRequestDate] = useState(order?.tglPr || todayISO());
  const [preparedBy, setPreparedBy] = useState(defaultPreparedBy);
  const [approvedByDept, setApprovedByDept] = useState('');
  const [showPrice, setShowPrice] = useState(false);

  const [purposes, setPurposes] = useState<Record<string, string>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});

  const filteredPool = useMemo(() => {
    if (!pickerSearch.trim()) return selectablePool;
    return selectablePool.filter((u) =>
      matchesToolSearch(pickerSearch, toolTypeMap[u.toolCode], u)
    );
  }, [pickerSearch, selectablePool, toolTypeMap]);

  const rows = useMemo(() => {
    return selectedIds.map((uid, idx) => {
      const u = unitById[uid];
      const tt = u ? toolTypeMap[u.toolCode] : undefined;
      const priceVal = showPrice && tt?.regrindCost ? tt.regrindCost : null;
      return {
        no: idx + 1,
        item: DEFAULT_ITEM_LABEL,
        unitId: uid,
        brand: tt?.brand || '',
        cuttingTool: tt?.toolType || '',
        identNr: u?.identNr || '',
        toolId: u?.toolId || '',
        material: tt?.material || '',
        specification: tt?.specification || '',
        qty: 1,
        unit: tt?.uom || 'Pcs',
        price: priceVal,
        toolCode: u?.toolCode || '',
        purpose: purposes[uid] || '',
        remark: remarks[uid] || '',
      };
    });
  }, [selectedIds, unitById, toolTypeMap, showPrice, purposes, remarks]);

  const totalQty = rows.reduce((sum, r) => sum + r.qty, 0);
  const totalPrice = rows.reduce((sum, r) => sum + (r.price ?? 0), 0);
  const displayDate = formatDisplayDate(requestDate);

  const toggleUnit = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const autoFillStockRemarks = () => {
    const nextRemarks: Record<string, string> = { ...remarks };
    const nextPurposes: Record<string, string> = { ...purposes };
    rows.forEach((r) => {
      if (!nextRemarks[r.unitId] && r.toolCode) {
        const ready = readyStockByCode[r.toolCode] ?? 0;
        nextRemarks[r.unitId] = `Stok siap pakai: ${ready} ${r.unit}`;
      }
      if (!nextPurposes[r.unitId]) {
        nextPurposes[r.unitId] = order
          ? `Asah rutin (${order.orderId})`
          : 'Pengajuan asah rutin';
      }
    });
    setRemarks(nextRemarks);
    setPurposes(nextPurposes);
  };

  const exportPrXlsx = async () => {
    const s = (v: unknown) => sanitizeExcelCell(v);
    const aoa: unknown[][] = [
      ['Rayard', '', 'PURCHASE REQUISITION / 请购单', '', '', '', '', '', '', '', '', '', '', ''],
      ['', '', '', '', '', '', '', '', '', '', '', '', '', s(docCode)],
      [
        'Department / 申请部门 :',
        s(department),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'Request Date / 申请日期 :',
        '',
        s(displayDate),
        '',
      ],
      [],
      [
        'No',
        'Item/品名',
        'Unit_ID',
        'Brand / 品牌',
        'Cutting Tool / 刀具类型',
        'Ident. Nr. / 识别编号',
        'Tool ID / 工具编号',
        'Material Bahan / 刀具材料',
        'Specification / 规格',
        'Qty/数量',
        'Unit/单位',
        'Price/单价',
        'Purpose/用途',
        'Remarks/备注',
      ],
      ...rows.map((r) => [
        r.no,
        s(r.item),
        s(r.unitId),
        s(r.brand),
        s(r.cuttingTool),
        s(r.identNr),
        s(r.toolId),
        s(r.material),
        s(r.specification),
        r.qty,
        s(r.unit),
        r.price !== null ? r.price : '',
        s(r.purpose),
        s(r.remark),
      ]),
      [
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'TOTAL',
        totalQty,
        rows[0]?.unit || 'Pcs',
        showPrice && totalPrice > 0 ? totalPrice : '',
        '',
        '',
      ],
      [],
      [
        'Demand department / 申请部门',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'Purchasing department / 采购部',
        '',
        '',
        '',
        'General manager / 总经理',
        '',
      ],
      [
        'Prepare By',
        '',
        '',
        'Approved By',
        '',
        '',
        '',
        '',
        'Received By',
        '',
        'Reviewed By',
        '',
        'Approved By',
        '',
      ],
      [
        s(preparedBy),
        '',
        '',
        s(approvedByDept),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ],
      [
        `Date: ${displayDate}`,
        '',
        '',
        `Date: ${displayDate}`,
        '',
        '',
        '',
        '',
        'Date:',
        '',
        'Date:',
        '',
        'Date:',
        '',
      ],
      [],
      ['Remarks/备注:'],
      ...FOOTER_REMARKS.map((line) => [line]),
    ];

    const totalRowIdx = 5 + rows.length;
    const sigStart = totalRowIdx + 2;
    const noteStart = sigStart + 5;

    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: 0, c: 2 }, e: { r: 0, c: 13 } },
      { s: { r: 2, c: 1 }, e: { r: 2, c: 9 } },
      { s: { r: 2, c: 10 }, e: { r: 2, c: 11 } },
      { s: { r: 2, c: 12 }, e: { r: 2, c: 13 } },
      { s: { r: sigStart, c: 0 }, e: { r: sigStart, c: 5 } },
      { s: { r: sigStart, c: 8 }, e: { r: sigStart, c: 11 } },
      { s: { r: sigStart, c: 12 }, e: { r: sigStart, c: 13 } },
      { s: { r: sigStart + 1, c: 0 }, e: { r: sigStart + 1, c: 2 } },
      { s: { r: sigStart + 1, c: 3 }, e: { r: sigStart + 1, c: 5 } },
      { s: { r: sigStart + 1, c: 8 }, e: { r: sigStart + 1, c: 9 } },
      { s: { r: sigStart + 1, c: 10 }, e: { r: sigStart + 1, c: 11 } },
      { s: { r: sigStart + 1, c: 12 }, e: { r: sigStart + 1, c: 13 } },
      { s: { r: sigStart + 2, c: 0 }, e: { r: sigStart + 2, c: 2 } },
      { s: { r: sigStart + 2, c: 3 }, e: { r: sigStart + 2, c: 5 } },
      { s: { r: sigStart + 3, c: 0 }, e: { r: sigStart + 3, c: 2 } },
      { s: { r: sigStart + 3, c: 3 }, e: { r: sigStart + 3, c: 5 } },
      { s: { r: sigStart + 3, c: 8 }, e: { r: sigStart + 3, c: 9 } },
      { s: { r: sigStart + 3, c: 10 }, e: { r: sigStart + 3, c: 11 } },
      { s: { r: sigStart + 3, c: 12 }, e: { r: sigStart + 3, c: 13 } },
      { s: { r: noteStart, c: 0 }, e: { r: noteStart, c: 13 } },
      ...FOOTER_REMARKS.map((_, i) => ({
        s: { r: noteStart + 1 + i, c: 0 },
        e: { r: noteStart + 1 + i, c: 13 },
      })),
    ];

    const colWidths = [5, 34, 13, 12, 13, 16, 14, 11, 24, 8, 8, 13, 22, 24];
    const suffix = order ? `${order.orderId}_${requestDate}` : requestDate;
    await exportAoaSheetToXlsx({
      sheetName: 'Purchase Requisition',
      fileName: `PR_Asah_${suffix}.xlsx`,
      aoa,
      merges,
      colWidths,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-2 sm:p-4 pr-modal-backdrop"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1280px] max-h-[94vh] flex flex-col rounded-2xl border border-slate-200 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] overflow-hidden pr-modal-container outline-none"
      >
        {/* Toolbar (hidden on print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[var(--surface-border)] px-5 py-3.5">
          <div>
            <h2
              id={titleId}
              className="font-display text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Purchase Requisition / 请购单 — Pengajuan Asah ({rows.length} unit)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Format standar {docCode}.{' '}
              {order
                ? `Referensi order: ${order.orderId} (${order.vendorName}).`
                : 'Pilih unit MENUNGGU ASAH untuk dicetak atau diunduh ke Excel.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="exec-btn-secondary exec-touch rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              {pickerOpen ? 'Sembunyikan Pilihan Unit' : `Pilih Unit (${selectedIds.length})`}
            </button>
            <button
              type="button"
              onClick={autoFillStockRemarks}
              disabled={rows.length === 0}
              className="exec-btn-secondary exec-touch inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
              title="Isi otomatis kolom Purpose & Remarks dengan stok SIAP PAKAI terkini"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
              Isi Info Stok
            </button>
            <button
              type="button"
              onClick={exportPrXlsx}
              disabled={rows.length === 0}
              className="exec-btn-secondary exec-touch inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export XLSX
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={rows.length === 0}
              className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Cetak (A4 Landscape)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="exec-touch inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Tutup dialog Purchase Requisition"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-100 dark:bg-[#0B1220] pr-modal-scroll">
          {/* Quick form metadata controls (hidden on print) */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] p-3 text-xs">
            <div className="lg:col-span-2">
              <label htmlFor={deptId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Department / 申请部门
              </label>
              <input
                id={deptId}
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor={reqDateId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Request Date
              </label>
              <input
                id={reqDateId}
                type="date"
                value={requestDate}
                onChange={(e) => setRequestDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor={docCodeId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Kode Dokumen
              </label>
              <input
                id={docCodeId}
                type="text"
                value={docCode}
                onChange={(e) => setDocCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor={prepId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Prepare By
              </label>
              <input
                id={prepId}
                type="text"
                value={preparedBy}
                onChange={(e) => setPreparedBy(e.target.value)}
                placeholder="Nama pembuat"
                className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex flex-col justify-between">
              <label htmlFor={apprId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Approved By (Dept)
              </label>
              <input
                id={apprId}
                type="text"
                value={approvedByDept}
                onChange={(e) => setApprovedByDept(e.target.value)}
                placeholder="Nama SPV/Mgr"
                className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-[var(--surface-border)]">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                />
                Tampilkan estimasi biaya asah di kolom Price/单价 (dari Master Tool)
              </label>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Kolom Purpose &amp; Remarks dapat langsung diketik di dalam tabel di bawah.
              </span>
            </div>
          </div>

          {/* Unit Picker (hidden on print) */}
          {pickerOpen && (
            <div className="no-print rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <label htmlFor={pickerSearchId} className="sr-only">
                    Cari unit untuk Purchase Requisition
                  </label>
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id={pickerSearchId}
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Cari ID Unit, No. Identifikasi, Brand, Tipe, Material, atau Spesifikasi..."
                    className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(filteredPool.map((u) => u.unitId))}
                    className="text-blue-700 dark:text-cyan-400 font-medium hover:underline cursor-pointer"
                  >
                    Pilih semua ({filteredPool.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>
              {excludedReservedCount > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {excludedReservedCount} unit MENUNGGU ASAH sudah diajukan di PR lain dan disembunyikan dari daftar.
                </p>
              )}
              {filteredPool.length === 0 ? (
                <p className="text-slate-600 dark:text-slate-400 py-2">
                  {excludedReservedCount > 0 && !pickerSearch.trim()
                    ? 'Semua unit MENUNGGU ASAH sudah diajukan di PR lain.'
                    : 'Tidak ada unit yang cocok.'}
                </p>
              ) : (
                <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {filteredPool.map((u) => {
                    const tt = toolTypeMap[u.toolCode];
                    const checked = selectedIds.includes(u.unitId);
                    return (
                      <label
                        key={u.unitId}
                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 cursor-pointer ${
                          checked
                            ? 'border-blue-600/60 bg-blue-50/70 dark:border-cyan-500/50 dark:bg-cyan-950/30'
                            : 'border-slate-200 dark:border-[var(--surface-border)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleUnit(u.unitId)}
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0 leading-tight">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {u.unitId}
                            {u.identNr ? (
                              <span className="font-normal text-slate-600 dark:text-slate-400">
                                {' '}· Ident {u.identNr}
                              </span>
                            ) : null}
                          </div>
                          <ToolSpecInline toolType={tt} fallbackCode={u.toolCode} className="mt-0.5" />
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <p className="no-print md:hidden text-xs font-medium text-slate-700 dark:text-slate-300">
            Geser tabel formulir A4 ke samping untuk memeriksa seluruh kolom, atau tekan Cetak / Export XLSX.
          </p>

          {/* Printable Purchase Requisition Sheet (RDI-A-CG-01) */}
          <div className="pr-print-sheet overflow-x-auto rounded-lg border border-slate-300 bg-white p-5 text-black shadow-xs">
            <div className="min-w-[1020px]">
              {/* Top header with logo & title */}
              <div className="flex items-center justify-between pb-1">
                <div className="w-36 flex items-center justify-center">
                  <div className="inline-flex items-center justify-center rounded-full bg-[#D71920] px-5 py-1.5 text-white font-display font-extrabold italic tracking-tight text-lg shadow-none">
                    Rayard
                  </div>
                </div>
                <div className="flex-1 text-center text-xl font-bold tracking-wide text-black">
                  PURCHASE REQUISITION / 请购单
                </div>
                <div className="w-36 text-right text-[10px] font-semibold text-black self-end">
                  {docCode}
                </div>
              </div>

              {/* Department & Request Date row */}
              <div className="mt-2 grid grid-cols-12 border-t border-x border-slate-400 text-[11px]">
                <div className="col-span-2 border-r border-slate-300 px-2 py-1 text-center leading-tight">
                  <div>Department :</div>
                  <div>申请部门:</div>
                </div>
                <div className="col-span-7 border-r border-slate-300 px-3 py-1 flex items-center font-bold text-sm">
                  {department}
                </div>
                <div className="col-span-1 border-r border-slate-300 px-1.5 py-1 leading-tight text-[10px]">
                  <div>Request Date :</div>
                  <div>申请日期:</div>
                </div>
                <div className="col-span-2 px-2 py-1 flex items-center justify-center font-bold text-xs">
                  {displayDate}
                </div>
              </div>

              {/* Main 14-column PR table */}
              <table className="pr-table w-full border-collapse border border-black text-[10px] text-black mt-2">
                <thead>
                  <tr className="bg-white text-black font-bold text-center">
                    <th className="border border-black px-1 py-1.5 w-8">No</th>
                    <th className="border border-black px-1.5 py-1.5 w-44">Item/品名</th>
                    <th className="border border-black px-1.5 py-1.5 w-20">Unit_ID</th>
                    <th className="border border-black px-1.5 py-1.5 w-16">Brand / 品牌</th>
                    <th className="border border-black px-1.5 py-1.5 w-20">Cutting Tool / 刀具类型</th>
                    <th className="border border-black px-1.5 py-1.5 w-24">Ident. Nr. / 识别编号</th>
                    <th className="border border-black px-1.5 py-1.5 w-24">Tool ID / 工具编号</th>
                    <th className="border border-black px-1 py-1.5 w-16">Material Bahan / 刀具材料</th>
                    <th className="border border-black px-1.5 py-1.5 w-36">Specification / 规格</th>
                    <th className="border border-black px-1 py-1.5 w-11">Qty/数量</th>
                    <th className="border border-black px-1 py-1.5 w-11">Unit/单位</th>
                    <th className="border border-black px-1.5 py-1.5 w-20">Price/单价</th>
                    <th className="border border-black px-1.5 py-1.5 w-28">Purpose/用途</th>
                    <th className="border border-black px-1.5 py-1.5 w-28">Remarks/备注</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="border border-black py-6 text-center text-slate-600">
                        Belum ada unit dipilih. Pilih minimal 1 unit di atas.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => (
                      <tr key={r.unitId} className="align-middle">
                        <td className="border border-black px-1 py-1 text-center">{r.no}</td>
                        <td className="border border-black px-1.5 py-1 text-center leading-tight">
                          {r.item}
                        </td>
                        <td className="border border-black px-1.5 py-1 font-mono whitespace-nowrap">
                          {r.unitId}
                        </td>
                        <td className="border border-black px-1.5 py-1 whitespace-nowrap">
                          {r.brand}
                        </td>
                        <td className="border border-black px-1.5 py-1 whitespace-nowrap">
                          {r.cuttingTool}
                        </td>
                        <td className="border border-black px-1.5 py-1 font-mono whitespace-nowrap">
                          {r.identNr}
                        </td>
                        <td className="border border-black px-1.5 py-1 font-mono whitespace-nowrap">
                          {r.toolId}
                        </td>
                        <td className="border border-black px-1 py-1 text-center">
                          {r.material}
                        </td>
                        <td className="border border-black px-1.5 py-1 font-mono whitespace-nowrap">
                          {r.specification}
                        </td>
                        <td className="border border-black px-1 py-1 text-center tabular-nums">
                          {r.qty}
                        </td>
                        <td className="border border-black px-1 py-1 text-center">{r.unit}</td>
                        <td className="border border-black px-1.5 py-1 text-right tabular-nums">
                          {r.price !== null ? r.price.toLocaleString('id-ID') : ''}
                        </td>
                        <td className="border border-black p-0.5">
                          <input
                            type="text"
                            aria-label={`Purpose untuk ${r.unitId}`}
                            value={r.purpose}
                            onChange={(e) =>
                              setPurposes((prev) => ({ ...prev, [r.unitId]: e.target.value }))
                            }
                            className="w-full bg-transparent px-1 py-0.5 text-[10px] text-black focus:bg-blue-50"
                          />
                        </td>
                        <td className="border border-black p-0.5">
                          <input
                            type="text"
                            aria-label={`Remarks untuk ${r.unitId}`}
                            value={r.remark}
                            onChange={(e) =>
                              setRemarks((prev) => ({ ...prev, [r.unitId]: e.target.value }))
                            }
                            className="w-full bg-transparent px-1 py-0.5 text-[10px] text-black focus:bg-blue-50"
                          />
                        </td>
                      </tr>
                    ))
                  )}
                  {/* TOTAL row */}
                  <tr>
                    <td colSpan={8} className="border-0" />
                    <td className="border border-black px-2 py-1.5 text-center font-bold">
                      TOTAL
                    </td>
                    <td className="border border-black px-1 py-1.5 text-center font-bold tabular-nums">
                      {totalQty}
                    </td>
                    <td className="border border-black px-1 py-1.5 text-center font-medium">
                      {rows[0]?.unit || 'Pcs'}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 text-right font-bold tabular-nums">
                      {showPrice && totalPrice > 0 ? totalPrice.toLocaleString('id-ID') : ''}
                    </td>
                    <td colSpan={2} className="border-0" />
                  </tr>
                </tbody>
              </table>

              {/* Signature blocks */}
              <div className="mt-4 grid grid-cols-12 gap-4 text-[10px] text-black">
                <div className="col-span-5 border border-black">
                  <div className="border-b border-black py-1 text-center font-bold leading-tight">
                    <div>Demand department</div>
                    <div>申请部门</div>
                  </div>
                  <div className="grid grid-cols-2 border-b border-black text-center font-medium">
                    <div className="border-r border-black py-0.5">Prepare By</div>
                    <div className="py-0.5">Approved By</div>
                  </div>
                  <div className="grid grid-cols-2 h-14 text-center items-end pb-1">
                    <div className="border-r border-black h-full flex items-end justify-center pb-1 font-medium">
                      {preparedBy}
                    </div>
                    <div className="h-full flex items-end justify-center pb-1 font-medium">
                      {approvedByDept}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 border-t border-black text-[9px]">
                    <div className="border-r border-black px-1.5 py-0.5 flex justify-between">
                      <span>Date:</span>
                      <span>{displayDate}</span>
                    </div>
                    <div className="px-1.5 py-0.5 flex justify-between">
                      <span>Date:</span>
                      <span>{displayDate}</span>
                    </div>
                  </div>
                </div>

                <div className="col-span-1" />

                <div className="col-span-6 grid grid-cols-3 border border-black">
                  <div className="col-span-2 border-r border-black">
                    <div className="border-b border-black py-1 text-center font-bold leading-tight">
                      <div>Purchasing department</div>
                      <div>采购部</div>
                    </div>
                    <div className="grid grid-cols-2 border-b border-black text-center font-medium">
                      <div className="py-0.5">Received By</div>
                      <div className="py-0.5">Reviewed By</div>
                    </div>
                    <div className="h-14" />
                    <div className="border-t border-black px-1.5 py-0.5 grid grid-cols-2 text-[9px]">
                      <span>Date :</span>
                      <span>Date :</span>
                    </div>
                  </div>
                  <div className="col-span-1">
                    <div className="border-b border-black py-1 text-center font-bold leading-tight">
                      <div>General manager</div>
                      <div>总经理</div>
                    </div>
                    <div className="border-b border-black py-0.5 text-center font-medium">
                      Approved By
                    </div>
                    <div className="h-14" />
                    <div className="border-t border-black px-1.5 py-0.5 text-[9px]">
                      <span>Date :</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Remarks */}
              <div className="mt-3 text-[9px] leading-relaxed text-black">
                <div className="font-bold">Remarks/备注:</div>
                <div className="border border-slate-400 px-2 py-1 mt-0.5 space-y-0.5">
                  {FOOTER_REMARKS.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
