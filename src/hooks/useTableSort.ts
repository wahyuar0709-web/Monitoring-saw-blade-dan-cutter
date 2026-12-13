import { useCallback, useState } from 'react';
import { nextSortState, type SortDirection, type SortState } from '../lib/tableSort';

export function useTableSort<K extends string>(
  initialKey: K | null = null,
  initialDir: SortDirection = 'asc',
  onChange?: () => void
) {
  const [sort, setSort] = useState<SortState<K>>({ key: initialKey, dir: initialDir });

  const toggleSort = useCallback(
    (key: K) => {
      setSort((prev) => nextSortState(prev, key));
      onChange?.();
    },
    [onChange]
  );

  const setSortKey = useCallback(
    (key: K | null, dir?: SortDirection) => {
      setSort((prev) => ({
        key,
        dir: dir ?? (key ? prev.dir : 'asc'),
      }));
      onChange?.();
    },
    [onChange]
  );

  const resetSort = useCallback(() => {
    setSort({ key: initialKey, dir: initialDir });
  }, [initialKey, initialDir]);

  return { sort, toggleSort, setSortKey, resetSort };
}
