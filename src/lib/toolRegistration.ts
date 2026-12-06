export interface RegisterUnitBatchConfig {
  unitIds: string[];
  toolCode: string;
  identNr?: string;
  purchaseDate: string;
  specMatches: boolean;
  mismatchDetail?: string;
  remark?: string;
  pic: string;
  specificationSnapshot: string;
}

export interface RegisterUnitPayload {
  unitId: string;
  toolCode: string;
  identNr: string;
  purchaseDate: string;
  specMatches: boolean;
  mismatchDetail: string;
  remark: string;
  pic: string;
  specificationSnapshot: string;
}

/**
 * Resolves Ident Nr for registration:
 * - Single unit (count === 1): trims and preserves the entered Ident Nr.
 * - Multi-unit batch (count > 1): always returns '' so one serial is never duplicated across units.
 * - Empty/non-positive count: returns ''.
 */
export function resolveBatchRegistrationIdentNr(unitCount: number, rawIdentNr?: string): string {
  if (unitCount !== 1) return '';
  return (rawIdentNr || '').trim();
}

export function buildRegisterUnitInputs(config: RegisterUnitBatchConfig): RegisterUnitPayload[] {
  if (!Array.isArray(config.unitIds) || config.unitIds.length === 0) return [];
  const resolvedIdentNr = resolveBatchRegistrationIdentNr(config.unitIds.length, config.identNr);
  const mismatchDetail = (config.mismatchDetail || '').trim();
  const remark = (config.remark || '').trim();

  return config.unitIds.map((unitId) => ({
    unitId,
    toolCode: config.toolCode,
    identNr: resolvedIdentNr,
    purchaseDate: config.purchaseDate,
    specMatches: config.specMatches,
    mismatchDetail,
    remark,
    pic: config.pic,
    specificationSnapshot: config.specificationSnapshot || '',
  }));
}
