'use client';
import { useCallback, useEffect, useRef } from 'react';

type Section = 'library' | 'discover';

/** Keeps the scroll position of each section while the other one is open. */
export function useSectionScroll() {
  const places = useRef<Partial<Record<Section, number>>>({});
  // Back and Forward may move the page before they are announced, so the last scroll is noted.
  const last = useRef(0);
  useEffect(() => {
    const note = () => {
      last.current = window.scrollY;
    };
    note();
    window.addEventListener('scroll', note, { passive: true });
    return () => window.removeEventListener('scroll', note);
  }, []);
  const leave = useCallback((section: Section) => {
    places.current[section] = last.current;
  }, []);
  /** Returns to the place, or to the top of a section that has not been open yet. */
  const enter = useCallback((section: Section) => {
    window.scrollTo({ top: places.current[section] || 0, behavior: 'instant' });
  }, []);
  return { leave, enter };
}
