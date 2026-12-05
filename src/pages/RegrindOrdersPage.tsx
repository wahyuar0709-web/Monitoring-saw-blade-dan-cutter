import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  PackageCheck,
  Plus,
  Send,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import {
  createProblemAction,
  createRegrindOrder,
  executeMovementTransaction,
  updateRegrindOrderMeta,
} from '../services/firestoreService';
import {
  canOperate,
  daysBetween,
  todayISO,
  type RegrindOrder,
} from '../types/domain';

export const RegrindOrdersPage: React.FC = () => {
  const {
    profile,
    vendors,
    vendorMap,
    toolUnits,
    toolTypeMap,
    regrindOrders,
    refreshAll,
    notify,
  } = useApp();

  const operable = canOperate(profile?.role);
  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'SELESAI'>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [tglPr, setTglPr] = useState(todayISO());
  const [tglBc, setTglBc] = useState('');
  const [bcType, setBcType] = useState('Non-BC');
  const [noBc, setNoBc] = useState('');
  const [noSj, setNoSj] = useState('');
  const [totalCost, setTotalCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Send modal
  const [sendOrder, setSendOrder] = useState<RegrindOrder | null>(null);
  const [selectedToSend, setSelectedToSend] = useState<string[]>([]);
  const [sendDate, setSendDate] = useState(todayISO());

  // Partial receive modal
  const [recvOrder, setRecvOrder] = useState<RegrindOrder | null>(null);
  const [recvOutcomes, setRecvOutcomes] = useState<Record<string, 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP'>>({});
  const [selectedToRecv, setSelectedToRecv] = useState<string[]>([]);
  const [recvDate, setRecvDate] = useState(todayISO());
  const [recvRemark, setRecvRemark] = useState('');

  const waitingUnits = useMemo(
    () => toolUnits.filter((u) => u.currentStatus === 'MENUNGGU ASAH'),
    [toolUnits]
  );

  const filteredOrders = useMemo(() => {
    return regrindOrders.filter((o) => {
      if (statusFilter === 'OPEN') return o.status !== 'SELESAI';
      if (statusFilter === 'SELESAI') return o.status === 'SELESAI';
      return true;
    });
  }, [regrindOrders, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenVendor = vendorId || activeVendors[0]?.vendorId;
    if (!chosenVendor) {
      notify('Belum ada vendor aktif.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const id = await createRegrindOrder({
        vendorId: chosenVendor,
        vendorName: vendorMap[chosenVendor]?.vendorName || chosenVendor,
        tglPr,
        tglBc,
        noBc,
        bcType,
        noSj,
        totalCost: Number(totalCost) || 0,
        notes,
      });
      notify(`Order pengasahan ${id} dibuat.`, 'success');
      setCreateOpen(false);
      setNoBc('');
      setNoSj('');
      setNotes('');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat order.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchSend = async () => {
    if (!sendOrder || selectedToSend.length === 0) return;
    setBusy(true);
    let ok = 0;
    try {
      for (const uid of selectedToSend) {
        const u = toolUnits.find((x) => x.unitId === uid);
        await executeMovementTransaction({
          unitId: uid,
          activity: 'KIRIM KE VENDOR ASAH',
          eventDate: sendDate,
          vendorId: sendOrder.vendorId,
          orderId: sendOrder.orderId,
          pic: profile?.displayName || 'Warehouse',
          specificationSnapshot: u ? toolTypeMap[u.toolCode]?.specification || '' : '',
          remark: `Kirim batch order ${sendOrder.orderId}${sendOrder.noBc ? ` · BC ${sendOrder.noBc}` : ''}`,
        });
        ok += 1;
      }
      notify(`${ok} unit dikirim pada order ${sendOrder.orderId}.`, 'success');
      setSendOrder(null);
      setSelectedToSend([]);
      await refreshAll();
    } catch (err) {
      notify(`Berhasil ${ok} unit. Error: ${err instanceof Error ? err.message : err}`, 'error');
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handlePartialReceive = async () => {
    if (!recvOrder || selectedToRecv.length === 0) return;
    setBusy(true);
    let ok = 0;
    try {
      for (const uid of selectedToRecv) {
        const u = toolUnits.find((x) => x.unitId === uid);
        const outcome = recvOutcomes[uid] || 'SIAP PAKAI';
        await executeMovementTransaction({
          unitId: uid,
          activity: 'SELESAI DIASAH',
          eventDate: recvDate,
          vendorId: recvOrder.vendorId,
          orderId: recvOrder.orderId,
          receiptOutcome: outcome,
          pic: profile?.displayName || 'Warehouse',
          specificationSnapshot: u ? toolTypeMap[u.toolCode]?.specification || '' : '',
          remark: recvRemark.trim() || `Terima dari order ${recvOrder.orderId} (${outcome})`,
        });
        ok += 1;
      }
      notify(`${ok} unit diterima dari order ${recvOrder.orderId}.`, 'success');
      setRecvOrder(null);
      setSelectedToRecv([]);
      setRecvRemark('');
      await refreshAll();
    } catch (err) {
      notify(`Berhasil ${ok} unit. Error: ${err instanceof Error ? err.message : err}`, 'error');
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const flagDiscrepancy = async (o: RegrindOrder) => {
    const missing = (o.unitIdsSent || []).filter((u) => !(o.unitIdsReceived || []).includes(u));
    await updateRegrindOrderMeta(o.orderId, { status: 'DISCREPANCY' });
    await createProblemAction({
      orderId: o.orderId,
      unitId: missing[0] || '',
      category: 'DISCREPANCY',
      description: `Selisih Qty Order ${o.orderId}: kirim ${o.qtySent}, terima ${o.qtyReceived}. Belum kembali: ${missing.join(', ') || '-'}`,
      pic: profile?.displayName || 'Warehouse',
      dueDate: todayISO(),
      actionPlan: 'Konfirmasi ke vendor dan telusuri unit yang belum diterima.',
    });
    notify(`Order ${o.orderId} ditandai DISCREPANCY & dicatat di Problem & Action.`, 'warning');
    await refreshAll();
  };

  const exportXlsx = () => {
    const rows = filteredOrders.map((o) => ({
      Order_ID: o.orderId,
      Vendor_ID: o.vendorId,
      Vendor: o.vendorName,
      Tgl_PR: o.tglPr,
      Tipe_BC: o.bcType,
      No_BC: o.noBc,
      Tgl_BC: o.tglBc,
      No_SJ: o.noSj,
      Tgl_Kirim: o.tglKirim,
      Tgl_Terima: o.tglTerima,
      Qty_Kirim: o.qtySent,
      Qty_Terima: o.qtyReceived,
      Lead_Time_Hari: o.tglKirim ? daysBetween(o.tglKirim, o.tglTerima || undefined) ?? '' : '',
      Status: o.status,
      Biaya_Total: o.totalCost,
      Catatan: o.notes,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Regrind Orders');
    XLSX.writeFile(wb, `Kontrol_Asah_${todayISO()}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Kontrol Asah / Regrind Orders ({filteredOrders.length})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {waitingUnits.length} unit MENUNGGU ASAH siap dikirim · Mendukung penerimaan parsial per Unit_ID & pelacakan BC.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportXlsx}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#1E2D45] px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            XLSX
          </button>
          {operable && (
            <button
              type="button"
              onClick={() => {
                setVendorId(activeVendors[0]?.vendorId || '');
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Buat Order Asah
            </button>
          )}
        </div>
      </div>

      <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white/80 dark:bg-[#111B2E] p-1 shadow-2xs">
        {(['ALL', 'OPEN', 'SELESAI'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
              statusFilter === s
                ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                : 'text-slate-500'
            }`}
          >
            {s === 'ALL' ? 'Semua' : s === 'OPEN' ? 'Aktif / Parsial' : 'Selesai'}
          </button>
        ))}
      </div>

      {filteredOrders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E2D45] p-10 text-center text-xs text-slate-500">
          Belum ada Regrind Order. Klik <strong>Buat Order Asah</strong> untuk mengirim unit MENUNGGU ASAH ke vendor.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((o) => {
            const sla = vendorMap[o.vendorId]?.slaProcessDays ?? 30;
            const lt = o.tglKirim ? daysBetween(o.tglKirim, o.tglTerima || undefined) : null;
            const overdue = lt !== null && lt > sla && o.status !== 'SELESAI';
            const outstanding = (o.unitIdsSent || []).filter(
              (id) => !(o.unitIdsReceived || []).includes(id)
            );

            return (
              <div
                key={o.orderId}
                className="exec-card bg-white dark:bg-[#111B2E] p-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                        {o.orderId}
                      </span>
                      <span className="text-xs text-slate-500">·</span>
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {o.vendorId} — {o.vendorName}
                      </span>
                      <span className="text-xs text-slate-500">·</span>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          o.status === 'SELESAI'
                            ? 'text-emerald-500'
                            : o.status === 'DISCREPANCY'
                            ? 'text-red-500'
                            : o.status === 'PARSIAL'
                            ? 'text-amber-500'
                            : 'text-indigo-400'
                        }`}
                      >
                        {o.status}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                      <span>PR: {o.tglPr || '—'}</span>
                      <span>
                        {o.bcType || 'Non-BC'}
                        {o.noBc ? ` ${o.noBc}` : ''}
                        {o.tglBc ? ` (${o.tglBc})` : ''}
                      </span>
                      {o.noSj && <span>SJ: {o.noSj}</span>}
                      <span>Kirim: {o.tglKirim || '—'}</span>
                      <span>Terima: {o.tglTerima || '—'}</span>
                      <span className={overdue ? 'text-red-500 font-semibold' : ''}>
                        LT: {lt !== null ? `${lt} hr` : '—'} (SLA {sla} hr)
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
                      Terima <strong>{o.qtyReceived}</strong> / {o.qtySent}
                    </div>
                    {operable && o.status !== 'SELESAI' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSendOrder(o);
                            setSelectedToSend([]);
                            setSendDate(todayISO());
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-[#1E2D45] px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
                        >
                          <Send className="h-3 w-3 text-amber-500" />
                          Kirim Unit
                        </button>
                        {outstanding.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecvOrder(o);
                              setSelectedToRecv(outstanding);
                              const init: Record<string, 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP'> = {};
                              outstanding.forEach((id) => (init[id] = 'SIAP PAKAI'));
                              setRecvOutcomes(init);
                              setRecvDate(todayISO());
                            }}
                            className="inline-flex items-center gap-1 rounded-lg exec-btn-primary px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            Terima ({outstanding.length})
                          </button>
                        )}
                        {o.qtyReceived > 0 && outstanding.length > 0 && o.status !== 'DISCREPANCY' && (
                          <button
                            type="button"
                            onClick={() => flagDiscrepancy(o)}
                            className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline cursor-pointer"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Discrepancy
                          </button>
                        )}
                      </>
                    )}
                    {o.status === 'SELESAI' && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Lengkap
                      </span>
                    )}
                  </div>
                </div>

                {(o.unitIdsSent?.length ?? 0) > 0 && (
                  <div className="mt-3 border-t border-slate-200 dark:border-[#1E2D45] pt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Unit:{' '}
                    {o.unitIdsSent.map((uid, idx) => {
                      const back = (o.unitIdsReceived || []).includes(uid);
                      const matchedUnit = toolUnits.find((x) => x.unitId === uid);
                      const unitSpec = matchedUnit ? toolTypeMap[matchedUnit.toolCode]?.specification : '';
                      return (
                        <span key={uid} title={unitSpec || uid}>
                          {idx > 0 ? ' · ' : ''}
                          <span className={back ? 'text-emerald-500 line-through' : 'text-slate-900 dark:text-slate-200'}>
                            {uid}
                          </span>
                          {unitSpec && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {' '}({unitSpec})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg exec-card bg-white dark:bg-[#111B2E] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Buat Order Pengasahan</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Vendor Aktif *</label>
              <select
                required
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2"
              >
                {activeVendors.map((v) => (
                  <option key={v.vendorId} value={v.vendorId}>
                    {v.vendorId} — {v.vendorName} (SLA {v.slaProcessDays} hari)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Tanggal PR *</label>
                <input
                  required
                  type="date"
                  value={tglPr}
                  onChange={(e) => setTglPr(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Jenis Dokumen BC</label>
                <select
                  value={bcType}
                  onChange={(e) => setBcType(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  <option value="Non-BC">Non-BC (Lokal / SJ)</option>
                  <option value="BC 2.6.1">BC 2.6.1 (Keluar Subkon)</option>
                  <option value="BC 2.6.2">BC 2.6.2 (Masuk Kembali)</option>
                  <option value="BC 4.0">BC 4.0 / Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">No. BC (opsional)</label>
                <input
                  type="text"
                  value={noBc}
                  onChange={(e) => setNoBc(e.target.value)}
                  placeholder="Nomor pendaftaran BC"
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Tanggal BC (opsional)</label>
                <input
                  type="date"
                  value={tglBc}
                  onChange={(e) => setTglBc(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">No. Surat Jalan</label>
                <input
                  type="text"
                  value={noSj}
                  onChange={(e) => setNoSj(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Estimasi Biaya (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={totalCost}
                  onChange={(e) => setTotalCost(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Catatan</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button type="submit" disabled={busy} className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold cursor-pointer">
                {busy ? 'Menyimpan...' : 'Buat Order'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Batch Send Modal */}
      {sendOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg max-h-[85vh] flex flex-col exec-card bg-white dark:bg-[#111B2E] p-5 text-xs">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-base font-semibold">
                  Kirim Unit ke {sendOrder.vendorId} ({sendOrder.orderId})
                </h3>
                <p className="text-slate-500">Pilih unit berstatus MENUNGGU ASAH ({waitingUnits.length} tersedia)</p>
              </div>
              <button type="button" onClick={() => setSendOrder(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3">
              <label className="block text-slate-500 mb-1">Tanggal Kirim</label>
              <input
                type="date"
                value={sendDate}
                onChange={(e) => setSendDate(e.target.value)}
                className="rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded">
              {waitingUnits.length === 0 ? (
                <div className="p-6 text-center text-slate-500">
                  Tidak ada unit berstatus MENUNGGU ASAH.
                </div>
              ) : (
                waitingUnits.map((u) => {
                  const checked = selectedToSend.includes(u.unitId);
                  return (
                    <label
                      key={u.unitId}
                      className="flex items-center justify-between px-3 py-2 hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedToSend((prev) =>
                              checked ? prev.filter((x) => x !== u.unitId) : [...prev, u.unitId]
                            )
                          }
                          className="accent-blue-600"
                        />
                        <span className="font-mono font-semibold">{u.unitId}</span>
                        <span className="text-slate-500">{toolTypeMap[u.toolCode]?.specification}</span>
                      </div>
                      <span className="font-mono text-amber-500">{daysBetween(u.lastEventDate) ?? 0} hr</span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setSendOrder(null)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                disabled={busy || selectedToSend.length === 0}
                onClick={handleBatchSend}
                className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Mengirim...' : `Kirim ${selectedToSend.length} Unit`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Partial Receive Modal */}
      {recvOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-xl max-h-[85vh] flex flex-col exec-card bg-white dark:bg-[#111B2E] p-5 text-xs">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-base font-semibold">
                  Terima Hasil Asah — {recvOrder.orderId} (Parsial OK)
                </h3>
                <p className="text-slate-500">
                  Centang hanya unit yang sudah datang. Unit yang tidak dicentang tetap berstatus DIASAH.
                </p>
              </div>
              <button type="button" onClick={() => setRecvOrder(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-slate-500 mb-1">Tanggal Terima</label>
                <input
                  type="date"
                  value={recvDate}
                  onChange={(e) => setRecvDate(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Catatan Kedatangan</label>
                <input
                  type="text"
                  value={recvRemark}
                  onChange={(e) => setRecvRemark(e.target.value)}
                  placeholder="No. SJ vendor / catatan QC"
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded">
              {(recvOrder.unitIdsSent || [])
                .filter((id) => !(recvOrder.unitIdsReceived || []).includes(id))
                .map((uid) => {
                  const checked = selectedToRecv.includes(uid);
                  const matchedUnit = toolUnits.find((x) => x.unitId === uid);
                  const unitSpec = matchedUnit ? toolTypeMap[matchedUnit.toolCode]?.specification : '';
                  return (
                    <div key={uid} className="flex items-center justify-between gap-2 px-3 py-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedToRecv((prev) =>
                              checked ? prev.filter((x) => x !== uid) : [...prev, uid]
                            )
                          }
                          className="accent-blue-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-mono font-semibold truncate">{uid}</div>
                          {unitSpec && (
                            <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300 truncate">
                              {unitSpec}
                            </div>
                          )}
                        </div>
                      </label>
                      <select
                        disabled={!checked}
                        value={recvOutcomes[uid] || 'SIAP PAKAI'}
                        onChange={(e) =>
                          setRecvOutcomes((prev) => ({
                            ...prev,
                            [uid]: e.target.value as 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP',
                          }))
                        }
                        className="rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2 py-1 font-mono text-[11px] disabled:opacity-40"
                      >
                        <option value="SIAP PAKAI">Layak → SIAP PAKAI (+1)</option>
                        <option value="PERLU CEK">Tidak cocok → PERLU CEK</option>
                        <option value="SCRAP">Rusak → SCRAP</option>
                      </select>
                    </div>
                  );
                })}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRecvOrder(null)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                disabled={busy || selectedToRecv.length === 0}
                onClick={handlePartialReceive}
                className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Memproses...' : `Konfirmasi Terima (${selectedToRecv.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
