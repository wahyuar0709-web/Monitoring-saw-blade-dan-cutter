import type { FullMigrationPayload, IdentifierCorrection } from '../services/firestoreService';
import {
  ACTIVITY_RULES,
  classifyStockLevel,
  computeSafetyStock,
  DEFAULT_SETTINGS,
  sanitizeId,
  todayISO,
  type Machine,
  type MovementLog,
  type OfficialActivity,
  type RegrindOrder,
  type ToolLocation,
  type ToolMachine,
  type ToolStatus,
  type ToolType,
  type ToolUnit,
  type Vendor,
} from '../types/domain';

export interface SheetRoleMapping {
  movementsTab: string;
  toolsTab: string;
  unitsTab: string;
  regrindTab: string;
  machinesTab: string;
  toolMachinesTab: string;
  vendorsTab: string;
  dashboardTab: string;
}

export interface LegacyAuditFinding {
  id: string;
  severity: 'info' | 'warning' | 'fixed';
  title: string;
  detail: string;
  count?: number;
}

export interface LegacyAuditResult {
  payload: FullMigrationPayload;
  findings: LegacyAuditFinding[];
  verifierMessages: string[];
  spreadsheetTitle: string;
}

export interface LegacyAuditInput {
  spreadsheetTitle?: string;
  sheetRows: Record<string, string[][]>;
  mapping: SheetRoleMapping;
  baseline?: {
    toolTypes?: ToolType[];
    machines?: Machine[];
    toolMachines?: ToolMachine[];
    vendors?: Vendor[];
    toolUnits?: ToolUnit[];
    identifierCorrections?: IdentifierCorrection[];
  };
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  januari: '01',
  january: '01',
  feb: '02',
  februari: '02',
  february: '02',
  mar: '03',
  maret: '03',
  march: '03',
  apr: '04',
  april: '04',
  mei: '05',
  may: '05',
  jun: '06',
  juni: '06',
  june: '06',
  jul: '07',
  juli: '07',
  july: '07',
  agu: '08',
  agustus: '08',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  okt: '10',
  oktober: '10',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  des: '12',
  desember: '12',
  dec: '12',
  december: '12',
};

function cleanHeaderKey(raw: string): string {
  const base = raw.split('/')[0] || raw;
  return base
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function parseLegacyDate(rawValue: string): { iso: string; isActual: boolean } {
  const raw = (rawValue || '').trim();
  if (!raw || raw === '-' || raw.toLowerCase() === 'null') {
    return { iso: '', isActual: false };
  }

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 2000 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        isActual: true,
      };
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (with optional time)
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (y >= 2000 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        isActual: true,
      };
    }
  }

  // D MMM YYYY (e.g., "09 Des 2026" or "1 Okt 2026")
  const textMatch = raw.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const mon = MONTH_MAP[textMatch[2].toLowerCase()];
    const y = Number(textMatch[3]);
    if (mon && d >= 1 && d <= 31 && y >= 2000 && y <= 2099) {
      return {
        iso: `${y}-${mon}-${String(d).padStart(2, '0')}`,
        isActual: true,
      };
    }
  }

  // Excel serial number (between ~1995 and ~2060)
  if (/^\d{5}(?:\.\d+)?$/.test(raw)) {
    const serial = Math.floor(Number(raw));
    if (serial >= 35000 && serial <= 60000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      epoch.setUTCDate(epoch.getUTCDate() + serial);
      return {
        iso: epoch.toISOString().slice(0, 10),
        isActual: true,
      };
    }
  }

  return { iso: '', isActual: false };
}

export function detectLegacySheetMapping(sheetTitles: string[]): SheetRoleMapping {
  const findFirst = (patterns: RegExp[], exclude?: RegExp): string => {
    for (const pat of patterns) {
      const hit = sheetTitles.find((t) => pat.test(t) && (!exclude || !exclude.test(t)));
      if (hit) return hit;
    }
    return '';
  };

  return {
    movementsTab: findFirst([
      /^tool[\s_-]*movements?$/i,
      /movement/i,
      /pergerakan/i,
      /transaksi/i,
    ]),
    toolsTab: findFirst(
      [/^master[\s_-]*tools?$/i, /tool[\s_-]*types?/i, /master.*alat/i],
      /unit|mesin|machine/i
    ),
    unitsTab: findFirst([/tool[\s_-]*units?/i, /master.*unit/i, /\bunits?\b/i]),
    regrindTab: findFirst([
      /^kontrol[\s_-]*asah/i,
      /kontrol[\s_-]*asah/i,
      /proses[\s_-]*asah/i,
      /regrind[\s_-]*control/i,
      /regrind/i,
      /pengajuan/i,
      /\basah\b/i,
    ]),
    machinesTab: findFirst([/^master[\s_-]*mesin/i, /^machines?$/i, /\bmesin\b/i], /tool/i),
    toolMachinesTab: findFirst([/tool[\s_-]*machine/i, /tool[\s_-]*mesin/i, /relasi/i, /kompatib/i]),
    vendorsTab: findFirst([/^master[\s_-]*vendor/i, /\bvendors?\b/i, /supplier/i]),
    dashboardTab: findFirst([/dashboard/i, /stock[\s_-]*status/i, /status[\s_-]*stok/i]),
  };
}

function extractTableObjects(
  rows: string[][],
  headerHints: string[],
  startRow = 0
): Array<{ rowNumber: number; data: Record<string, string> }> {
  if (!rows || rows.length === 0) return [];
  const normalizedHints = headerHints.map((h) => h.toLowerCase());

  let bestIdx = -1;
  let bestScore = 0;
  const maxScan = Math.min(rows.length, startRow + 120);

  for (let i = startRow; i < maxScan; i += 1) {
    const row = rows[i] || [];
    const keys = row.map((c) => cleanHeaderKey(c)).filter(Boolean);
    if (keys.length < 2) continue;
    let score = 0;
    keys.forEach((k) => {
      if (normalizedHints.some((hint) => k.includes(hint))) {
        score += 1;
      }
    });
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx < 0 || bestScore === 0) return [];

  const headerRow = rows[bestIdx] || [];
  const colKeys: string[] = [];
  const used = new Map<string, number>();

  headerRow.forEach((cell, idx) => {
    const rawKey = cleanHeaderKey(cell);
    const fullKey = (cell || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const chosen = rawKey || fullKey || `col_${idx}`;
    const count = used.get(chosen) || 0;
    used.set(chosen, count + 1);
    colKeys.push(count > 0 ? `${chosen}_${count + 1}` : chosen);
  });

  const result: Array<{ rowNumber: number; data: Record<string, string> }> = [];
  for (let r = bestIdx + 1; r < rows.length; r += 1) {
    const row = rows[r] || [];
    const hasContent = row.some((v) => String(v || '').trim() !== '');
    if (!hasContent) continue;

    const obj: Record<string, string> = {};
    colKeys.forEach((key, cIdx) => {
      const val = row[cIdx] != null ? String(row[cIdx]).trim() : '';
      if (val && !(key in obj)) {
        obj[key] = val;
      }
    });
    result.push({ rowNumber: r + 1, data: obj });
  }

  return result;
}

function pickField(obj: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    if (obj[alias]) return obj[alias];
  }
  const keys = Object.keys(obj);
  for (const alias of aliases) {
    const hit = keys.find((k) => k === alias || k.startsWith(`${alias}_`) || k.includes(alias));
    if (hit && obj[hit]) return obj[hit];
  }
  return '';
}

function normalizeNumber(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[^\d,.-]/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function deriveToolCodeFromUnitId(unitId: string): string {
  const m = unitId.match(/^([A-Z0-9]+-[A-Z0-9]+-\d+)/);
  if (m?.[1]) return m[1];
  const parts = unitId.split('-');
  if (parts.length >= 4) return parts.slice(0, 3).join('-');
  return parts[0] || '';
}

function normalizeActivity(rawActivity: string, remark = '', cycleId = ''): OfficialActivity | null {
  const act = rawActivity.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!act) return null;

  if (act.includes('PEMBELIAN') || act.includes('BELI BARU') || act === 'NEW') {
    return 'PEMBELIAN BARU';
  }
  if (act.includes('PASANG') || act.includes('KELUAR KE MESIN') || act.includes('DIGUNAKAN')) {
    return 'DIPASANG KE MESIN';
  }
  if (act.includes('TUMPUL')) {
    return 'KEMBALI KE GUDANG (TUMPUL)';
  }
  if (act.includes('SIAP') && act.includes('KEMBALI')) {
    return 'KEMBALI KE GUDANG (SIAP)';
  }
  if (act === 'KEMBALI KE GUDANG' || act.includes('KEMBALI KE GUDANG')) {
    if (remark.toUpperCase().includes('SIAP')) return 'KEMBALI KE GUDANG (SIAP)';
    if (cycleId || remark.toUpperCase().includes('TUMPUL')) return 'KEMBALI KE GUDANG (TUMPUL)';
    return 'KEMBALI KE GUDANG (TUMPUL)';
  }
  if ((act.includes('KIRIM') || act.includes('PENGIRIMAN')) && (act.includes('VENDOR') || act.includes('ASAH'))) {
    return 'KIRIM KE VENDOR ASAH';
  }
  if (act.includes('SELESAI') || act.includes('TERIMA DARI VENDOR') || act.includes('KEMBALI DARI VENDOR')) {
    return 'SELESAI DIASAH';
  }
  if (act.includes('LOLOS') && act.includes('KARAT')) {
    return 'LOLOS CEK KARAT';
  }
  if (act.includes('ALIH') && act.includes('ASAH')) {
    return 'DIALIHKAN KE ASAH';
  }
  if (act.includes('KARAT')) {
    return 'KARAT';
  }
  if (act.includes('SCRAP') || act.includes('RUSAK') || act.includes('HILANG')) {
    return 'SCRAP / RUSAK';
  }

  return null;
}

const SAME_DAY_ACTIVITY_PRIORITY: Record<OfficialActivity, number> = {
  'PEMBELIAN BARU': 1,
  'DIPASANG KE MESIN': 2,
  'KEMBALI KE GUDANG (SIAP)': 3,
  'KEMBALI KE GUDANG (TUMPUL)': 4,
  KARAT: 5,
  'LOLOS CEK KARAT': 6,
  'DIALIHKAN KE ASAH': 7,
  'KIRIM KE VENDOR ASAH': 8,
  'SELESAI DIASAH': 9,
  'SCRAP / RUSAK': 10,
};

interface ParsedRawEvent {
  legacyRow: string;
  rawTxId: string;
  eventDate: string;
  dateSource: 'ACTUAL' | 'ESTIMATED';
  unitId: string;
  toolCode: string;
  specSnapshot: string;
  activity: OfficialActivity;
  rawMachineCode: string;
  rawMachineName: string;
  rawVendor: string;
  rawOrderId: string;
  cycleId: string;
  counter: string;
  pic: string;
  remark: string;
  seq: number;
}

interface CleanAuditEntry {
  category: string;
  unitId: string;
  legacyRow: string;
  transactionId: string;
  action: string;
  detail: string;
}

export function auditAndReconstructLegacySheets(input: LegacyAuditInput): LegacyAuditResult {
  const { sheetRows, mapping, baseline } = input;
  const auditChanges: CleanAuditEntry[] = [];
  const findings: LegacyAuditFinding[] = [];
  const idCorrectionMap = new Map<string, string>();
  (baseline?.identifierCorrections || []).forEach((c) => {
    idCorrectionMap.set(sanitizeId(c.oldId), sanitizeId(c.canonicalId));
  });

  const addAudit = (
    category: string,
    unitId: string,
    legacyRow: string,
    transactionId: string,
    action: string,
    detail: string
  ) => {
    auditChanges.push({ category, unitId, legacyRow, transactionId, action, detail });
  };

  // 1. Master Vendors
  const vendorMap = new Map<string, Vendor>();
  (baseline?.vendors || []).forEach((v) => {
    vendorMap.set(sanitizeId(v.vendorId), { ...v, vendorId: sanitizeId(v.vendorId) });
  });

  if (mapping.vendorsTab && sheetRows[mapping.vendorsTab]) {
    const vRows = extractTableObjects(sheetRows[mapping.vendorsTab], ['vendor', 'nama', 'sla']);
    vRows.forEach(({ data }) => {
      const vid = sanitizeId(pickField(data, ['vendor_id', 'kode_vendor', 'id']));
      const vname = pickField(data, ['vendor_name', 'nama_vendor', 'vendor', 'nama']);
      if (!vid || !vname) return;
      vendorMap.set(vid, {
        vendorId: vid,
        vendorName: vname.slice(0, 120),
        active: pickField(data, ['active', 'aktif']).toLowerCase() !== 'false' &&
          pickField(data, ['active', 'aktif']).toLowerCase() !== 'tidak',
        slaProcessDays: normalizeNumber(pickField(data, ['sla_process_days', 'sla', 'lead_time'])) || 30,
        contact: pickField(data, ['contact', 'kontak']).slice(0, 120),
        notes: pickField(data, ['notes', 'catatan', 'keterangan']).slice(0, 240),
      });
    });
  }

  const resolveVendorId = (rawVendor: string, fallbackVendorId = 'V01'): string => {
    const clean = (rawVendor || '').trim();
    if (!clean) return fallbackVendorId;
    const upper = clean.toUpperCase();
    const direct = sanitizeId(upper);
    if (vendorMap.has(direct)) return direct;
    for (const v of vendorMap.values()) {
      if (v.vendorName.toUpperCase() === upper || v.vendorName.toUpperCase().includes(upper)) {
        return v.vendorId;
      }
    }
    if (upper.includes('AKE')) return 'V01';
    if (upper.includes('INTERWOOD')) return 'V02';
    if (upper.includes('WUXI')) return 'V03';
    if (upper.includes('LEUCO')) return 'V04';
    return fallbackVendorId;
  };

  // 2. Master Machines
  const machineMap = new Map<string, Machine>();
  (baseline?.machines || []).forEach((m) => {
    const mid = sanitizeId(m.machineId);
    machineMap.set(mid, { ...m, machineId: mid });
  });

  if (mapping.machinesTab && sheetRows[mapping.machinesTab]) {
    const mRows = extractTableObjects(sheetRows[mapping.machinesTab], ['machine', 'mesin', 'kode']);
    mRows.forEach(({ data }) => {
      const mid = sanitizeId(pickField(data, ['machine_id', 'kode_mesin', 'id']));
      const mname = pickField(data, ['machine_name', 'nama_mesin', 'mesin', 'nama']);
      if (!mid || !mname) return;
      machineMap.set(mid, {
        machineId: mid.slice(0, 30),
        machineName: mname.slice(0, 100),
        areaLine: (pickField(data, ['area_line', 'area', 'line']) || 'NOT VERIFIED').slice(0, 60),
        active:
          pickField(data, ['active', 'aktif']).toLowerCase() !== 'false' &&
          pickField(data, ['active', 'aktif']).toLowerCase() !== 'non-aktif',
      });
    });
  }

  // Build unique reverse lookup for exact machine name -> machineId
  const machineNameToIds = new Map<string, string[]>();
  machineMap.forEach((m) => {
    if (m.machineId === 'LEGACY-UNKNOWN') return;
    const key = m.machineName.trim().toLowerCase();
    const arr = machineNameToIds.get(key) || [];
    if (!arr.includes(m.machineId)) arr.push(m.machineId);
    machineNameToIds.set(key, arr);
  });

  const ensureLegacyUnknownMachine = () => {
    if (!machineMap.has('LEGACY-UNKNOWN')) {
      machineMap.set('LEGACY-UNKNOWN', {
        machineId: 'LEGACY-UNKNOWN',
        machineName: 'Mesin Legacy Tidak Tercatat (Multi-Kandidat)',
        areaLine: 'LEGACY_ARCHIVE',
        active: false,
      });
    }
  };

  // 3. Master Tool Types & Compatibility
  const toolTypeMap = new Map<string, ToolType>();
  (baseline?.toolTypes || []).forEach((t) => {
    const tc = sanitizeId(t.toolCode);
    toolTypeMap.set(tc, { ...t, toolCode: tc });
  });

  const toolMachineMap = new Map<string, ToolMachine>();
  (baseline?.toolMachines || []).forEach((tm) => {
    const tc = sanitizeId(tm.toolCode);
    const mid = sanitizeId(tm.machineId);
    const id = `${tc}__${mid}`;
    toolMachineMap.set(id, { id, toolCode: tc, machineId: mid, notes: tm.notes || '' });
  });

  const linkToolMachine = (toolCode: string, machineId: string, notes = '') => {
    const tc = sanitizeId(toolCode);
    const mid = sanitizeId(machineId);
    if (!tc || !mid || mid === 'LEGACY-UNKNOWN') return;
    const id = `${tc}__${mid}`;
    if (!toolMachineMap.has(id)) {
      toolMachineMap.set(id, { id, toolCode: tc, machineId: mid, notes: notes.slice(0, 160) });
      if (notes === 'AUTO_FROM_LEGACY') {
        addAudit(
          'ADD_TOOL_MACHINE_MAP',
          tc,
          '-',
          id,
          'ADD',
          `Menambahkan relasi kompatibilitas ${tc} -> ${mid} karena muncul di histori transaksi legacy`
        );
      }
    }
  };

  if (mapping.toolsTab && sheetRows[mapping.toolsTab]) {
    const tRows = extractTableObjects(sheetRows[mapping.toolsTab], ['kode_alat', 'tool_code', 'spesifikasi', 'nama_alat']);
    tRows.forEach(({ data }) => {
      const tc = sanitizeId(pickField(data, ['tool_code', 'kode_alat', 'kode']));
      if (!tc) return;
      const existing = toolTypeMap.get(tc);
      const rawType = pickField(data, ['tool_type', 'tipe', 'jenis']);
      const toolType: 'Saw Blade' | 'Cutter' =
        rawType.toLowerCase().includes('cutter') || tc.includes('-CT-') ? 'Cutter' : 'Saw Blade';
      const brand = pickField(data, ['brand', 'merk']) || existing?.brand || tc.split('-')[0] || '';
      const spec = pickField(data, ['specification', 'spesifikasi', 'spesifikasi_alat']) || existing?.specification || '';
      const rawMachines = pickField(data, ['kode_mesin', 'machine_id', 'mesin_kode']);
      const rawVendor = pickField(data, ['default_vendor_id', 'vendor', 'vendor_asah']);

      toolTypeMap.set(tc, {
        toolCode: tc.slice(0, 40),
        toolName: (pickField(data, ['tool_name', 'nama_alat', 'nama']) || existing?.toolName || `${toolType} ${brand}`).slice(0, 120),
        brand: brand.slice(0, 60),
        toolType,
        material: (pickField(data, ['material', 'bahan']) || existing?.material || 'TCT').slice(0, 40),
        specification: spec.slice(0, 160),
        uom: (pickField(data, ['uom', 'satuan']) || existing?.uom || 'Pcs').slice(0, 20),
        weightKg: normalizeNumber(pickField(data, ['weight_kg', 'berat', 'berat_kg'])) || existing?.weightKg || 0,
        defaultVendorId: resolveVendorId(rawVendor, existing?.defaultVendorId || (toolType === 'Cutter' ? 'V04' : 'V01')),
        defaultRack: (pickField(data, ['default_rack', 'rak', 'lokasi_rak']) || existing?.defaultRack || '').slice(0, 30),
        maxRegrind: normalizeNumber(pickField(data, ['max_regrind', 'maks_asah'])) || existing?.maxRegrind || 4,
        unitPrice: normalizeNumber(pickField(data, ['unit_price', 'harga_beli'])) || existing?.unitPrice || 0,
        regrindCost: normalizeNumber(pickField(data, ['regrind_cost', 'biaya_asah'])) || existing?.regrindCost || 0,
        active: pickField(data, ['active', 'aktif']).toLowerCase() !== 'false',
      });

      if (rawMachines) {
        rawMachines
          .split(/[/,;]+/)
          .map((m) => sanitizeId(m))
          .filter(Boolean)
          .forEach((mid) => {
            if (!machineMap.has(mid)) {
              machineMap.set(mid, { machineId: mid, machineName: mid, areaLine: 'NOT VERIFIED', active: true });
            }
            linkToolMachine(tc, mid, '');
          });
      }
    });
  }

  if (mapping.toolMachinesTab && sheetRows[mapping.toolMachinesTab]) {
    const tmRows = extractTableObjects(sheetRows[mapping.toolMachinesTab], ['tool_code', 'kode_alat', 'machine_id', 'kode_mesin']);
    tmRows.forEach(({ data }) => {
      const tc = sanitizeId(pickField(data, ['tool_code', 'kode_alat']));
      const mid = sanitizeId(pickField(data, ['machine_id', 'kode_mesin']));
      const notes = pickField(data, ['notes', 'catatan']);
      if (tc && mid) linkToolMachine(tc, mid, notes);
    });
  }

  // 4. Master Tool Units (Seed / Explicit Unit Table)
  const baselineUnitMeta = new Map<string, Partial<ToolUnit>>();
  (baseline?.toolUnits || []).forEach((u) => {
    baselineUnitMeta.set(sanitizeId(u.unitId), { ...u });
  });
  const rawUnitMeta = new Map<string, Partial<ToolUnit>>();

  const explicitSheetUnitIds = new Set<string>();
  if (mapping.unitsTab && sheetRows[mapping.unitsTab]) {
    const uRows = extractTableObjects(sheetRows[mapping.unitsTab], ['unit_id', 'kode_alat', 'tool_code']);
    uRows.forEach(({ rowNumber, data }) => {
      const rawId = sanitizeId(pickField(data, ['unit_id', 'id_unit']));
      if (!rawId || /TEST|E2E/i.test(rawId)) {
        if (rawId && /TEST|E2E/i.test(rawId)) {
          addAudit('DROP_JUNK_ROW', rawId, String(rowNumber), '-', 'DROP', `Unit uji diabaikan dari Master Tool Units: ${rawId}`);
        }
        return;
      }
      const unitId = idCorrectionMap.get(rawId) || rawId;
      explicitSheetUnitIds.add(unitId);
      const tc = sanitizeId(pickField(data, ['tool_code', 'kode_alat'])) || deriveToolCodeFromUnitId(unitId);
      const pDate = parseLegacyDate(pickField(data, ['purchase_date', 'tgl_beli', 'tanggal_beli', 'opening_date'])).iso;
      const existing = baselineUnitMeta.get(unitId) || rawUnitMeta.get(unitId) || {};
      rawUnitMeta.set(unitId, {
        ...existing,
        unitId,
        toolCode: tc,
        identNr: (pickField(data, ['ident_nr', 'ident']) || existing.identNr || '').slice(0, 60),
        toolId: (pickField(data, ['tool_id', 'serial']) || existing.toolId || '').slice(0, 60),
        purchaseDate: pDate || existing.purchaseDate || '',
        storageArea: (pickField(data, ['storage_area', 'rak', 'lokasi']) || existing.storageArea || '').slice(0, 40),
        notes: (pickField(data, ['notes', 'catatan', 'keterangan']) || existing.notes || '').slice(0, 240),
      });
    });
  }

  // 5. Parse Legacy Regrind / Kontrol Asah / Pengajuan Asah rows (if tab selected)
  interface LegacyAsahRecord {
    rowNumber: number;
    unitId: string;
    cycleId: string;
    vendorId: string;
    vendorName: string;
    tglMasukWh: string;
    tglPr: string;
    noPo: string;
    tglPo: string;
    tglAjukanBc: string;
    tglBc: string;
    noBc: string;
    bcType: string;
    tglJadwalPickup: string;
    noSj: string;
    tglKirim: string;
    tglVendorSelesai: string;
    tglTerima: string;
    totalCost: number;
    statusText: string;
    sentMatched: boolean;
    consumed: boolean;
  }

  const asahRecords: LegacyAsahRecord[] = [];
  if (mapping.regrindTab && sheetRows[mapping.regrindTab]) {
    const aRows = extractTableObjects(sheetRows[mapping.regrindTab], ['unit_id', 'cycle_id', 'vendor', 'tgl_kirim', 'status']);
    aRows.forEach(({ rowNumber, data }) => {
      const rawUnit = sanitizeId(pickField(data, ['unit_id', 'unit']));
      if (!rawUnit || /TEST|E2E/i.test(rawUnit)) return;
      const unitId = idCorrectionMap.get(rawUnit) || rawUnit;
      const tc = deriveToolCodeFromUnitId(unitId);
      const defaultV = toolTypeMap.get(tc)?.defaultVendorId || 'V01';
      const vendorId = resolveVendorId(pickField(data, ['vendor', 'vendor_id', 'nama_vendor']), defaultV);
      const vendorName = vendorMap.get(vendorId)?.vendorName || pickField(data, ['vendor', 'nama_vendor']) || vendorId;
      asahRecords.push({
        rowNumber,
        unitId,
        cycleId: sanitizeId(pickField(data, ['cycle_id'])),
        vendorId,
        vendorName,
        tglMasukWh: parseLegacyDate(pickField(data, ['tgl_masuk_wh', 'tgl_tumpul', 'tanggal_masuk'])).iso,
        tglPr: parseLegacyDate(pickField(data, ['tgl_pr', 'tanggal_pr'])).iso,
        noPo: pickField(data, ['no_po', 'nomor_po']).slice(0, 60),
        tglPo: parseLegacyDate(pickField(data, ['tgl_po', 'tanggal_po'])).iso,
        tglAjukanBc: parseLegacyDate(pickField(data, ['tgl_ajukan_bc', 'tanggal_ajukan_bc', 'ajukan_bc'])).iso,
        tglBc: parseLegacyDate(pickField(data, ['tgl_bc', 'tanggal_bc'])).iso,
        noBc: pickField(data, ['no_bc', 'nomor_bc']).slice(0, 60),
        bcType: (pickField(data, ['bc_type', 'jenis_bc']) || 'Non-BC').slice(0, 30),
        tglJadwalPickup: parseLegacyDate(pickField(data, ['tgl_jadwal_pickup', 'jadwal_pickup', 'tgl_pickup'])).iso,
        noSj: pickField(data, ['no_sj', 'nomor_sj', 'surat_jalan']).slice(0, 60),
        tglKirim: parseLegacyDate(pickField(data, ['tgl_kirim', 'tanggal_kirim'])).iso,
        tglVendorSelesai: parseLegacyDate(pickField(data, ['tgl_vendor_selesai', 'vendor_selesai'])).iso,
        tglTerima: parseLegacyDate(pickField(data, ['tgl_terima', 'tanggal_terima'])).iso,
        totalCost: normalizeNumber(pickField(data, ['total_cost', 'biaya', 'harga'])),
        statusText: pickField(data, ['status_asah', 'status']).toUpperCase(),
        sentMatched: false,
        consumed: false,
      });
    });
  }

  // 6. Parse Raw Tool Movements
  const movSheetName = mapping.movementsTab;
  const rawMovRows = movSheetName && sheetRows[movSheetName]
    ? extractTableObjects(sheetRows[movSheetName], ['unit_id', 'activity', 'tanggal', 'kode_alat', 'id_transaksi'])
    : [];

  let droppedLegacyRows = 0;
  let blankMachineResolvedExact = 0;
  let blankMachineFallbackUnknown = 0;
  let discoveredExtraUnitsCount = 0;

  const parsedEvents: ParsedRawEvent[] = [];

  rawMovRows.forEach(({ rowNumber, data }, idx) => {
    const rawUnitVal = pickField(data, ['unit_id', 'unit']);
    const rawUnit = sanitizeId(rawUnitVal);
    const rawActivity = pickField(data, ['activity', 'aktivitas', 'kegiatan']);
    const rawPic = pickField(data, ['pic', 'operator', 'user']) || 'Legacy User';
    const rawTxId = pickField(data, ['id_transaksi', 'transaction_id', 'trx_id', 'id']);

    // Filter header repeats or test/junk rows
    if (
      !rawUnit ||
      !rawActivity ||
      rawUnit === 'UNIT-ID' ||
      rawUnit === 'UNIT_ID' ||
      /E2E[-_]?TEST|^TEST[-_]/i.test(rawUnit) ||
      /^\d{5}\.0$/.test(rawPic)
    ) {
      droppedLegacyRows += 1;
      addAudit(
        'DROP_JUNK_ROW',
        rawUnit || 'EMPTY',
        String(rowNumber),
        rawTxId || '-',
        'DROP',
        `Baris uji/sampah/tidak lengkap diabaikan: activity=${rawActivity || '-'}, pic=${rawPic}`
      );
      return;
    }

    const unitId = idCorrectionMap.get(rawUnit) || rawUnit;
    if (unitId !== rawUnit) {
      addAudit(
        'APPLY_ID_CORRECTION',
        unitId,
        String(rowNumber),
        rawTxId || '-',
        'UPDATE',
        `Normalisasi ID lama ${rawUnit} -> ${unitId}`
      );
    }

    const cycleId = sanitizeId(pickField(data, ['cycle_id', 'cycle']));
    const remark = pickField(data, ['keterangan', 'remark', 'notes', 'catatan']);
    const activity = normalizeActivity(rawActivity, remark, cycleId);
    if (!activity) {
      droppedLegacyRows += 1;
      addAudit(
        'DROP_JUNK_ROW',
        unitId,
        String(rowNumber),
        rawTxId || '-',
        'DROP',
        `Aktivitas tidak dikenali: "${rawActivity}"`
      );
      return;
    }

    const parsedDate = parseLegacyDate(pickField(data, ['tanggal', 'event_date', 'tgl', 'date']));
    let toolCode = sanitizeId(pickField(data, ['kode_alat', 'tool_code', 'kode'])) || deriveToolCodeFromUnitId(unitId);
    if (!toolCode) toolCode = deriveToolCodeFromUnitId(unitId);

    if (explicitSheetUnitIds.size > 0 && !explicitSheetUnitIds.has(unitId) && !rawUnitMeta.has(unitId)) {
      discoveredExtraUnitsCount += 1;
      addAudit(
        'AUTO_DISCOVER_UNIT',
        unitId,
        String(rowNumber),
        rawTxId || '-',
        'ADD',
        `Unit ${unitId} ditemukan di Tool Movements namun belum terdaftar di Master Tool Units`
      );
    }

    if (!toolTypeMap.has(toolCode)) {
      const inferredType: 'Saw Blade' | 'Cutter' = toolCode.includes('-CT-') ? 'Cutter' : 'Saw Blade';
      const specSnap = pickField(data, ['spesifikasi_alat', 'spesifikasi', 'specification']);
      toolTypeMap.set(toolCode, {
        toolCode: toolCode.slice(0, 40),
        toolName: `${inferredType} ${toolCode.split('-')[0]}`.slice(0, 120),
        brand: toolCode.split('-')[0].slice(0, 60),
        toolType: inferredType,
        material: 'TCT',
        specification: specSnap.slice(0, 160),
        uom: 'Pcs',
        weightKg: 0,
        defaultVendorId: inferredType === 'Cutter' ? 'V04' : 'V01',
        defaultRack: '',
        maxRegrind: 4,
        unitPrice: 0,
        regrindCost: 0,
        active: true,
      });
      addAudit(
        'AUTO_DISCOVER_TOOL_TYPE',
        toolCode,
        String(rowNumber),
        rawTxId || '-',
        'ADD',
        `Kode alat ${toolCode} dibuat otomatis dari histori Tool Movements`
      );
    }

    parsedEvents.push({
      legacyRow: String(rowNumber),
      rawTxId,
      eventDate: parsedDate.iso,
      dateSource: parsedDate.isActual ? 'ACTUAL' : 'ESTIMATED',
      unitId,
      toolCode,
      specSnapshot: pickField(data, ['spesifikasi_alat', 'spesifikasi', 'specification']) || toolTypeMap.get(toolCode)?.specification || '',
      activity,
      rawMachineCode: sanitizeId(pickField(data, ['kode_mesin', 'machine_id'])),
      rawMachineName: pickField(data, ['mesin', 'machine_name']),
      rawVendor: pickField(data, ['vendor', 'vendor_id']),
      rawOrderId: sanitizeId(pickField(data, ['order_id'])),
      cycleId,
      counter: pickField(data, ['counter']).slice(0, 40),
      pic: rawPic.slice(0, 100),
      remark: remark.slice(0, 260),
      seq: idx,
    });
  });

  // Group events by unitId
  const eventsByUnit = new Map<string, ParsedRawEvent[]>();
  parsedEvents.forEach((ev) => {
    const arr = eventsByUnit.get(ev.unitId) || [];
    arr.push(ev);
    eventsByUnit.set(ev.unitId, arr);
  });

  // Ensure every unit from rawUnitMeta is included even if it had 0 movement rows
  rawUnitMeta.forEach((_meta, uid) => {
    if (!eventsByUnit.has(uid)) {
      eventsByUnit.set(uid, []);
    }
  });

  const resolveMachineForEvent = (
    rawCode: string,
    rawName: string,
    toolCode: string,
    unitId: string,
    legacyRow: string,
    rawTxId: string
  ): { machineId: string; machineName: string } => {
    if (rawCode && rawCode !== '-' && rawCode !== 'N-A') {
      if (!machineMap.has(rawCode)) {
        machineMap.set(rawCode, {
          machineId: rawCode.slice(0, 30),
          machineName: (rawName || rawCode).slice(0, 100),
          areaLine: 'NOT VERIFIED',
          active: true,
        });
      }
      linkToolMachine(toolCode, rawCode, 'AUTO_FROM_LEGACY');
      return {
        machineId: rawCode,
        machineName: machineMap.get(rawCode)?.machineName || rawName || rawCode,
      };
    }

    const nameKey = rawName.trim().toLowerCase();
    if (nameKey && !nameKey.includes('/')) {
      const candidates = machineNameToIds.get(nameKey);
      if (candidates && candidates.length === 1) {
        const mid = candidates[0];
        blankMachineResolvedExact += 1;
        linkToolMachine(toolCode, mid, 'AUTO_FROM_LEGACY');
        addAudit(
          'FILL_MACHINE_EXACT',
          unitId,
          legacyRow,
          rawTxId || '-',
          'UPDATE',
          `Kode Mesin kosong dilengkapi otomatis ke ${mid} berdasarkan nama mesin "${rawName}"`
        );
        return { machineId: mid, machineName: machineMap.get(mid)?.machineName || rawName };
      }
    }

    // Check if toolType only has 1 compatible machine!
    const compatibleMachines = Array.from(toolMachineMap.values())
      .filter((tm) => tm.toolCode === toolCode)
      .map((tm) => tm.machineId);
    if (compatibleMachines.length === 1 && !nameKey.includes('/')) {
      const mid = compatibleMachines[0];
      blankMachineResolvedExact += 1;
      addAudit(
        'FILL_MACHINE_EXACT',
        unitId,
        legacyRow,
        rawTxId || '-',
        'UPDATE',
        `Kode Mesin kosong dilengkapi ke ${mid} (satu-satunya mesin kompatibel ${toolCode})`
      );
      return { machineId: mid, machineName: machineMap.get(mid)?.machineName || rawName || mid };
    }

    ensureLegacyUnknownMachine();
    blankMachineFallbackUnknown += 1;
    addAudit(
      'FILL_MACHINE_UNKNOWN',
      unitId,
      legacyRow,
      rawTxId || '-',
      'UPDATE',
      `Kode Mesin ambigu/kosong ("${rawName || '-'}") diisi LEGACY-UNKNOWN`
    );
    return {
      machineId: 'LEGACY-UNKNOWN',
      machineName: rawName || 'Mesin Legacy Tidak Tercatat (Multi-Kandidat)',
    };
  };

  // Reconstruct clean movement logs per unit, enforcing ACTIVITY_RULES
  type CleanLogEntry = MovementLog & { _seq: number };
  const cleanLogs: CleanLogEntry[] = [];
  const finalUnits: ToolUnit[] = [];
  const unitLastLogRef = new Map<string, CleanLogEntry>();
  const orderMap = new Map<string, RegrindOrder>();

  let recOrderCounter = 1;
  let migOrderCounter = 1;
  let draftOrderCounter = 1;
  let txCounter = 1;

  const nextTxId = (): string => `TRX-${String(txCounter++).padStart(5, '0')}`;

  // Index Asah records by unitId in chronological ascending order (legacy Kontrol Asah may be newest-first)
  const asahByUnit = new Map<string, LegacyAsahRecord[]>();
  asahRecords.forEach((rec) => {
    const arr = asahByUnit.get(rec.unitId) || [];
    arr.push(rec);
    asahByUnit.set(rec.unitId, arr);
  });
  asahByUnit.forEach((arr) => {
    arr.sort((a, b) => {
      const da = a.tglMasukWh || a.tglPr || a.tglKirim || a.tglTerima || '';
      const db = b.tglMasukWh || b.tglPr || b.tglKirim || b.tglTerima || '';
      const dCmp = da.localeCompare(db);
      if (dCmp !== 0) return dCmp;
      const cCmp = (a.cycleId || '').localeCompare(b.cycleId || '');
      if (cCmp !== 0) return cCmp;
      return b.rowNumber - a.rowNumber;
    });
  });

  const getOrCreateOrder = (params: {
    preferredOrderId?: string;
    vendorId: string;
    tglKirim?: string;
    tglPr?: string;
    noPo?: string;
    tglPo?: string;
    tglAjukanBc?: string;
    tglBc?: string;
    noBc?: string;
    bcType?: string;
    tglJadwalPickup?: string;
    noSj?: string;
    tglVendorSelesai?: string;
    totalCost?: number;
    notes?: string;
    isReconstructed?: boolean;
  }): RegrindOrder => {
    let oid = params.preferredOrderId ? sanitizeId(params.preferredOrderId) : '';
    if (oid && orderMap.has(oid)) {
      const existing = orderMap.get(oid)!;
      if ((existing.unitIdsSent?.length || 0) < 100 && existing.vendorId === params.vendorId) {
        return existing;
      }
      oid = '';
    }

    if (!oid) {
      if (params.isReconstructed) {
        oid = `MIG-REC-${String(recOrderCounter++).padStart(4, '0')}`;
      } else {
        oid = `MIG-${String(migOrderCounter++).padStart(4, '0')}`;
      }
    }

    const vendorName = vendorMap.get(params.vendorId)?.vendorName || params.vendorId;
    const ord: RegrindOrder = {
      orderId: oid,
      vendorId: params.vendorId,
      vendorName: vendorName.slice(0, 120),
      tglPr: (params.tglPr || '').slice(0, 20),
      noPo: (params.noPo || '').slice(0, 60),
      tglPo: (params.tglPo || '').slice(0, 20),
      tglAjukanBc: (params.tglAjukanBc || '').slice(0, 20),
      tglBc: (params.tglBc || '').slice(0, 20),
      noBc: (params.noBc || '').slice(0, 60),
      bcType: (params.bcType || 'Non-BC').slice(0, 30),
      tglJadwalPickup: (params.tglJadwalPickup || '').slice(0, 20),
      noSj: (params.noSj || '').slice(0, 60),
      tglVendorSelesai: (params.tglVendorSelesai || '').slice(0, 20),
      totalCost: params.totalCost || 0,
      notes: (params.notes || '').slice(0, 300),
      tglKirim: (params.tglKirim || '').slice(0, 20),
      tglTerima: '',
      unitIdsPlanned: [],
      unitIdsSent: [],
      unitIdsReceived: [],
      qtySent: 0,
      qtyReceived: 0,
      status: 'DRAFT',
      createdByUid: 'MIGRATION',
    };
    orderMap.set(oid, ord);
    return ord;
  };

  // Batch order grouping by vendorId + sendDate + SJ/BC so multiple tools sent together share 1 order (max 100 per order)
  const batchSendOrderKeyMap = new Map<string, string>();

  const sortedUnitIds = Array.from(eventsByUnit.keys()).sort();

  for (const unitId of sortedUnitIds) {
    const unitMeta = rawUnitMeta.get(unitId) || baselineUnitMeta.get(unitId);
    const rawList = [...(eventsByUnit.get(unitId) || [])];
    const toolCode =
      unitMeta?.toolCode ||
      rawList[0]?.toolCode ||
      deriveToolCodeFromUnitId(unitId);
    const toolDef = toolTypeMap.get(toolCode);
    const fallbackSpec = toolDef?.specification || rawList[0]?.specSnapshot || '';

    // Fill empty dates by interpolating from neighbors
    let lastKnownDate = unitMeta?.purchaseDate || unitMeta?.openingDate || '2025-12-14';
    for (let i = 0; i < rawList.length; i += 1) {
      if (rawList[i].eventDate) {
        lastKnownDate = rawList[i].eventDate;
      } else {
        // Look ahead for next known date if first event
        let nextKnown = '';
        for (let j = i + 1; j < rawList.length; j += 1) {
          if (rawList[j].eventDate) {
            nextKnown = rawList[j].eventDate;
            break;
          }
        }
        const chosen = nextKnown || lastKnownDate || todayISO();
        rawList[i].eventDate = chosen;
        rawList[i].dateSource = 'ESTIMATED';
        addAudit(
          'FILL_EMPTY_DATE',
          unitId,
          rawList[i].legacyRow,
          rawList[i].rawTxId || '-',
          'UPDATE',
          `Tanggal kosong diisi ${chosen} (interpolasi kronologi unit)`
        );
      }
    }

    // Sort chronologically + swap obvious same-day out-of-order pairs
    rawList.sort((a, b) => {
      const cmp = a.eventDate.localeCompare(b.eventDate);
      if (cmp !== 0) return cmp;
      const pCmp = SAME_DAY_ACTIVITY_PRIORITY[a.activity] - SAME_DAY_ACTIVITY_PRIORITY[b.activity];
      if (pCmp !== 0) return pCmp;
      return a.seq - b.seq;
    });

    // If rawList was reordered on same date relative to raw row sequence, log SWAP_OUT_OF_ORDER
    for (let i = 1; i < rawList.length; i += 1) {
      if (rawList[i].eventDate === rawList[i - 1].eventDate && rawList[i].seq < rawList[i - 1].seq) {
        addAudit(
          'SWAP_OUT_OF_ORDER',
          unitId,
          `${rawList[i - 1].legacyRow}/${rawList[i].legacyRow}`,
          rawList[i].rawTxId || '-',
          'REORDER',
          `Urutan transaksi di tanggal yang sama (${rawList[i].eventDate}) dirapikan sesuai alur status`
        );
      }
    }

    // Initialize replay state in a typed object so nested closure mutations don't narrow status/location
    const unitState: {
      status: ToolStatus;
      location: ToolLocation;
      currentMachineId: string;
      currentVendorId: string;
      currentOrderId: string;
      currentCycleId: string;
      regrindCount: number;
      lastDate: string;
      lastActivity: string;
      lastTxId: string;
      wasClamped: boolean;
    } = {
      status: '(BELUM ADA)',
      location: '-',
      currentMachineId: '',
      currentVendorId: '',
      currentOrderId: '',
      currentCycleId: '',
      regrindCount: 0,
      lastDate: unitMeta?.purchaseDate || rawList[0]?.eventDate || todayISO(),
      lastActivity: '',
      lastTxId: '',
      wasClamped: false,
    };

    const unitAsahQueue = [...(asahByUnit.get(unitId) || [])];

    const pickAsahRecordForSend = (
      cycleId: string,
      eventDate: string,
      isReceiveBridge = false
    ): LegacyAsahRecord | undefined => {
      const cleanCycle = sanitizeId(cycleId || '');
      const candidates = unitAsahQueue.filter((r) => !r.sentMatched && !r.consumed);
      if (candidates.length === 0) return undefined;
      let hit =
        (cleanCycle ? candidates.find((r) => r.cycleId === cleanCycle) : undefined) ||
        (isReceiveBridge && eventDate
          ? candidates.find((r) => r.tglTerima === eventDate)
          : undefined) ||
        (eventDate ? candidates.find((r) => r.tglKirim === eventDate) : undefined) ||
        candidates.find(
          (r) =>
            Boolean(r.tglKirim) ||
            Boolean(r.tglTerima) ||
            !r.statusText.includes('MENUNGGU')
        ) ||
        candidates[0];
      if (hit) hit.sentMatched = true;
      return hit;
    };

    const pickAsahRecordForReceive = (
      cycleId: string,
      eventDate: string
    ): LegacyAsahRecord | undefined => {
      const cleanCycle = sanitizeId(cycleId || '');
      const candidates = unitAsahQueue.filter((r) => !r.consumed);
      if (candidates.length === 0) return undefined;
      let hit =
        (cleanCycle
          ? candidates.find((r) => r.cycleId === cleanCycle && r.sentMatched) ||
            candidates.find((r) => r.cycleId === cleanCycle)
          : undefined) ||
        (eventDate
          ? candidates.find((r) => r.tglTerima === eventDate && r.sentMatched) ||
            candidates.find((r) => r.tglTerima === eventDate)
          : undefined) ||
        candidates.find((r) => r.sentMatched) ||
        candidates[0];
      if (hit) {
        hit.sentMatched = true;
        hit.consumed = true;
      }
      return hit;
    };

    const appendCleanEvent = (params: {
      activity: OfficialActivity;
      eventDate: string;
      dateSource: 'ACTUAL' | 'ESTIMATED';
      machineId?: string;
      machineName?: string;
      vendorId?: string;
      orderId?: string;
      cycleId?: string;
      counter?: string;
      pic?: string;
      source: 'MIGRASI_ASLI' | 'MIGRASI_DILENGKAPI' | 'MIGRASI_REKONSTRUKSI';
      remark: string;
      specSnapshot?: string;
    }) => {
      const rule = ACTIVITY_RULES[params.activity];
      let evDate = params.eventDate || unitState.lastDate || todayISO();
      let dSource = params.dateSource;
      if (unitState.lastActivity && evDate < unitState.lastDate) {
        evDate = unitState.lastDate;
        dSource = 'ESTIMATED';
        unitState.wasClamped = true;
      }

      const prevStatus = unitState.status;
      const prevLocation = unitState.location;
      let nextMachine = '';
      let nextVendor = '';
      let nextOrder = '';
      let nextCycle = unitState.currentCycleId;

      if (params.activity === 'DIPASANG KE MESIN') {
        nextMachine = params.machineId || 'LEGACY-UNKNOWN';
      } else if (
        params.activity === 'KEMBALI KE GUDANG (TUMPUL)' ||
        params.activity === 'DIALIHKAN KE ASAH'
      ) {
        nextCycle = params.cycleId || `${unitId}-${String(unitState.regrindCount + 1).padStart(2, '0')}`;
      } else if (params.activity === 'KIRIM KE VENDOR ASAH') {
        nextVendor = params.vendorId || toolDef?.defaultVendorId || 'V01';
        nextOrder = params.orderId || '';
        nextCycle = params.cycleId || unitState.currentCycleId || `${unitId}-${String(unitState.regrindCount + 1).padStart(2, '0')}`;
      } else if (params.activity === 'SELESAI DIASAH') {
        unitState.regrindCount += 1;
        nextOrder = params.orderId || unitState.currentOrderId || '';
        nextVendor = params.vendorId || unitState.currentVendorId || toolDef?.defaultVendorId || 'V01';
        nextCycle = '';
      }

      const txId = nextTxId();
      unitState.status = rule.toStatus;
      unitState.location = rule.toLocation;
      unitState.currentMachineId = nextMachine;
      unitState.currentVendorId = nextVendor;
      unitState.currentOrderId = nextOrder;
      unitState.currentCycleId = nextCycle;
      unitState.lastDate = evDate;
      unitState.lastActivity = params.activity;
      unitState.lastTxId = txId;

      const logEntry: CleanLogEntry = {
        _seq: cleanLogs.length,
        transactionId: txId,
        eventDate: evDate,
        dateSource: dSource,
        unitId,
        toolCode,
        specificationSnapshot: (params.specSnapshot || fallbackSpec).slice(0, 160),
        activity: params.activity,
        qty: 1,
        fromStatus: prevStatus,
        toStatus: unitState.status,
        fromLocation: prevLocation,
        toLocation: unitState.location,
        machineId: params.activity === 'DIPASANG KE MESIN' ? nextMachine : params.machineId || '',
        machineName: (params.machineName || '').slice(0, 100),
        vendorId: nextVendor || params.vendorId || '',
        orderId: nextOrder || params.orderId || '',
        cycleId: nextCycle || params.cycleId || '',
        ticketId: '',
        regrindCountAfter: unitState.regrindCount,
        counter: (params.counter || '').slice(0, 40),
        pic: (params.pic || 'Legacy User').slice(0, 100),
        actorUid: 'MIGRATION',
        source: params.source,
        remark: params.remark.slice(0, 300),
      };
      cleanLogs.push(logEntry);
      unitLastLogRef.set(unitId, logEntry);
    };

    const ensureOrderSendLink = (
      vendorId: string,
      sendDate: string,
      preferredOrderId: string,
      asahRec?: LegacyAsahRecord,
      isReconstructed = false
    ): string => {
      const sjKey = sanitizeId(asahRec?.noSj || '');
      const bcKey = sanitizeId(asahRec?.noBc || '');
      const batchKey = preferredOrderId
        ? `EXPLICIT:${preferredOrderId}`
        : `BATCH:${vendorId}:${sendDate}:${sjKey || '-'}:${bcKey || '-'}:${isReconstructed ? 'REC' : 'ORIG'}`;
      let ordId = batchSendOrderKeyMap.get(batchKey);
      let ord = ordId ? orderMap.get(ordId) : undefined;
      if (!ord || (ord.unitIdsSent?.length || 0) >= 100) {
        ord = getOrCreateOrder({
          preferredOrderId,
          vendorId,
          tglKirim: sendDate,
          tglPr: asahRec?.tglPr || asahRec?.tglMasukWh || sendDate,
          noPo: asahRec?.noPo || '',
          tglPo: asahRec?.tglPo || '',
          tglAjukanBc: asahRec?.tglAjukanBc || '',
          tglBc: asahRec?.tglBc || '',
          noBc: asahRec?.noBc || '',
          bcType: asahRec?.bcType || 'Non-BC',
          tglJadwalPickup: asahRec?.tglJadwalPickup || '',
          noSj: asahRec?.noSj || '',
          tglVendorSelesai: asahRec?.tglVendorSelesai || '',
          totalCost: asahRec?.totalCost || 0,
          notes: asahRec
            ? `Migrasi Kontrol Asah (${asahRec.cycleId || unitId})`
            : `Batch migrasi ${sendDate} ke ${vendorId}`,
          isReconstructed,
        });
        batchSendOrderKeyMap.set(batchKey, ord.orderId);
      } else if (asahRec) {
        if (!ord.noPo && asahRec.noPo) ord.noPo = asahRec.noPo.slice(0, 60);
        if (!ord.tglPo && asahRec.tglPo) ord.tglPo = asahRec.tglPo.slice(0, 20);
        if (!ord.tglAjukanBc && asahRec.tglAjukanBc) ord.tglAjukanBc = asahRec.tglAjukanBc.slice(0, 20);
        if (!ord.tglBc && asahRec.tglBc) ord.tglBc = asahRec.tglBc.slice(0, 20);
        if (!ord.noBc && asahRec.noBc) ord.noBc = asahRec.noBc.slice(0, 60);
        if ((!ord.bcType || ord.bcType === 'Non-BC') && asahRec.bcType) ord.bcType = asahRec.bcType.slice(0, 30);
        if (!ord.tglJadwalPickup && asahRec.tglJadwalPickup) ord.tglJadwalPickup = asahRec.tglJadwalPickup.slice(0, 20);
        if (!ord.noSj && asahRec.noSj) ord.noSj = asahRec.noSj.slice(0, 60);
        if (!ord.tglVendorSelesai && asahRec.tglVendorSelesai) ord.tglVendorSelesai = asahRec.tglVendorSelesai.slice(0, 20);
      }
      if (!ord.unitIdsSent.includes(unitId)) {
        ord.unitIdsSent.push(unitId);
        ord.qtySent = ord.unitIdsSent.length;
      }
      if (!ord.tglKirim) ord.tglKirim = sendDate;
      ord.status =
        ord.qtyReceived > 0 && ord.qtyReceived < ord.qtySent
          ? 'PARSIAL'
          : ord.qtyReceived >= ord.qtySent && ord.qtySent > 0
          ? 'SELESAI'
          : 'DI_VENDOR';
      return ord.orderId;
    };

    const ensureOrderReceiveLink = (
      vendorId: string,
      receiveDate: string,
      activeOrderId: string,
      asahRec?: LegacyAsahRecord
    ): string => {
      let ord = activeOrderId ? orderMap.get(activeOrderId) : undefined;
      if (!ord) {
        ord = getOrCreateOrder({
          vendorId,
          tglKirim: asahRec?.tglKirim || receiveDate,
          tglPr: asahRec?.tglPr || asahRec?.tglMasukWh || receiveDate,
          noPo: asahRec?.noPo || '',
          tglPo: asahRec?.tglPo || '',
          tglAjukanBc: asahRec?.tglAjukanBc || '',
          tglBc: asahRec?.tglBc || '',
          noBc: asahRec?.noBc || '',
          bcType: asahRec?.bcType || 'Non-BC',
          tglJadwalPickup: asahRec?.tglJadwalPickup || '',
          noSj: asahRec?.noSj || '',
          tglVendorSelesai: asahRec?.tglVendorSelesai || '',
          totalCost: asahRec?.totalCost || 0,
          notes: asahRec
            ? `Order rekonstruksi penerimaan Kontrol Asah (${asahRec.cycleId || unitId})`
            : `Order rekonstruksi penerimaan ${unitId}`,
          isReconstructed: true,
        });
        ord.unitIdsSent.push(unitId);
        ord.qtySent = ord.unitIdsSent.length;
      } else if (asahRec && !ord.tglVendorSelesai && asahRec.tglVendorSelesai) {
        ord.tglVendorSelesai = asahRec.tglVendorSelesai.slice(0, 20);
      }
      if (!ord.unitIdsReceived.includes(unitId)) {
        ord.unitIdsReceived.push(unitId);
        ord.qtyReceived = ord.unitIdsReceived.length;
      }
      const allBack = ord.qtyReceived >= ord.qtySent && ord.qtySent > 0;
      const latestRecv = !ord.tglTerima || receiveDate > ord.tglTerima ? receiveDate : ord.tglTerima;
      ord.tglTerima = allBack ? latestRecv : ord.tglTerima || '';
      ord.status = allBack ? 'SELESAI' : 'PARSIAL';
      return ord.orderId;
    };

    if (rawList.length === 0) {
      // Unit exists in master/baseline with zero movement rows -> synthesize PEMBELIAN BARU
      const initDate = unitMeta?.purchaseDate || unitMeta?.openingDate || '2025-12-14';
      appendCleanEvent({
        activity: 'PEMBELIAN BARU',
        eventDate: initDate,
        dateSource: unitMeta?.purchaseDate ? 'ACTUAL' : 'ESTIMATED',
        source: 'MIGRASI_REKONSTRUKSI',
        remark: 'Registrasi awal otomatis dari Master Tool Unit tanpa riwayat pergerakan',
      });
      addAudit(
        'INSERT_MISSING_PURCHASE',
        unitId,
        '-',
        unitState.lastTxId,
        'INSERT',
        `Unit ${unitId} memiliki master tanpa movement log; dibuat event PEMBELIAN BARU (${initDate})`
      );
    }

    for (const ev of rawList) {
      if (unitState.status === 'SCRAP') {
        addAudit(
          'DROP_POST_SCRAP',
          unitId,
          ev.legacyRow,
          ev.rawTxId || '-',
          'DROP',
          `Transaksi ${ev.activity} setelah status SCRAP diabaikan untuk menjaga aturan terminal`
        );
        continue;
      }

      // Deduplicate repeated PEMBELIAN BARU
      if (ev.activity === 'PEMBELIAN BARU' && unitState.status !== '(BELUM ADA)') {
        addAudit(
          'DROP_DUPLICATE_PURCHASE',
          unitId,
          ev.legacyRow,
          ev.rawTxId || '-',
          'DROP',
          `Duplikat PEMBELIAN BARU saat status sudah ${unitState.status}`
        );
        continue;
      }

      // Deduplicate repeated KEMBALI KE GUDANG (TUMPUL) while already MENUNGGU ASAH
      if (ev.activity === 'KEMBALI KE GUDANG (TUMPUL)' && unitState.status === 'MENUNGGU ASAH') {
        addAudit(
          'DROP_DUPLICATE_DULL_RETURN',
          unitId,
          ev.legacyRow,
          ev.rawTxId || '-',
          'DROP',
          `Duplikat KEMBALI KE GUDANG (TUMPUL) saat unit sudah MENUNGGU ASAH`
        );
        continue;
      }

      // Ensure initial PEMBELIAN BARU
      if (unitState.status === '(BELUM ADA)' && ev.activity !== 'PEMBELIAN BARU') {
        const buyDate = unitMeta?.purchaseDate || ev.eventDate;
        appendCleanEvent({
          activity: 'PEMBELIAN BARU',
          eventDate: buyDate,
          dateSource: 'ESTIMATED',
          source: 'MIGRASI_REKONSTRUKSI',
          remark: `Pembelian awal disisipkan sebelum ${ev.activity} (rekonsiliasi migrasi)`,
        });
        addAudit(
          'INSERT_MISSING_PURCHASE',
          unitId,
          ev.legacyRow,
          unitState.lastTxId,
          'INSERT',
          `Sisipkan PEMBELIAN BARU (${buyDate}) sebelum ${ev.activity}`
        );
      }

      // Check transition validity against ACTIVITY_RULES
      const rule = ACTIVITY_RULES[ev.activity];
      const allowedFromCurrent =
        ev.activity === 'PEMBELIAN BARU'
          ? unitState.status === '(BELUM ADA)'
          : rule.fromStatuses === 'ANY_ACTIVE'
          ? !(ev.activity === 'KARAT' && unitState.status === 'PERLU CEK')
          : rule.fromStatuses.includes(unitState.status);

      if (!allowedFromCurrent) {
        const defaultVendor = toolDef?.defaultVendorId || 'V01';
        if (
          unitState.status === 'SIAP PAKAI' &&
          (ev.activity === 'KEMBALI KE GUDANG (SIAP)' || ev.activity === 'KEMBALI KE GUDANG (TUMPUL)')
        ) {
          const mInfo = resolveMachineForEvent(ev.rawMachineCode, ev.rawMachineName, toolCode, unitId, ev.legacyRow, ev.rawTxId);
          appendCleanEvent({
            activity: 'DIPASANG KE MESIN',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: mInfo.machineId,
            machineName: mInfo.machineName,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge pasang ke mesin sebelum ${ev.activity}`,
          });
          addAudit('INSERT_BRIDGE_MOUNT', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan DIPASANG KE MESIN (${mInfo.machineId}) sebelum ${ev.activity}`);
        } else if (unitState.status === 'SIAP PAKAI' && ev.activity === 'KIRIM KE VENDOR ASAH') {
          const mInfo = resolveMachineForEvent(ev.rawMachineCode, ev.rawMachineName, toolCode, unitId, ev.legacyRow, ev.rawTxId);
          appendCleanEvent({
            activity: 'DIPASANG KE MESIN',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: mInfo.machineId,
            machineName: mInfo.machineName,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge pasang ke mesin sebelum kirim asah`,
          });
          addAudit('INSERT_BRIDGE_MOUNT', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan DIPASANG KE MESIN (${mInfo.machineId}) sebelum KIRIM KE VENDOR ASAH`);
          appendCleanEvent({
            activity: 'KEMBALI KE GUDANG (TUMPUL)',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: mInfo.machineId,
            machineName: mInfo.machineName,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge kembali tumpul sebelum kirim asah`,
          });
          addAudit('INSERT_BRIDGE_DULL_RETURN', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan KEMBALI KE GUDANG (TUMPUL) sebelum KIRIM KE VENDOR ASAH`);
        } else if (unitState.status === 'SIAP PAKAI' && ev.activity === 'SELESAI DIASAH') {
          const mInfo = resolveMachineForEvent(ev.rawMachineCode, ev.rawMachineName, toolCode, unitId, ev.legacyRow, ev.rawTxId);
          appendCleanEvent({
            activity: 'DIPASANG KE MESIN',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: mInfo.machineId,
            machineName: mInfo.machineName,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge siklus asah lengkap (pasang)',
          });
          appendCleanEvent({
            activity: 'KEMBALI KE GUDANG (TUMPUL)',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: mInfo.machineId,
            machineName: mInfo.machineName,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge siklus asah lengkap (tumpul)',
          });
          const bridgeAsah = pickAsahRecordForSend(ev.cycleId || unitState.currentCycleId, ev.eventDate, true);
          const bridgeVendor = resolveVendorId(ev.rawVendor || bridgeAsah?.vendorId || '', defaultVendor);
          const sendDate = bridgeAsah?.tglKirim || ev.eventDate;
          const ordId = ensureOrderSendLink(bridgeVendor, sendDate, '', bridgeAsah, true);
          appendCleanEvent({
            activity: 'KIRIM KE VENDOR ASAH',
            eventDate: sendDate,
            dateSource: bridgeAsah?.tglKirim ? 'ACTUAL' : 'ESTIMATED',
            vendorId: bridgeVendor,
            orderId: ordId,
            cycleId: ev.cycleId || bridgeAsah?.cycleId || unitState.currentCycleId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge siklus asah lengkap (kirim vendor)',
          });
          addAudit('INSERT_BRIDGE_FULL_CYCLE', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan bridge pasang + tumpul + kirim sebelum SELESAI DIASAH`);
        } else if (unitState.status === 'DIPAKAI' && ev.activity === 'KIRIM KE VENDOR ASAH') {
          appendCleanEvent({
            activity: 'KEMBALI KE GUDANG (TUMPUL)',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: unitState.currentMachineId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge kembali tumpul dari mesin sebelum kirim vendor',
          });
          addAudit('INSERT_BRIDGE_DULL_RETURN', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan KEMBALI KE GUDANG (TUMPUL) dari status DIPAKAI sebelum kirim vendor`);
        } else if (unitState.status === 'DIPAKAI' && ev.activity === 'SELESAI DIASAH') {
          appendCleanEvent({
            activity: 'KEMBALI KE GUDANG (TUMPUL)',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: unitState.currentMachineId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge tumpul sebelum selesai diasah',
          });
          const bridgeAsah = pickAsahRecordForSend(ev.cycleId || unitState.currentCycleId, ev.eventDate, true);
          const bridgeVendor = resolveVendorId(ev.rawVendor || bridgeAsah?.vendorId || '', defaultVendor);
          const sendDate = bridgeAsah?.tglKirim || ev.eventDate;
          const ordId = ensureOrderSendLink(bridgeVendor, sendDate, '', bridgeAsah, true);
          appendCleanEvent({
            activity: 'KIRIM KE VENDOR ASAH',
            eventDate: sendDate,
            dateSource: bridgeAsah?.tglKirim ? 'ACTUAL' : 'ESTIMATED',
            vendorId: bridgeVendor,
            orderId: ordId,
            cycleId: ev.cycleId || bridgeAsah?.cycleId || unitState.currentCycleId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge kirim vendor sebelum selesai diasah',
          });
          addAudit('FILL_ORDER_SEND', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan tumpul + kirim vendor (${ordId}) sebelum SELESAI DIASAH`);
        } else if (unitState.status === 'DIPAKAI' && ev.activity === 'DIPASANG KE MESIN') {
          appendCleanEvent({
            activity: 'KEMBALI KE GUDANG (SIAP)',
            eventDate: ev.eventDate,
            dateSource: 'ESTIMATED',
            machineId: unitState.currentMachineId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: 'Bridge kembali siap sebelum dipasang ulang ke mesin',
          });
          addAudit('INSERT_BRIDGE_RETURN_READY', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan KEMBALI KE GUDANG (SIAP) sebelum DIPASANG KE MESIN ulang`);
        } else if (unitState.status === 'MENUNGGU ASAH' && ev.activity === 'SELESAI DIASAH') {
          const asahRec = pickAsahRecordForSend(ev.cycleId || unitState.currentCycleId, ev.eventDate, true);
          const vid = resolveVendorId(ev.rawVendor || asahRec?.vendorId || '', defaultVendor);
          const sendDate = asahRec?.tglKirim || ev.eventDate;
          const ordId = ensureOrderSendLink(vid, sendDate, ev.rawOrderId, asahRec, true);
          appendCleanEvent({
            activity: 'KIRIM KE VENDOR ASAH',
            eventDate: sendDate,
            dateSource: asahRec?.tglKirim ? 'ACTUAL' : 'ESTIMATED',
            vendorId: vid,
            orderId: ordId,
            cycleId: ev.cycleId || asahRec?.cycleId || unitState.currentCycleId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge kirim vendor (${ordId}) sebelum SELESAI DIASAH`,
          });
          addAudit('FILL_ORDER_SEND', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan KIRIM KE VENDOR ASAH (${ordId}) sebelum SELESAI DIASAH`);
        } else if (unitState.status === 'MENUNGGU ASAH' && (ev.activity === 'DIPASANG KE MESIN' || ev.activity === 'KEMBALI KE GUDANG (TUMPUL)' || ev.activity === 'KEMBALI KE GUDANG (SIAP)')) {
          const asahRec = pickAsahRecordForSend(unitState.currentCycleId, ev.eventDate, true);
          if (asahRec) asahRec.consumed = true;
          const vid = resolveVendorId(asahRec?.vendorId || '', defaultVendor);
          const sendDate = asahRec?.tglKirim || ev.eventDate;
          const recvDate = asahRec?.tglTerima || ev.eventDate;
          const ordId = ensureOrderSendLink(vid, sendDate, '', asahRec, true);
          appendCleanEvent({
            activity: 'KIRIM KE VENDOR ASAH',
            eventDate: sendDate,
            dateSource: asahRec?.tglKirim ? 'ACTUAL' : 'ESTIMATED',
            vendorId: vid,
            orderId: ordId,
            cycleId: asahRec?.cycleId || unitState.currentCycleId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge siklus asah lengkap sebelum ${ev.activity}`,
          });
          ensureOrderReceiveLink(vid, recvDate, ordId, asahRec);
          appendCleanEvent({
            activity: 'SELESAI DIASAH',
            eventDate: recvDate,
            dateSource: asahRec?.tglTerima ? 'ACTUAL' : 'ESTIMATED',
            vendorId: vid,
            orderId: ordId,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge selesai diasah sebelum ${ev.activity}`,
          });
          addAudit('INSERT_BRIDGE_FULL_CYCLE', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan kirim + selesai asah (${ordId}) sebelum ${ev.activity}`);
          if (ev.activity.startsWith('KEMBALI KE GUDANG')) {
            const mInfo = resolveMachineForEvent(ev.rawMachineCode, ev.rawMachineName, toolCode, unitId, ev.legacyRow, ev.rawTxId);
            appendCleanEvent({
              activity: 'DIPASANG KE MESIN',
              eventDate: ev.eventDate,
              dateSource: 'ESTIMATED',
              machineId: mInfo.machineId,
              machineName: mInfo.machineName,
              source: 'MIGRASI_REKONSTRUKSI',
              remark: `Bridge pasang ke mesin sebelum ${ev.activity}`,
            });
          }
        } else if (unitState.status === 'DIASAH' && ev.activity !== 'SELESAI DIASAH') {
          const asahRec = pickAsahRecordForReceive(unitState.currentCycleId, ev.eventDate);
          const vid = unitState.currentVendorId || resolveVendorId(asahRec?.vendorId || '', defaultVendor);
          const recvDate = asahRec?.tglTerima || ev.eventDate;
          const recvOrd = ensureOrderReceiveLink(vid, recvDate, unitState.currentOrderId, asahRec);
          appendCleanEvent({
            activity: 'SELESAI DIASAH',
            eventDate: recvDate,
            dateSource: asahRec?.tglTerima ? 'ACTUAL' : 'ESTIMATED',
            vendorId: vid,
            orderId: recvOrd,
            source: 'MIGRASI_REKONSTRUKSI',
            remark: `Bridge penerimaan asah sebelum ${ev.activity}`,
          });
          addAudit('INSERT_BRIDGE_RETURN_READY', unitId, ev.legacyRow, unitState.lastTxId, 'INSERT', `Sisipkan SELESAI DIASAH (${recvOrd}) sebelum ${ev.activity}`);
          if (ev.activity === 'KIRIM KE VENDOR ASAH' || ev.activity.startsWith('KEMBALI KE GUDANG')) {
            const mInfo = resolveMachineForEvent(ev.rawMachineCode, ev.rawMachineName, toolCode, unitId, ev.legacyRow, ev.rawTxId);
            appendCleanEvent({
              activity: 'DIPASANG KE MESIN',
              eventDate: ev.eventDate,
              dateSource: 'ESTIMATED',
              machineId: mInfo.machineId,
              machineName: mInfo.machineName,
              source: 'MIGRASI_REKONSTRUKSI',
              remark: `Bridge pasang ke mesin sebelum ${ev.activity}`,
            });
            if (ev.activity === 'KIRIM KE VENDOR ASAH') {
              appendCleanEvent({
                activity: 'KEMBALI KE GUDANG (TUMPUL)',
                eventDate: ev.eventDate,
                dateSource: 'ESTIMATED',
                machineId: mInfo.machineId,
                machineName: mInfo.machineName,
                source: 'MIGRASI_REKONSTRUKSI',
                remark: `Bridge tumpul sebelum kirim asah ulang`,
              });
            }
          }
        } else if (unitState.status === 'PERLU CEK') {
          if (ev.activity === 'KIRIM KE VENDOR ASAH') {
            appendCleanEvent({
              activity: 'DIALIHKAN KE ASAH',
              eventDate: ev.eventDate,
              dateSource: 'ESTIMATED',
              source: 'MIGRASI_REKONSTRUKSI',
              remark: 'Bridge dialihkan ke asah sebelum kirim vendor',
            });
          } else {
            appendCleanEvent({
              activity: 'LOLOS CEK KARAT',
              eventDate: ev.eventDate,
              dateSource: 'ESTIMATED',
              source: 'MIGRASI_REKONSTRUKSI',
              remark: `Bridge lolos cek sebelum ${ev.activity}`,
            });
          }
        }
      }

      // Now execute the primary event itself
      let evSource: 'MIGRASI_ASLI' | 'MIGRASI_DILENGKAPI' =
        ev.dateSource === 'ACTUAL' ? 'MIGRASI_ASLI' : 'MIGRASI_DILENGKAPI';
      let evMachineId = '';
      let evMachineName = '';
      let evVendorId = '';
      let evOrderId = '';

      if (
        ev.activity === 'DIPASANG KE MESIN' ||
        ev.activity === 'KEMBALI KE GUDANG (SIAP)' ||
        ev.activity === 'KEMBALI KE GUDANG (TUMPUL)'
      ) {
        if (ev.activity === 'DIPASANG KE MESIN' || !unitState.currentMachineId) {
          const mInfo = resolveMachineForEvent(
            ev.rawMachineCode,
            ev.rawMachineName,
            toolCode,
            unitId,
            ev.legacyRow,
            ev.rawTxId
          );
          evMachineId = mInfo.machineId;
          evMachineName = mInfo.machineName;
          if (!ev.rawMachineCode || evMachineId !== ev.rawMachineCode) {
            evSource = 'MIGRASI_DILENGKAPI';
          }
        } else {
          evMachineId = unitState.currentMachineId;
          evMachineName = machineMap.get(unitState.currentMachineId)?.machineName || ev.rawMachineName;
        }
      } else if (ev.activity === 'KIRIM KE VENDOR ASAH') {
        const asahRec = pickAsahRecordForSend(ev.cycleId || unitState.currentCycleId, ev.eventDate, false);
        const defaultVendor = toolDef?.defaultVendorId || 'V01';
        evVendorId = resolveVendorId(ev.rawVendor || asahRec?.vendorId || '', defaultVendor);
        if (!ev.rawVendor) {
          evSource = 'MIGRASI_DILENGKAPI';
          addAudit(
            'FILL_VENDOR_DEFAULT',
            unitId,
            ev.legacyRow,
            ev.rawTxId || '-',
            'UPDATE',
            `Vendor kosong dilengkapi ke ${evVendorId}`
          );
        }
        evOrderId = ensureOrderSendLink(evVendorId, ev.eventDate, ev.rawOrderId, asahRec, false);
        if (!ev.rawOrderId) evSource = 'MIGRASI_DILENGKAPI';
      } else if (ev.activity === 'SELESAI DIASAH') {
        const asahRec = pickAsahRecordForReceive(ev.cycleId || unitState.currentCycleId, ev.eventDate);
        const defaultVendor = unitState.currentVendorId || toolDef?.defaultVendorId || 'V01';
        evVendorId = resolveVendorId(ev.rawVendor || asahRec?.vendorId || '', defaultVendor);
        evOrderId = ensureOrderReceiveLink(
          evVendorId,
          ev.eventDate,
          unitState.currentOrderId || ev.rawOrderId,
          asahRec
        );
        if (!ev.rawOrderId) {
          evSource = 'MIGRASI_DILENGKAPI';
          addAudit(
            'FILL_ORDER_RECEIVE',
            unitId,
            ev.legacyRow,
            ev.rawTxId || '-',
            'UPDATE',
            `Penerimaan dihubungkan ke Order ${evOrderId}`
          );
        }
      }

      const prevDateBeforeAppend = unitState.lastDate;
      const remarkParts = [ev.rawTxId ? `ID lama ${ev.rawTxId}` : '', ev.remark].filter(Boolean);
      appendCleanEvent({
        activity: ev.activity,
        eventDate: ev.eventDate,
        dateSource: ev.dateSource,
        machineId: evMachineId,
        machineName: evMachineName,
        vendorId: evVendorId,
        orderId: evOrderId,
        cycleId: ev.cycleId,
        counter: ev.counter,
        pic: ev.pic,
        source: evSource,
        remark: remarkParts.join(' | '),
        specSnapshot: ev.specSnapshot,
      });

      if (ev.eventDate < prevDateBeforeAppend && unitState.wasClamped) {
        addAudit(
          'CLAMP_BACKWARD_DATE',
          unitId,
          ev.legacyRow,
          unitState.lastTxId,
          'UPDATE',
          `Tanggal mundur (${ev.eventDate}) dirapikan ke >= ${prevDateBeforeAppend}`
        );
        unitState.wasClamped = false;
      }
    }

    const purchaseDate =
      cleanLogs.find((l) => l.unitId === unitId && l.activity === 'PEMBELIAN BARU')?.eventDate ||
      unitMeta?.purchaseDate ||
      unitState.lastDate;

    finalUnits.push({
      unitId,
      toolCode,
      identNr: (unitMeta?.identNr || '').slice(0, 60),
      toolId: (unitMeta?.toolId || '').slice(0, 60),
      purchaseDate,
      openingStatus: unitState.status,
      openingRegrind: unitState.regrindCount,
      openingMachine: unitState.currentMachineId,
      openingDate: unitState.lastDate,
      currentStatus: unitState.status,
      currentLocation: unitState.location,
      currentMachineId: unitState.currentMachineId,
      currentVendorId: unitState.currentVendorId,
      currentOrderId: unitState.currentOrderId,
      currentCycleId: unitState.currentCycleId,
      regrindCount: unitState.regrindCount,
      lifeNo: unitState.regrindCount + 1,
      specMismatch: false,
      storageArea:
        unitState.location === 'GUDANG'
          ? unitState.status === 'MENUNGGU ASAH'
            ? 'ANTRE_ASAH'
            : unitState.status === 'PERLU CEK'
            ? 'KARANTINA_QC'
            : 'RAK_UTAMA'
          : unitState.currentMachineId || unitState.location,
      lastActivity: unitState.lastActivity || 'PEMBELIAN BARU',
      lastEventDate: unitState.lastDate,
      lastTransactionId: unitState.lastTxId,
      source: 'FULL_CLEAN_MIGRATION',
      notes: (unitMeta?.notes || '').slice(0, 240),
    });
  }

  // 6b. Create DRAFT PR Regrind Orders from un-sent Kontrol Asah / Pengajuan rows for units currently MENUNGGU ASAH
  const unitFinalStatusMap = new Map<string, ToolStatus>();
  finalUnits.forEach((u) => {
    unitFinalStatusMap.set(u.unitId, u.currentStatus);
  });

  const pendingDraftByUnit = new Map<string, LegacyAsahRecord>();
  let staleUnclosedAsahRows = 0;
  asahRecords.forEach((rec) => {
    if (rec.consumed || rec.sentMatched) return;
    const uStatus = unitFinalStatusMap.get(rec.unitId);
    if (uStatus === 'MENUNGGU ASAH') {
      // Keep latest chronological record per unit so a single unit isn't placed in duplicate DRAFT PRs
      const prev = pendingDraftByUnit.get(rec.unitId);
      const recKey = rec.tglMasukWh || rec.tglPr || '';
      const prevKey = prev ? prev.tglMasukWh || prev.tglPr || '' : '';
      if (!prev || recKey >= prevKey) {
        pendingDraftByUnit.set(rec.unitId, rec);
      }
    } else if (rec.statusText && !rec.statusText.includes('SELESAI')) {
      staleUnclosedAsahRows += 1;
      addAudit(
        'ASAH_SHEET_ALREADY_CLOSED',
        rec.unitId,
        String(rec.rowNumber),
        rec.cycleId || '-',
        'INFO',
        `Baris Kontrol Asah status "${rec.statusText}" dilewati untuk DRAFT PR karena status akhir unit di Tool Movements sudah ${uStatus || 'TIDAK DIKETAHUI'}`
      );
    }
  });

  const draftBatchGroups = new Map<string, { sample: LegacyAsahRecord; unitIds: string[] }>();
  Array.from(pendingDraftByUnit.values())
    .sort((a, b) => a.unitId.localeCompare(b.unitId))
    .forEach((rec) => {
      const prDate = rec.tglPr || rec.tglMasukWh || '';
      const key = [
        rec.vendorId,
        prDate || 'NO_DATE',
        sanitizeId(rec.noPo || '') || '-',
        sanitizeId(rec.noBc || '') || '-',
        sanitizeId(rec.bcType || 'Non-BC'),
        sanitizeId(rec.noSj || '') || '-',
      ].join(':');
      const existing = draftBatchGroups.get(key);
      if (existing) {
        if (!existing.unitIds.includes(rec.unitId)) existing.unitIds.push(rec.unitId);
      } else {
        draftBatchGroups.set(key, { sample: rec, unitIds: [rec.unitId] });
      }
    });

  let draftPrOrdersCreated = 0;
  let draftPrUnitsPlanned = 0;
  draftBatchGroups.forEach(({ sample, unitIds }) => {
    for (let i = 0; i < unitIds.length; i += 100) {
      const chunk = unitIds.slice(i, i + 100);
      const oid = `MIG-PR-${String(draftOrderCounter++).padStart(4, '0')}`;
      const vendorName = vendorMap.get(sample.vendorId)?.vendorName || sample.vendorName || sample.vendorId;
      orderMap.set(oid, {
        orderId: oid,
        vendorId: sample.vendorId,
        vendorName: vendorName.slice(0, 120),
        tglPr: (sample.tglPr || sample.tglMasukWh || '').slice(0, 20),
        noPo: (sample.noPo || '').slice(0, 60),
        tglPo: (sample.tglPo || '').slice(0, 20),
        tglAjukanBc: (sample.tglAjukanBc || '').slice(0, 20),
        tglBc: (sample.tglBc || '').slice(0, 20),
        noBc: (sample.noBc || '').slice(0, 60),
        bcType: (sample.bcType || 'Non-BC').slice(0, 30),
        tglJadwalPickup: (sample.tglJadwalPickup || '').slice(0, 20),
        noSj: (sample.noSj || '').slice(0, 60),
        tglVendorSelesai: (sample.tglVendorSelesai || '').slice(0, 20),
        totalCost: 0,
        notes: `PR / Antre Kirim Asah dari ${mapping.regrindTab || 'Kontrol Asah'} (${chunk.length} unit)`.slice(0, 300),
        tglKirim: '',
        tglTerima: '',
        unitIdsPlanned: chunk,
        unitIdsSent: [],
        unitIdsReceived: [],
        qtySent: 0,
        qtyReceived: 0,
        status: 'DRAFT',
        createdByUid: 'MIGRATION',
      });
      draftPrOrdersCreated += 1;
      draftPrUnitsPlanned += chunk.length;
    }
  });

  // 6c. Re-number cleanLogs strictly chronologically (oldest TRX-00001 -> newest TRX-NNNNN)
  // while preserving exact per-unit emission order (_seq) for state-machine validity.
  cleanLogs.sort((a, b) => {
    const dCmp = (a.eventDate || '').localeCompare(b.eventDate || '');
    if (dCmp !== 0) return dCmp;
    const uCmp = a.unitId.localeCompare(b.unitId);
    if (uCmp !== 0) return uCmp;
    return a._seq - b._seq;
  });

  const renumberedTxMap = new Map<string, string>();
  const finalMovementLogs: MovementLog[] = cleanLogs.map((entry, idx) => {
    const oldId = entry.transactionId;
    const newId = `TRX-${String(idx + 1).padStart(5, '0')}`;
    renumberedTxMap.set(oldId, newId);
    entry.transactionId = newId;
    const { _seq: _omitSeq, ...clean } = entry;
    void _omitSeq;
    return clean;
  });

  finalUnits.forEach((u) => {
    const lastEntry = unitLastLogRef.get(u.unitId);
    if (lastEntry) {
      u.lastTransactionId = lastEntry.transactionId;
    } else if (u.lastTransactionId && renumberedTxMap.has(u.lastTransactionId)) {
      u.lastTransactionId = renumberedTxMap.get(u.lastTransactionId);
    }
  });

  auditChanges.forEach((a) => {
    if (renumberedTxMap.has(a.transactionId)) {
      a.transactionId = renumberedTxMap.get(a.transactionId)!;
    }
  });

  // 7. Strict Verification Pass (State machine + Firestore rules compliance)
  const verifierMessages: string[] = [];
  const replayUnitMap = new Map<string, { status: ToolStatus; location: ToolLocation; regrind: number }>();

  finalMovementLogs.forEach((log) => {
    if (!VALID_ID_RE.test(log.transactionId) || !VALID_ID_RE.test(log.unitId) || !VALID_ID_RE.test(log.toolCode)) {
      verifierMessages.push(`ID tidak valid pada log ${log.transactionId} (${log.unitId})`);
    }
    const state = replayUnitMap.get(log.unitId) || {
      status: '(BELUM ADA)' as ToolStatus,
      location: '-' as ToolLocation,
      regrind: 0,
    };
    const rule = ACTIVITY_RULES[log.activity];
    if (!rule) {
      verifierMessages.push(`Aktivitas tidak dikenal: ${log.activity}`);
      return;
    }
    const okFrom =
      log.activity === 'PEMBELIAN BARU'
        ? state.status === '(BELUM ADA)'
        : rule.fromStatuses === 'ANY_ACTIVE'
        ? state.status !== '(BELUM ADA)' && state.status !== 'SCRAP'
        : rule.fromStatuses.includes(state.status);
    if (!okFrom || log.fromStatus !== state.status || log.toStatus !== rule.toStatus) {
      verifierMessages.push(
        `Transisi tidak valid pada ${log.unitId} (${log.transactionId}): ${state.status} -> ${log.activity} (${log.fromStatus} -> ${log.toStatus})`
      );
    }
    state.status = rule.toStatus;
    state.location = rule.toLocation;
    if (log.activity === 'SELESAI DIASAH') state.regrind += 1;
    replayUnitMap.set(log.unitId, state);
  });

  finalUnits.forEach((u) => {
    const endState = replayUnitMap.get(u.unitId);
    if (!endState || endState.status !== u.currentStatus || endState.regrind !== u.regrindCount) {
      verifierMessages.push(`State akhir unit ${u.unitId} tidak sinkron dengan Movement Log.`);
    }
  });

  const finalOrders = Array.from(orderMap.values());
  finalOrders.forEach((o) => {
    if (
      o.qtySent !== o.unitIdsSent.length ||
      o.qtyReceived !== o.unitIdsReceived.length ||
      o.qtyReceived > o.qtySent ||
      o.unitIdsSent.length > 100 ||
      (o.unitIdsPlanned && o.unitIdsPlanned.length > 100)
    ) {
      verifierMessages.push(`Invarian order ${o.orderId} gagal: sent=${o.qtySent}, recv=${o.qtyReceived}`);
    }
  });

  // 8. Optional Dashboard Stock & Safety Stock Bug Audit
  let stockMismatchCount = 0;
  if (mapping.dashboardTab && sheetRows[mapping.dashboardTab]) {
    const stockRows = extractTableObjects(sheetRows[mapping.dashboardTab], ['kode_alat', 'safety_stock', 'siap_pakai']);
    const unitReadyByCode = new Map<string, number>();
    const unitUseByCode = new Map<string, number>();
    finalUnits.forEach((u) => {
      if (u.currentStatus === 'SIAP PAKAI') {
        unitReadyByCode.set(u.toolCode, (unitReadyByCode.get(u.toolCode) || 0) + 1);
      } else if (u.currentStatus === 'DIPAKAI') {
        unitUseByCode.set(u.toolCode, (unitUseByCode.get(u.toolCode) || 0) + 1);
      }
    });

    stockRows.forEach(({ data }) => {
      const tc = sanitizeId(pickField(data, ['kode_alat', 'tool_code']));
      const legacyStatus = pickField(data, ['status_kondisi', 'status']).toUpperCase();
      if (!tc || !legacyStatus || !toolTypeMap.has(tc)) return;
      const ready = unitReadyByCode.get(tc) ?? normalizeNumber(pickField(data, ['siap_pakai']));
      const inUse = unitUseByCode.get(tc) ?? normalizeNumber(pickField(data, ['sedang_dipakai', 'dipakai']));
      const expectedLevel = classifyStockLevel(ready, inUse, DEFAULT_SETTINGS.minSafetyStock);
      const legacyIsAman = legacyStatus === 'AMAN';
      if (legacyIsAman && expectedLevel !== 'AMAN') {
        stockMismatchCount += 1;
        addAudit(
          'LEGACY_STOCK_STATUS_BUG',
          tc,
          '-',
          '-',
          'FLAG',
          `Sheet lama melabeli ${tc} = AMAN padahal Siap Pakai (${ready}) <= Safety Stock dinamis (${computeSafetyStock(inUse, DEFAULT_SETTINGS.minSafetyStock)}); sistem baru menilai ${expectedLevel}`
        );
      }
    });
  }

  // Build summaries
  const bySource: Record<string, number> = {};
  const byDateSource: Record<string, number> = {};
  let kirimAsahEvents = 0;
  let selesaiAsahEvents = 0;
  finalMovementLogs.forEach((l) => {
    bySource[l.source] = (bySource[l.source] || 0) + 1;
    byDateSource[l.dateSource] = (byDateSource[l.dateSource] || 0) + 1;
    if (l.activity === 'KIRIM KE VENDOR ASAH') kirimAsahEvents += 1;
    if (l.activity === 'SELESAI DIASAH') selesaiAsahEvents += 1;
  });

  const unitFinalStatus: Record<string, number> = {};
  finalUnits.forEach((u) => {
    unitFinalStatus[u.currentStatus] = (unitFinalStatus[u.currentStatus] || 0) + 1;
  });

  const regrindOrderStatus: Record<string, number> = {};
  finalOrders.forEach((o) => {
    regrindOrderStatus[o.status] = (regrindOrderStatus[o.status] || 0) + 1;
  });

  const auditByCategory: Record<string, number> = {};
  auditChanges.forEach((a) => {
    auditByCategory[a.category] = (auditByCategory[a.category] || 0) + 1;
  });

  const autoToolMachinesAdded = auditByCategory.ADD_TOOL_MACHINE_MAP || 0;
  const generatedDate = todayISO();

  const payload: FullMigrationPayload = {
    generatedAt: new Date().toISOString(),
    sourceSheet: input.spreadsheetTitle || 'Google Sheets Direct Sync',
    excelFileName: `BladeTrack_Migrasi_Clean_${generatedDate}.xlsx`,
    verifierErrors: verifierMessages.length,
    summary: {
      rawLegacyMovements: rawMovRows.length,
      droppedLegacyRows,
      cleanMovementsTotal: finalMovementLogs.length,
      bySource,
      byDateSource,
      unitFinalStatus,
      regrindOrderStatus,
      auditChangesTotal: auditChanges.length,
      auditByCategory,
      autoToolMachinesAdded,
    },
    counts: {
      toolTypes: toolTypeMap.size,
      toolUnits: finalUnits.length,
      machines: machineMap.size,
      toolMachines: toolMachineMap.size,
      vendors: vendorMap.size,
      regrindOrders: finalOrders.length,
      movementLogs: finalMovementLogs.length,
      auditChanges: auditChanges.length,
    },
    config: {
      ...DEFAULT_SETTINGS,
      cutoverDate: generatedDate,
    },
    toolTypes: Array.from(toolTypeMap.values()).sort((a, b) => a.toolCode.localeCompare(b.toolCode)),
    machines: Array.from(machineMap.values()).sort((a, b) => a.machineId.localeCompare(b.machineId)),
    toolMachines: Array.from(toolMachineMap.values()).sort((a, b) => a.id.localeCompare(b.id)),
    vendors: Array.from(vendorMap.values()).sort((a, b) => a.vendorId.localeCompare(b.vendorId)),
    toolUnits: finalUnits,
    regrindOrders: finalOrders,
    movementLogs: finalMovementLogs,
    auditChanges,
  };

  // Build readable findings
  if (rawMovRows.length === 0) {
    findings.push({
      id: 'no-movements',
      severity: 'warning',
      title: 'Tab Tool Movements tidak ditemukan / kosong',
      detail: 'Pastikan tab riwayat transaksi (Tool Movements) dipilih pada pemetaan tab sebelum menjalankan audit.',
    });
  } else {
    findings.push({
      id: 'movements-reconstructed',
      severity: 'fixed',
      title: 'Rekonstruksi State-Machine Transaksi Selesai',
      detail: `${rawMovRows.length} baris transaksi lama diaudit menjadi ${finalMovementLogs.length} log valid berurutan kronologis (${bySource.MIGRASI_REKONSTRUKSI || 0} bridge event disisipkan, ${droppedLegacyRows} baris uji/duplikat dibuang).`,
      count: finalMovementLogs.length,
    });
  }

  findings.push({
    id: 'regrind-reconciliation',
    severity: mapping.regrindTab ? 'fixed' : 'info',
    title: 'Rekonsiliasi Pengasahan & Batch Order Asah',
    detail: `Terekam ${kirimAsahEvents} kirim asah & ${selesaiAsahEvents} selesai diasah (dibundel menjadi ${finalOrders.length} Order Asah: ${regrindOrderStatus.SELESAI || 0} SELESAI, ${(regrindOrderStatus.DI_VENDOR || 0) + (regrindOrderStatus.PARSIAL || 0)} DI VENDOR/PARSIAL, ${draftPrOrdersCreated} DRAFT PR untuk ${draftPrUnitsPlanned} unit menunggu kirim).${
      mapping.regrindTab
        ? ` Tab "${mapping.regrindTab}" membaca ${asahRecords.length} baris Kontrol Asah${staleUnclosedAsahRows > 0 ? ` (${staleUnclosedAsahRows} baris berstatus lama dilewati karena unitnya sudah selesai/terpasang di Tool Movements)` : ''}.`
        : ' Tab Kontrol Asah tidak dipetakan — Order Asah dibentuk langsung dari histori Tool Movements.'
    }`,
    count: finalOrders.length,
  });

  if (discoveredExtraUnitsCount > 0) {
    findings.push({
      id: 'extra-units',
      severity: 'fixed',
      title: 'Unit Terlewat dari Master Tool Units Dipulihkan',
      detail: `${discoveredExtraUnitsCount} Unit_ID yang muncul di riwayat transaksi tetapi tidak tercatat di Master Tool Units telah dipulihkan otomatis.`,
      count: discoveredExtraUnitsCount,
    });
  }

  if (blankMachineResolvedExact + blankMachineFallbackUnknown > 0) {
    findings.push({
      id: 'blank-machines',
      severity: 'fixed',
      title: 'Kode Mesin Kosong / Ambigu Dirapikan',
      detail: `${blankMachineResolvedExact} transaksi dilengkapi ke kode mesin pasti dan ${blankMachineFallbackUnknown} transaksi multi-kandidat dipetakan jujur ke LEGACY-UNKNOWN.`,
      count: blankMachineResolvedExact + blankMachineFallbackUnknown,
    });
  }

  if (stockMismatchCount > 0) {
    findings.push({
      id: 'stock-bug',
      severity: 'warning',
      title: 'Inkonsistensi Status Stok & Safety Stock di Sheet Lama',
      detail: `${stockMismatchCount} kode alat berlabel AMAN di sheet lama padahal Siap Pakai berada di bawah ambang Safety Stock dinamis (50% unit terpasang). BladeTrack mengoreksinya otomatis saat impor.`,
      count: stockMismatchCount,
    });
  }

  if (autoToolMachinesAdded > 0) {
    findings.push({
      id: 'tool-machines',
      severity: 'info',
      title: 'Relasi Kompatibilitas Alat–Mesin Diperbarui',
      detail: `${autoToolMachinesAdded} pasangan Tool–Mesin baru dari riwayat penggunaan aktual ditambahkan dengan catatan AUTO_FROM_LEGACY.`,
      count: autoToolMachinesAdded,
    });
  }

  return {
    payload,
    findings,
    verifierMessages,
    spreadsheetTitle: payload.sourceSheet,
  };
}
