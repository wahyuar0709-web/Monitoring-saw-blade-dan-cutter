import { describe, expect, it } from 'vitest';
import {
  compareSortValues,
  isEmptySortValue,
  nextSortState,
  sortByKey,
} from '../../src/lib/tableSort';

describe('tableSort helpers', () => {
  it('detects empty sort values including null, undefined, NaN, and blank strings', () => {
    expect(isEmptySortValue(null)).toBe(true);
    expect(isEmptySortValue(undefined)).toBe(true);
    expect(isEmptySortValue(Number.NaN)).toBe(true);
    expect(isEmptySortValue('   ')).toBe(true);
    expect(isEmptySortValue(0)).toBe(false);
    expect(isEmptySortValue(false)).toBe(false);
    expect(isEmptySortValue('AKE-01')).toBe(false);
  });

  it('compares numbers and natural alphanumeric strings accurately', () => {
    expect(compareSortValues(2, 10, 'asc')).toBeLessThan(0);
    expect(compareSortValues(2, 10, 'desc')).toBeGreaterThan(0);
    expect(compareSortValues('AKE-SB-01-002', 'AKE-SB-01-010', 'asc')).toBeLessThan(0);
    expect(compareSortValues('2026-01-09', '2026-02-01', 'asc')).toBeLessThan(0);
    expect(compareSortValues(false, true, 'asc')).toBeLessThan(0);
  });

  it('always pushes null, undefined, and empty strings to the bottom in both asc and desc', () => {
    const items = [
      { id: '1', date: '' },
      { id: '2', date: '2026-05-10' },
      { id: '3', date: null as string | null },
      { id: '4', date: '2026-01-02' },
    ];

    const asc = sortByKey(items, { key: 'date', dir: 'asc' }, (x) => x.date);
    expect(asc.map((x) => x.id)).toEqual(['4', '2', '1', '3']);

    const desc = sortByKey(items, { key: 'date', dir: 'desc' }, (x) => x.date);
    expect(desc.map((x) => x.id)).toEqual(['2', '4', '1', '3']);
  });

  it('preserves original order when sort key is null or values tie', () => {
    const items = [
      { id: 'A', score: 10 },
      { id: 'B', score: 5 },
      { id: 'C', score: 10 },
    ];

    expect(sortByKey(items, { key: null, dir: 'asc' }, (x) => x.score).map((x) => x.id)).toEqual([
      'A',
      'B',
      'C',
    ]);

    const sorted = sortByKey(items, { key: 'score', dir: 'desc' }, (x) => x.score);
    expect(sorted.map((x) => x.id)).toEqual(['A', 'C', 'B']);
  });

  it('cycles nextSortState asc -> desc -> null on same key and resets to asc on new key', () => {
    const s1 = nextSortState({ key: null, dir: 'asc' }, 'unitId');
    expect(s1).toEqual({ key: 'unitId', dir: 'asc' });

    const s2 = nextSortState(s1, 'unitId');
    expect(s2).toEqual({ key: 'unitId', dir: 'desc' });

    const s3 = nextSortState(s2, 'unitId');
    expect(s3).toEqual({ key: null, dir: 'asc' });

    const s4 = nextSortState(s2, 'status');
    expect(s4).toEqual({ key: 'status', dir: 'asc' });
  });
});
