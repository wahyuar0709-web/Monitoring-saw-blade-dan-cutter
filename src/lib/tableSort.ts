export type SortDirection = 'asc' | 'desc';

export interface SortState<K extends string = string> {
  key: K | null;
  dir: SortDirection;
}

export type SortValue = string | number | boolean | null | undefined;

export function isEmptySortValue(v: SortValue): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'number') return Number.isNaN(v);
  if (typeof v === 'string') return v.trim() === '';
  return false;
}

export function compareSortValues(
  a: SortValue,
  b: SortValue,
  dir: SortDirection = 'asc'
): number {
  const emptyA = isEmptySortValue(a);
  const emptyB = isEmptySortValue(b);
  if (emptyA && emptyB) return 0;
  // Always push empty/null values to the bottom for clean table scanning
  if (emptyA) return 1;
  if (emptyB) return -1;

  let cmp = 0;
  if (typeof a === 'number' && typeof b === 'number') {
    cmp = a - b;
  } else if (typeof a === 'boolean' && typeof b === 'boolean') {
    cmp = a === b ? 0 : a ? 1 : -1;
  } else {
    cmp = String(a).localeCompare(String(b), 'id', {
      numeric: true,
      sensitivity: 'base',
    });
  }

  return dir === 'asc' ? cmp : -cmp;
}

export function sortByKey<T, K extends string>(
  items: readonly T[],
  sort: SortState<K>,
  getValue: (item: T, key: K) => SortValue
): T[] {
  if (!sort.key || items.length <= 1) return [...items];
  const key = sort.key;
  const dir = sort.dir;
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const cmp = compareSortValues(getValue(a.item, key), getValue(b.item, key), dir);
      return cmp !== 0 ? cmp : a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

export function nextSortState<K extends string>(
  current: SortState<K>,
  clickedKey: K
): SortState<K> {
  if (current.key !== clickedKey) {
    return { key: clickedKey, dir: 'asc' };
  }
  if (current.dir === 'asc') {
    return { key: clickedKey, dir: 'desc' };
  }
  return { key: null, dir: 'asc' };
}
