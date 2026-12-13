import type { ToolType, ToolUnit } from '../types/domain';

export interface ToolDetailFields {
  toolCode: string;
  brand: string;
  toolType: string;
  material: string;
  specification: string;
}

export function getToolDetailFields(
  toolType?: Partial<ToolType> | null,
  fallbackCode?: string
): ToolDetailFields {
  const code = (toolType?.toolCode || fallbackCode || '').trim();
  return {
    toolCode: code || '—',
    brand: toolType?.brand?.trim() || '—',
    toolType: toolType?.toolType?.trim() || '—',
    material: toolType?.material?.trim() || '—',
    specification: toolType?.specification?.trim() || code || '—',
  };
}

export function formatToolSelectOption(
  toolType: Partial<ToolType> & { toolCode: string },
  suffix?: string
): string {
  const f = getToolDetailFields(toolType, toolType.toolCode);
  const base = `${f.specification} · Brand: ${f.brand} · Tipe: ${f.toolType} · Material: ${f.material} [${f.toolCode}]`;
  return suffix ? `${base} · ${suffix}` : base;
}

export function matchesToolSearch(
  query: string,
  toolType?: Partial<ToolType> | null,
  unit?: Partial<ToolUnit> | null,
  extraFields?: Array<string | undefined | null>
): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = [
    unit?.unitId,
    unit?.toolCode,
    unit?.identNr,
    unit?.currentMachineId,
    toolType?.toolCode,
    toolType?.toolName,
    toolType?.brand,
    toolType?.toolType,
    toolType?.material,
    toolType?.specification,
    ...(extraFields || []),
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(' ')
    .toLowerCase();

  return tokens.every((tok) => haystack.includes(tok));
}
