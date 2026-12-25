'use client';
import { useEffect, useRef } from 'react';
import type { CollectionQuery } from '../lib/collection-query';
import { initialQuery } from '../lib/collection-query';
import type { Movie } from '../lib/model';
import { preloadPosters } from '../lib/poster-preload';
import type { useCatalogue } from './use-catalogue';
import type { CollectionLayout } from './use-collection-view';
import type { useLibrary } from './use-library';

/** Quick taps in a row are followed by one read, not one each. */
const quietMs = 1000;

const savingData = () =>
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * Reads the lists one tap away while the page is idle, so opening them starts with films. Each
 * list is read once and again only after a change clears it (lib/refresh-rules.ts, rule 7).
 */
export function usePreloadedLists({
  settled,
  view,
  shelves,
  layout,
  library,
  catalogue,
}: {
  /** The open list is loaded and nothing is being changed. */
  settled: boolean;
  view: 'library' | 'discover';
  /** How many films each shelf holds. An empty one needs no read. */
  shelves: { watchlist: number; downloaded: number; watched: number };
  layout: CollectionLayout;
  library: ReturnType<typeof useLibrary>['preload'];
  catalogue: ReturnType<typeof useCatalogue>['preload'];
}) {
  const started = useRef(false);
  const { watchlist, downloaded, watched } = shelves;
  useEffect(() => {
    if (!settled || savingData()) return;
    let stopped = false;
    const discover = () => catalogue(initialQuery);
    const shelf = (total: number, query: CollectionQuery) => (total ? [() => library(query)] : []);
    const saved = shelf(watchlist, initialQuery);
    const lists: (() => Promise<Movie[]>)[] = [
      ...(view === 'library' ? [discover] : saved),
      ...shelf(downloaded, { sort: 'added', filter: 'downloaded' }),
      ...shelf(watched, { sort: 'added', filter: 'watched' }),
      ...(view === 'library' ? saved : [discover]),
    ];
    async function start() {
      started.current = true;
      for (const read of lists) {
        if (stopped || document.visibilityState !== 'visible' || navigator.onLine === false) return;
        try {
          const movies = await read();
          if (!stopped) preloadPosters(movies, layout);
        } catch {
          // Opening the list reads it again and explains any problem.
        }
      }
    }
    const first = !started.current && 'requestIdleCallback' in window;
    const idle = first ? requestIdleCallback(() => void start(), { timeout: 1000 }) : undefined;
    const timer = first
      ? undefined
      : setTimeout(() => void start(), started.current ? quietMs : 200);
    return () => {
      stopped = true;
      if (idle !== undefined) cancelIdleCallback(idle);
      clearTimeout(timer);
    };
  }, [settled, view, watchlist, downloaded, watched, layout, library, catalogue]);
}
