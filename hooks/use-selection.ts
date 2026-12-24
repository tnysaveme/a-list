'use client';
import { useCallback, useState } from 'react';

const none: ReadonlySet<string> = new Set();

/** The films ticked in select mode. */
export function useSelection() {
  const [selection, setSelection] = useState<ReadonlySet<string>>(none);
  const [selecting, setSelecting] = useState(false);
  const clear = useCallback(() => {
    setSelection(none);
    setSelecting(false);
  }, []);
  const start = useCallback(() => {
    setSelection(none);
    setSelecting(true);
  }, []);
  const replace = useCallback((ids: string[]) => setSelection(new Set(ids)), []);
  /** Films that a batch could not change come back selected. */
  const restore = useCallback((ids: string[]) => {
    setSelection((current) => new Set([...current, ...ids]));
    setSelecting(true);
  }, []);
  const toggle = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return { selection, selecting, clear, start, replace, restore, toggle };
}
export type SelectionStore = ReturnType<typeof useSelection>;
