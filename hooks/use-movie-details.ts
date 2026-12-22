'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { rememberedDetail, rememberDetail, type DetailMemory } from '../lib/detail-memory';
import { waitForForeground, DETAIL_POLL_LIMIT, detailPollDelay } from '../lib/foreground';
import { getApi } from '../lib/client-api';
import { sanitizeMovie, type Movie } from '../lib/model';
import { completeState, shelfDates, withShelf, type ShelfDates } from '../lib/library-shelf';

type MembershipState = { saved: boolean } & Partial<ShelfDates>;
const sameShelf = (a: Partial<ShelfDates>, b: Partial<ShelfDates>) =>
  (a.watchedAt || null) === (b.watchedAt || null) &&
  (a.downloadedAt || null) === (b.downloadedAt || null);
const withMembership = (value: Movie, state: MembershipState): Movie =>
  withShelf(value, state.saved, state);

export function useMovieDetails(onUpdate: (movie: Movie) => void) {
  const [movie, setMovie] = useState<Movie | null>(null),
    [detailBusy, setDetailBusy] = useState(false),
    [detailError, setDetailError] = useState('');
  const movieId = movie?.id;
  const membershipVersion = useRef(0);
  const detailMemory = useRef<DetailMemory>(new Map());
  const opened = useRef<Movie | null>(null);
  const membership = useRef(new Map<string, MembershipState & { version: number }>());
  const recordMembership = useCallback((values: Record<string, boolean>) => {
    const version = ++membershipVersion.current;
    for (const [id, saved] of Object.entries(values))
      membership.current.set(id, {
        ...membership.current.get(id),
        saved,
        ...(!saved ? { watchedAt: null, downloadedAt: null } : {}),
        version,
      });
  }, []);
  const recordShelf = useCallback((values: Record<string, ShelfDates>) => {
    const version = ++membershipVersion.current;
    for (const [id, dates] of Object.entries(values))
      membership.current.set(id, { saved: true, ...dates, version });
  }, []);
  useEffect(() => {
    if (!movieId) return;
    const id = movieId;
    const controller = new AbortController();
    const read = async (path: `movie/${string}`) => {
      const version = membershipVersion.current;
      const data = await getApi(path, controller.signal);
      return { ...data, version };
    };
    const protect = (value: Movie, version: number) => {
      const latest = membership.current.get(value.id);
      return latest && latest.version > version ? withMembership(value, latest) : value;
    };
    const snapshot = (value: Movie) => ({ movie: value, version: membershipVersion.current });
    const reconcile = async (value: Movie, version: number) => {
      const latest = membership.current.get(value.id);
      if (!latest) return snapshot(value);
      if (latest.version > version) return snapshot(withMembership(value, latest));
      if (
        latest.saved === value.saved &&
        (latest.watchedAt === undefined || sameShelf(latest, value))
      )
        return snapshot(value);
      // Metadata responses are not allowed to contradict a confirmed write on their own.
      // Recheck account state so genuine changes in another tab can still be accepted.
      const checkedAt = membershipVersion.current;
      try {
        const state = completeState(
          await getApi(`library/membership?ids=${encodeURIComponent(value.id)}`, controller.signal),
          [value.id],
        );
        controller.signal.throwIfAborted();
        const current = membership.current.get(value.id);
        if (current && current.version > checkedAt) return snapshot(withMembership(value, current));
        const confirmed = {
          saved: state.membership[value.id],
          ...shelfDates(state, value.id),
          version: ++membershipVersion.current,
        };
        membership.current.set(value.id, confirmed);
        return snapshot(withMembership(value, confirmed));
      } catch {
        controller.signal.throwIfAborted();
        setDetailError('Could not refresh saved status. Showing your last confirmed state.');
        return snapshot(withMembership(value, membership.current.get(value.id) || latest));
      }
    };
    const fetchDetails = async () => {
      const reusable =
        opened.current?.id === id ? rememberedDetail(detailMemory.current, opened.current) : null;
      let data;
      if (reusable) {
        const before = membershipVersion.current;
        const state = completeState(
          await getApi(`library/membership?ids=${encodeURIComponent(id)}`, controller.signal),
          [id],
        );
        controller.signal.throwIfAborted();
        const latest = membership.current.get(id);
        const confirmed =
          latest && latest.version > before
            ? latest
            : {
                saved: state.membership[id],
                ...shelfDates(state, id),
                version: ++membershipVersion.current,
              };
        membership.current.set(id, confirmed);
        data = { movie: withMembership(reusable, confirmed), version: membershipVersion.current };
      } else data = await read(`movie/${id}`);
      let published: Movie | null = null;
      for (
        let attempt = 0;
        data.movie.refreshPending && attempt < DETAIL_POLL_LIMIT && !controller.signal.aborted;
        attempt++
      ) {
        const reconciled = await reconcile(data.movie, data.version);
        controller.signal.throwIfAborted();
        const value = protect(reconciled.movie, reconciled.version);
        setMovie((current) => (current?.id === id ? value : current));
        // Account state is ready even while the source metadata is still refreshing.
        if (!published || published.saved !== value.saved || !sameShelf(published, value)) {
          onUpdate(value);
          published = value;
        }
        await waitForForeground(controller.signal, detailPollDelay(attempt), () =>
          setDetailError('You’re offline. Showing saved information until the connection returns.'),
        );
        setDetailError('');
        data = await read(`movie/${id}?cached=true`);
      }
      return data;
    };
    fetchDetails()
      .then(async (d) => {
        if (controller.signal.aborted) return;
        if (d.movie.refreshPending)
          setDetailError(
            'The source check is continuing in the background. Saved dates remain visible.',
          );
        const reconciled = await reconcile(d.movie, d.version);
        if (controller.signal.aborted) return;
        const value = protect(reconciled.movie, reconciled.version);
        setMovie((current) => (current?.id === id ? value : current));
        rememberDetail(detailMemory.current, value);
        onUpdate(value);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setDetailError(
            'The source could not be refreshed. Showing the last checked information.',
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailBusy(false);
      });
    return () => controller.abort();
  }, [movieId, onUpdate]);

  const open = useCallback((value: Movie) => {
    setDetailBusy(true);
    setDetailError('');
    opened.current = value;
    const latest = membership.current.get(value.id);
    const cached = rememberedDetail(detailMemory.current, value);
    const details = cached
      ? {
          ...cached,
          saved: value.saved,
          tracked: value.tracked,
          watchedAt: value.watchedAt,
          downloadedAt: value.downloadedAt,
        }
      : value;
    setMovie(sanitizeMovie(latest ? withMembership(details, latest) : details));
  }, []);
  return {
    movie,
    setMovie,
    busy: detailBusy,
    error: detailError,
    open,
    recordMembership,
    recordShelf,
  };
}
