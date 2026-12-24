'use client';
import { useCallback, useRef } from 'react';
import type { Movie } from '../lib/model';

/** After films leave the shelf, focus the next remaining one instead of the page. */
export function useRemovalFocus(
  view: 'library' | 'discover',
  library: Movie[],
  currentIntent: () => number,
) {
  const removalFocus = useRef<{ id: string | null; intent: number } | null>(null);
  const restoreRemovalFocus = useCallback(() => {
    requestAnimationFrame(() => {
      const pending = removalFocus.current;
      if (!pending || document.querySelector('dialog[open]')) return;
      removalFocus.current = null;
      if (pending.intent !== currentIntent() || document.activeElement !== document.body) return;
      const next = pending.id
        ? document.querySelector<HTMLElement>(
            `[data-movie-id="${CSS.escape(pending.id)}"] .poster-button`,
          )
        : null;
      (
        next ||
        document.querySelector<HTMLElement>('.movie-grid .poster-button') ||
        document.getElementById('collection-heading')
      )?.focus({ preventScroll: true });
    });
  }, [currentIntent]);
  function focusAfterLeaving(completed: ReadonlySet<string>, intent: number) {
    if (view !== 'library' || !completed.size || intent !== currentIntent()) return;
    // A film removed from the search results leaves focus with the search.
    if (document.querySelector(".app-search-panel[data-state='open']")) return;
    const first = library.findIndex((film) => completed.has(film.id));
    const next =
      library.slice(Math.max(0, first)).find((film) => !completed.has(film.id)) ||
      library.find((film) => !completed.has(film.id));
    removalFocus.current = { id: next?.id || null, intent };
    restoreRemovalFocus();
  }
  return { restoreRemovalFocus, focusAfterLeaving };
}
