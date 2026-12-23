'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getApi } from '../lib/client-api';
import { keepShown } from '../lib/search-results';
import type { Movie } from '../lib/model';

const normalize = (value: string) => value.trim().toLowerCase();
const freshMs = 60_000;
const maxEntries = 12;

export function useFilmSearch() {
  const [searching, setSearching] = useState(false),
    [query, setQuery] = useState(''),
    [results, setResults] = useState<Movie[]>([]),
    [resultsQuery, setResultsQuery] = useState(''),
    [resultsAt, setResultsAt] = useState(0);
  const [searchBusy, setSearchBusy] = useState(false),
    [searchError, setSearchError] = useState(''),
    [attempt, setAttempt] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  // Bound to this mounted, authenticated header. Never persisted across sessions.
  const cache = useRef(new Map<string, { movies: Movie[]; at: number }>());
  const term = normalize(query);
  useEffect(() => {
    if (searching) searchRef.current?.focus();
  }, [searching]);
  useEffect(() => {
    if (!searching || term.length < 2) return;
    const controller = new AbortController();
    const cached = cache.current.get(term);
    const fresh = !!cached && Date.now() - cached.at < freshMs;
    let settled = false;
    let early: { movies: Movie[]; at: number } | null = null;
    // Films A-List already holds answer first; the complete search adds the rest below them.
    const earlyTimer = fresh
      ? undefined
      : setTimeout(async () => {
          const at = Date.now();
          try {
            const { movies } = await getApi(
              `search/stored?q=${encodeURIComponent(term)}`,
              controller.signal,
            );
            if (controller.signal.aborted || settled || !movies.length) return;
            early = { movies, at };
            setResults(movies);
            setResultsAt(at);
            setResultsQuery(term);
          } catch {
            // The complete search reports any failure.
          }
        }, 120);
    const timer = setTimeout(
      async () => {
        try {
          const started = Date.now();
          const found =
            fresh && cached
              ? cached.movies
              : (await getApi(`search?q=${encodeURIComponent(term)}`, controller.signal)).movies;
          if (controller.signal.aborted) return;
          settled = true;
          // Films already on screen keep their places and take the newer details.
          const movies = early ? keepShown(found, early.movies) : found;
          cache.current.delete(term);
          cache.current.set(term, {
            movies,
            // Saved states may date from the earlier answer, so later changes must win over it.
            at: fresh && cached ? cached.at : (early?.at ?? started),
          });
          if (cache.current.size > maxEntries)
            cache.current.delete(cache.current.keys().next().value!);
          setResults(movies);
          setResultsAt(cache.current.get(term)!.at);
          setResultsQuery(term);
        } catch (error) {
          if (!controller.signal.aborted) setSearchError((error as Error).message);
        } finally {
          if (!controller.signal.aborted) setSearchBusy(false);
        }
      },
      fresh ? 0 : 350,
    );
    return () => {
      clearTimeout(earlyTimer);
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, searching, attempt]);
  const changeQuery = useCallback(
    (value: string) => {
      setQuery(value);
      const next = normalize(value);
      // The request effect depends on the normalized term. Cosmetic edits must
      // preserve its current result/error/pending state because no new work starts.
      if (next === term) return;
      setSearchError('');
      const cached = cache.current.get(next);
      if (cached && Date.now() - cached.at < freshMs) {
        setResults(cached.movies);
        setResultsAt(cached.at);
        setResultsQuery(next);
        setSearchBusy(false);
      } else {
        setSearchBusy(next.length >= 2);
        if (next.length < 2) {
          setResults([]);
          setResultsQuery('');
        }
      }
    },
    [term],
  );
  const retrySearch = useCallback(() => {
    cache.current.delete(term);
    setSearchError('');
    setSearchBusy(true);
    setAttempt((current) => current + 1);
  }, [term]);
  const closeSearch = useCallback(() => {
    setSearching(false);
    changeQuery('');
  }, [changeQuery]);
  return {
    searching,
    setSearching,
    query,
    results,
    setResults,
    resultsQuery,
    resultsAt,
    searchBusy,
    searchError,
    searchRef,
    changeQuery,
    closeSearch,
    retrySearch,
  };
}
