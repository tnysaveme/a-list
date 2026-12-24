'use client';
import { useEffect, useState } from 'react';
import type { LibraryInit } from '../lib/api-contract';
import { transitionLayout } from '../lib/content-motion';
import type { CollectionNavigation } from '../lib/navigation-state';

/** Which list is asked for. The lists themselves say what they currently show. */
export function useCollectionView(
  initialNavigation: CollectionNavigation | null,
  initialLibrary: LibraryInit | null,
) {
  const [view, setView] = useState<CollectionNavigation['section']>(
    initialNavigation?.section || (initialLibrary?.total === 0 ? 'discover' : 'library'),
  );
  const [filter, setFilter] = useState(initialNavigation?.filter || 'all');
  const [sort, setSort] = useState(initialNavigation?.sort || 'release');
  const [restoring, setRestoring] = useState(!!initialNavigation);
  return { view, setView, filter, setFilter, sort, setSort, restoring, setRestoring };
}
export type CollectionView = ReturnType<typeof useCollectionView>;

export type CollectionLayout = 'grid' | 'list';

/** Grid or list, remembered on this device. */
export function useCollectionLayout() {
  const [layout, setLayout] = useState<CollectionLayout>('grid');
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const saved = localStorage.getItem('a-list-layout');
        if (saved === 'grid' || saved === 'list') setLayout(saved);
      } catch {
        /* Storage is optional. */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  function changeLayout(next: CollectionLayout) {
    if (next === layout) return;
    try {
      localStorage.setItem('a-list-layout', next);
    } catch {
      /* Storage is optional. */
    }
    transitionLayout(() => setLayout(next));
  }
  return { layout, changeLayout };
}
