'use client';
import { useCallback, useState } from 'react';
import type { ShelfDates } from '../lib/library-shelf';

export type SavedState = { saved: boolean } & Partial<ShelfDates>;

/** The latest confirmed state of each film, for search results that no loaded list holds. */
export function useSearchMembership() {
  const [membership, setMembership] = useState<Record<string, SavedState & { at: number }>>({});
  const record = useCallback((values: Record<string, SavedState>) => {
    const at = Date.now();
    setMembership((previous) => ({
      ...previous,
      ...Object.fromEntries(Object.entries(values).map(([id, state]) => [id, { ...state, at }])),
    }));
  }, []);
  return { membership, record };
}
export type SearchMembership = ReturnType<typeof useSearchMembership>['membership'];
