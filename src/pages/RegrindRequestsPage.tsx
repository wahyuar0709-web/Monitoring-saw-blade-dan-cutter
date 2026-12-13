import React, { useMemo, useState } from 'react';
import { Check, ClipboardList, ExternalLink, Plus } from 'lucide-react';
import {
  EmptyState,
  LoadingState,
  MobileSortBar,
  PageHeader,
  PaginationBar,
  SearchInput,
  SegmentedTabs,
  SortableTh,
} from '../components/ExecutiveUI';
import { Modal } from '../components/Modal';
import { ToolSpecInline, ToolSpecSummaryBox } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { isSafeHttpUrl } from '../lib/security';
import { getEligibleTicketTools, getMachineTicketCandidates } from '../lib/regrindRequests';
import { sortByKey } from '../lib/tableSort';
import { formatToolSelectOption, matchesToolSearch } from '../lib/toolDetails';
import {
  createRegrindRequest,
  executeMovementTransaction,
  rejectRegrindRequest,
} from '../services/firestoreService';
import { canCreateTicket, canOperate, todayISO, type RegrindRequest } from '../types/domain';

const PAGE_SIZE = 20;

type TicketStatusFilter = 'ALL' | 'BELUM_DICATAT' | 'TERCATAT' | 'DIBATALKAN';
type RequestSortKey =
  | 'ticketId'
  | 'date'
  | 'machineId'
  | 'condition'
  | 'selectedUnitId'
  | 'processStatus';

export const RegrindRequestsPage: React.FC = () => {
  const {
    loadingData,
    profile,
    machines,
    toolMachines,
    toolTypes,
    toolTypeMap,
    toolUnits,
    regrindRequests,
    refreshAll,
    refreshTickets,
    notify,
  } = useApp();

  const operable = canOperate(profile?.role);
  const canCreate = canCreateTicket(profile?.role);
  const [page, setPage] = useState(1);
  const { sort, toggleSort, setSortKey } = useTableSort<RequestSortKey>(null, 'asc', () => setPage(1));
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [openNew, setOpenNew] = useState(false);
  const [machineId, setMachineId] = useState('');
  const [toolCode, setToolCode] = useState('');
  const [condition, setCondition] = useState('Tumpul');
  const [actualUsage, setActualUsage] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [unitChoice, setUnitChoice] = useState<Record<string, string>>({});
  const [confirmTarget, setConfirmTarget] = useState<{ req: RegrindRequest; unitId: string } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<RegrindRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const isPhotoUrlInvalid = Boolean(photoUrl.trim() && !isSafeHttpUrl(photoUrl.trim()));

  const statusCounts = useMemo(() => {
    let pending = 0;
    let recorded = 0;
    let rejected = 0;
    regrindRequests.forEach((r) => {
      if (r.processStatus === 'BELUM_DICATAT') pending += 1;
      else if (r.processStatus === 'TERCATAT') recorded += 1;
      else if (r.processStatus === 'DIBATALKAN') rejected += 1;
    });
    return { pending, recorded, rejected };
  }, [regrindRequests]);

  const pendingCount = statusCounts.pending;

  const filteredRequests = useMemo(() => {
    return regrindRequests.filter((r) => {
      if (statusFilter !== 'ALL' && r.processStatus !== statusFilter) return false;
      if (!search.trim()) return true;
      return matchesToolSearch(search, toolTypeMap[r.toolCode], null, [
        r.ticketId,
        r.machineId,
        r.toolCode,
        r.operatorName,
        r.selectedUnitId,
        r.notes,
      ]);
    });
  }, [regrindRequests, statusFilter, search, toolTypeMap]);

  const sortedRequests = useMemo(() => {
    return sortByKey(filteredRequests, sort, (r, key) => {
      switch (key) {
        case 'ticketId':
          return r.ticketId;
        case 'date':
          return `${r.date} ${r.operatorName}`;
        case 'machineId':
          return `${r.machineId} ${r.toolCode}`;
        case 'condition':
          return r.condition;
        case 'selectedUnitId':
          return r.selectedUnitId || '';
        case 'processStatus':
          return r.processStatus;
      }
    });
  }, [filteredRequests, sort]);

  const totalPages = Math.max(1, Math.ceil(sortedRequests.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRequests = sortedRequests.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const { eligibleTools, mountedCountByCode, unmappedMountedCodes } = useMemo(
    () =>
      getEligibleTicketTools({
        machineId,
        toolTypes,
        toolMachines,
        toolUnits,
      }),
    [machineId, toolTypes, toolMachines, toolUnits]
  );

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusy(true);
    try {
      await rejectRegrindRequest(
        rejectTarget.ticketId,
        rejectReason.trim() || 'Ditolak oleh gudang'
      );
      notify(`Permintaan ${rejectTarget.ticketId} ditolak.`, 'info');
      setRejectTarget(null);
      setRejectReason('');
      await refreshTickets();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menolak tiket.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const getCandidates = (req: RegrindRequest) => getMachineTicketCandidates(req, toolUnits);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!machineId || !toolCode) return;
    if (!eligibleTools.some((t) => t.toolCode === toolCode)) {
      notify('Pilih ukuran alat yang kompatibel dan sedang terpasang di mesin tersebut.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const id = await createRegrindRequest({
        date: todayISO(),
        operatorName: profile?.displayName || 'Operator',
        machineId,
        toolCode,
        qty: 1,
        condition,
        actualUsage,
        notes,
        photoUrl,
      });
      notify(`Permintaan pengasahan ${id} berhasil dibuat.`, 'success');
      setOpenNew(false);
      setActualUsage('');
      setNotes('');
      setPhotoUrl('');
      await refreshTickets();
    } catch (err) {
      notify(formatUserError(err, 'Gagal membuat permintaan asah.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestRecord = (req: RegrindRequest) => {
    const candidates = getCandidates(req);
    const chosenId = unitChoice[req.ticketId] || (candidates.length === 1 ? candidates[0].unitId : '');
    if (!chosenId) {
      notify('Pilih ID Unit kandidat yang dikembalikan dari mesin terlebih dahulu.', 'warning');
      return;
    }
    setConfirmTarget({ req, unitId: chosenId });
  };

  const handleExecuteRecord = async () => {
    if (!confirmTarget) return;
    const { req, unitId } = confirmTarget;
    setBusy(true);
    try {
      const res = await executeMovementTransaction({
        unitId,
        activity: req.condition === 'Karat' ? 'KARAT' : 'KEMBALI KE GUDANG (TUMPUL)',
        eventDate: todayISO(),
        ticketId: req.ticketId,
        counter: req.actualUsage || '',
        pic: profile?.displayName || 'Warehouse',
        specificationSnapshot: toolTypeMap[req.toolCode]?.specification || '',
        remark: `Tiket ${req.ticketId} (${req.operatorName} · ${req.machineId}): ${req.notes || req.condition}`,
      });
      notify(`Tiket ${req.ticketId} tercatat (${res.id}) → ${res.toStatus}`, 'success');
      setConfirmTarget(null);
      await refreshAll();
    } catch (err) {
      notify(formatUserError(err, 'Gagal mencatat tiket.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Permintaan Asah"
        subtitle={`${pendingCount} menunggu penerimaan gudang · Operator mengajukan alat tumpul dari mesin, Warehouse memverifikasi kandidat ID Unit lalu mencatat penerimaan.`}
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={() => {
                setMachineId('');
                setToolCode('');
                setCondition('Tumpul');
                setActualUsage('');
                setNotes('');
                setPhotoUrl('');
                setOpenNew(true);
              }}
              className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Buat Permintaan Asah
            </button>
          ) : undefined
        }
      />

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <SegmentedTabs
          ariaLabel="Filter status tiket"
          value={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setPage(1);
          }}
          tabs={[
            { id: 'ALL', label: 'Semua', count: regrindRequests.length },
            { id: 'BELUM_DICATAT', label: 'Menunggu', count: statusCounts.pending },
            { id: 'TERCATAT', label: 'Tercatat', count: statusCounts.recorded },
            { id: 'DIBATALKAN', label: 'Ditolak', count: statusCounts.rejected },
          ]}
        />

        <SearchInput
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          ariaLabel="Cari permintaan pengasahan"
          placeholder="Cari ID Permintaan, Mesin, Ukuran, Operator..."
          className="w-full lg:max-w-xs"
        />
      </div>

      {loadingData && regrindRequests.length === 0 ? (
        <LoadingState label="Memuat daftar permintaan asah..." />
      ) : filteredRequests.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            regrindRequests.length === 0
              ? 'Belum ada permintaan asah'
              : 'Tidak ada permintaan yang cocok'
          }
          description={
            regrindRequests.length === 0
              ? 'Belum ada permintaan pengasahan dari operator produksi.'
              : 'Ubah kata kunci pencarian atau pilih tab status lainnya.'
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="ID Permintaan" sortKey="ticketId" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Tanggal / Operator" sortKey="date" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Mesin / Kode" sortKey="machineId" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Kondisi / Pemakaian" sortKey="condition" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Kandidat ID Unit" sortKey="selectedUnitId" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Status" sortKey="processStatus" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  {operable && <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {pageRequests.map((r) => {
                  const cands = getCandidates(r);
                  const val = unitChoice[r.ticketId] || (cands.length === 1 ? cands[0].unitId : '');
                  const safePhoto = isSafeHttpUrl(r.photoUrl);
                  return (
                    <tr key={r.ticketId} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">
                        {r.ticketId}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-mono text-slate-600 dark:text-slate-400">{r.date}</span> · {r.operatorName}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {r.machineId} · {r.toolCode}
                        </div>
                        <ToolSpecInline toolType={toolTypeMap[r.toolCode]} fallbackCode={r.toolCode} className="mt-0.5" />
                      </td>
                      <td className="px-3 py-2.5">
                        <div>
                          {r.condition}
                          {r.actualUsage ? ` · ${r.actualUsage}` : ''}
                        </div>
                        {r.notes && <div className="text-xs text-slate-600 dark:text-slate-400">{r.notes}</div>}
                        {safePhoto && (
                          <a
                            href={safePhoto}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-cyan-400 hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            Lihat Foto Bukti
                          </a>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {r.processStatus === 'TERCATAT' ? (
                          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">{r.selectedUnitId}</span>
                        ) : r.processStatus === 'DIBATALKAN' ? (
                          <span className="text-slate-600 dark:text-slate-400">—</span>
                        ) : cands.length === 0 ? (
                          <span className="text-orange-700 dark:text-orange-400 font-medium">0 unit terpasang cocok</span>
                        ) : (
                          <select
                            aria-label={`Pilih ID Unit kandidat untuk ${r.ticketId}`}
                            value={val}
                            onChange={(e) =>
                              setUnitChoice((p) => ({ ...p, [r.ticketId]: e.target.value }))
                            }
                            className="rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2 py-1 font-mono text-xs"
                          >
                            {cands.length > 1 && <option value="">— Pilih ({cands.length} kandidat) —</option>}
                            {cands.map((u) => (
                              <option key={u.unitId} value={u.unitId}>
                                {u.unitId}
                                {u.identNr ? ` · ${u.identNr}` : ''} ({u.currentMachineId})
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-mono font-semibold whitespace-nowrap ${
                          r.processStatus === 'TERCATAT'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : r.processStatus === 'DIBATALKAN'
                            ? 'text-slate-600 dark:text-slate-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {r.processStatus}
                      </td>
                      {operable && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-2">
                          {r.processStatus === 'BELUM_DICATAT' && (
                            <>
                              <button
                                type="button"
                                disabled={busy || cands.length === 0}
                                onClick={() => handleRequestRecord(r)}
                                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline font-semibold disabled:opacity-40 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Catat Log
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejectTarget(r);
                                  setRejectReason('');
                                }}
                                className="text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 font-medium disabled:opacity-40 cursor-pointer"
                              >
                                Tolak
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            <MobileSortBar
              ariaLabel="Urutkan permintaan asah"
              sort={sort}
              onSelectKey={setSortKey}
              onToggleDir={() => sort.key && toggleSort(sort.key)}
              options={[
                { key: 'ticketId', label: 'ID Permintaan' },
                { key: 'date', label: 'Tanggal / Operator' },
                { key: 'machineId', label: 'Mesin / Kode' },
                { key: 'condition', label: 'Kondisi' },
                { key: 'processStatus', label: 'Status' },
              ]}
            />
            {pageRequests.map((r) => {
              const cands = getCandidates(r);
              const val = unitChoice[r.ticketId] || (cands.length === 1 ? cands[0].unitId : '');
              const safePhoto = isSafeHttpUrl(r.photoUrl);
              return (
                <div
                  key={r.ticketId}
                  className="exec-card bg-white dark:bg-[#111B2E] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {r.ticketId}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-mono">{r.date}</span> · {r.operatorName}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-bold whitespace-nowrap ${
                        r.processStatus === 'TERCATAT'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : r.processStatus === 'DIBATALKAN'
                          ? 'text-slate-600 dark:text-slate-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {r.processStatus}
                    </span>
                  </div>

                  <div className="border-t border-slate-100 dark:border-[#1E2D45] pt-2 space-y-1">
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {r.machineId} · {r.toolCode}
                    </div>
                    <ToolSpecInline toolType={toolTypeMap[r.toolCode]} fallbackCode={r.toolCode} />
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                      {r.condition}
                      {r.actualUsage ? ` · ${r.actualUsage}` : ''}
                    </div>
                    {r.notes && <div className="text-xs text-slate-600 dark:text-slate-400">{r.notes}</div>}
                    {safePhoto && (
                      <a
                        href={safePhoto}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-cyan-400 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        Lihat Foto Bukti
                      </a>
                    )}
                  </div>

                  <div className="space-y-2">
                    {r.processStatus === 'TERCATAT' ? (
                      <div className="font-mono text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                        Unit tercatat: {r.selectedUnitId}
                      </div>
                    ) : r.processStatus === 'DIBATALKAN' ? (
                      <div className="text-xs text-slate-600 dark:text-slate-400">Tiket dibatalkan</div>
                    ) : cands.length === 0 ? (
                      <div className="text-xs text-orange-700 dark:text-orange-400 font-medium">
                        0 unit terpasang cocok di mesin {r.machineId}
                      </div>
                    ) : (
                      <select
                        aria-label={`Pilih ID Unit kandidat untuk ${r.ticketId}`}
                        value={val}
                        onChange={(e) =>
                          setUnitChoice((p) => ({ ...p, [r.ticketId]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-xs"
                      >
                        {cands.length > 1 && <option value="">— Pilih ({cands.length} kandidat) —</option>}
                        {cands.map((u) => (
                          <option key={u.unitId} value={u.unitId}>
                            {u.unitId}
                            {u.identNr ? ` · ${u.identNr}` : ''} ({u.currentMachineId})
                          </option>
                        ))}
                      </select>
                    )}

                    {operable && r.processStatus === 'BELUM_DICATAT' && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={busy || cands.length === 0}
                          onClick={() => handleRequestRecord(r)}
                          className="exec-touch flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Catat Log
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRejectTarget(r);
                            setRejectReason('');
                          }}
                          className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium hover:text-rose-700 dark:hover:text-rose-400 disabled:opacity-40 cursor-pointer"
                        >
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {sortedRequests.length > PAGE_SIZE && (
        <PaginationBar
          page={currentPage}
          totalPages={totalPages}
          totalItems={sortedRequests.length}
          itemLabel="tiket"
          onPageChange={setPage}
        />
      )}

      <Modal
        open={openNew}
        onClose={() => setOpenNew(false)}
        closeDisabled={busy}
        size="md"
        title="Buat Permintaan Asah"
      >
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label htmlFor="req-machine-id" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
              Mesin *
            </label>
            <select
              id="req-machine-id"
              required
              value={machineId}
              onChange={(e) => {
                setMachineId(e.target.value);
                setToolCode('');
              }}
              className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono"
            >
              <option value="">— Pilih Mesin —</option>
              {machines
                .filter((m) => m.active)
                .map((m) => (
                  <option key={m.machineId} value={m.machineId}>
                    {m.machineId} — {m.machineName}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="req-tool-code" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
              Ukuran / Kode Alat *
              {machineId && eligibleTools.length > 0 && (
                <span className="ml-1 text-emerald-700 dark:text-emerald-400">
                  ({eligibleTools.length} ukuran kompatibel &amp; terpasang di {machineId})
                </span>
              )}
            </label>
            <select
              id="req-tool-code"
              required
              disabled={!machineId || eligibleTools.length === 0}
              value={toolCode}
              onChange={(e) => setToolCode(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono disabled:opacity-60"
            >
              <option value="">
                {!machineId
                  ? '— Pilih Mesin terlebih dahulu —'
                  : eligibleTools.length === 0
                  ? '— Tidak ada item kompatibel yang terpasang di mesin ini —'
                  : '— Pilih Ukuran / Kode Alat —'}
              </option>
              {eligibleTools.map((t) => (
                <option key={t.toolCode} value={t.toolCode}>
                  {formatToolSelectOption(t, `${mountedCountByCode[t.toolCode]} terpasang`)}
                </option>
              ))}
            </select>
            {toolCode && toolTypeMap[toolCode] && (
              <ToolSpecSummaryBox
                toolType={toolTypeMap[toolCode]}
                toolCode={toolCode}
                extraNote={`${toolTypeMap[toolCode].toolName || toolCode} · ${mountedCountByCode[toolCode] ?? 0} unit terpasang di ${machineId}`}
                className="mt-2"
              />
            )}
            {machineId && eligibleTools.length === 0 && (
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                {unmappedMountedCodes.length > 0
                  ? `Ada unit terpasang di ${machineId} (${unmappedMountedCodes.join(', ')}) tetapi belum dipetakan kompatibel di Master Data → Tool–Mesin.`
                  : `Belum ada unit kompatibel yang sedang berstatus DIPAKAI di ${machineId}.`}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-condition" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                Kondisi
              </label>
              <select
                id="req-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="Tumpul">Tumpul</option>
                <option value="Gompal / Chip">Gompal / Chip</option>
                <option value="Karat">Karat</option>
              </select>
            </div>
            <div>
              <label htmlFor="req-usage" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                Aktual Pemakaian
              </label>
              <input
                id="req-usage"
                type="text"
                value={actualUsage}
                onChange={(e) => setActualUsage(e.target.value)}
                placeholder="Mis. 2 Hari"
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label htmlFor="req-notes" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
              Catatan / Ident Nr
            </label>
            <input
              id="req-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
            />
          </div>
          <div>
            <label htmlFor="req-photo-url" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
              Link Foto (opsional)
            </label>
            <input
              id="req-photo-url"
              type="url"
              aria-invalid={isPhotoUrlInvalid}
              aria-describedby={isPhotoUrlInvalid ? 'req-photo-error' : undefined}
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
            />
            {isPhotoUrlInvalid && (
              <p id="req-photo-error" role="alert" className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                Link foto harus diawali http:// atau https:// agar dapat ditampilkan di tiket.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2D45]">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpenNew(false)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy || !machineId || !toolCode || eligibleTools.length === 0}
              className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Mengirim...' : 'Kirim Tiket'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        closeDisabled={busy}
        size="md"
        title={rejectTarget ? `Tolak Permintaan ${rejectTarget.ticketId}` : undefined}
      >
        {rejectTarget && (
          <form onSubmit={handleConfirmReject} className="space-y-3 text-xs">
            <ToolSpecSummaryBox
              toolType={toolTypeMap[rejectTarget.toolCode]}
              toolCode={rejectTarget.toolCode}
              extraNote={`Mesin: ${rejectTarget.machineId} · Kode Alat: ${rejectTarget.toolCode}`}
            />
            <div>
              <label htmlFor="req-reject-reason" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                Alasan Penolakan *
              </label>
              <textarea
                id="req-reject-reason"
                required
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Mis. Salah pilih mesin / alat masih tajam / tiket ganda..."
                className="w-full rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2D45]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejectTarget(null)}
                className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="exec-touch rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Memproses...' : 'Konfirmasi Tolak'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        closeDisabled={busy}
        size="md"
        title="Konfirmasi Pencatatan ke Gudang"
        subtitle="Periksa kesesuaian ID Unit sebelum memindahkan status unit."
        footer={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmTarget(null)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExecuteRecord}
              className="exec-touch rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Mencatat...' : 'Konfirmasi Catat Log'}
            </button>
          </>
        }
      >
        {confirmTarget && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-xs">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                ID Permintaan
              </dt>
              <dd className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                {confirmTarget.req.ticketId}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Mesin / Operator
              </dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                {confirmTarget.req.machineId} · {confirmTarget.req.operatorName}
              </dd>
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                ID Unit Terpilih
              </dt>
              <dd className="font-mono font-bold text-blue-700 dark:text-cyan-400">
                {confirmTarget.unitId}
              </dd>
              <ToolSpecSummaryBox
                toolType={toolTypeMap[confirmTarget.req.toolCode]}
                toolCode={confirmTarget.req.toolCode}
                extraNote={`Kode Alat: ${confirmTarget.req.toolCode}`}
              />
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Kondisi Alat
              </dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                {confirmTarget.req.condition}
                {confirmTarget.req.actualUsage ? ` (${confirmTarget.req.actualUsage})` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Status Baru Unit
              </dt>
              <dd
                className={`font-mono font-bold mt-0.5 ${
                  confirmTarget.req.condition === 'Karat'
                    ? 'text-orange-700 dark:text-orange-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {confirmTarget.req.condition === 'Karat' ? 'PERLU CEK (Hold QC)' : 'MENUNGGU ASAH'}
              </dd>
            </div>
          </dl>
        )}
      </Modal>
    </div>
  );
};
