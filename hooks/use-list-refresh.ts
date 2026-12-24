'use client';
import { useEffect, useEffectEvent, useRef } from 'react';
import { getApi } from '../lib/client-api';
import { checkList, refreshGate, type CheckedList } from '../lib/refresh-rules';

/** Checks for changes once a minute, on return to the app and when the release day turns. */
export function useListRefresh({
  ready,
  view,
  currentDay,
  initialDay,
  library,
  catalogue,
  noteRevision,
}: {
  ready: boolean;
  view: 'library' | 'discover';
  currentDay: string;
  initialDay: string;
  library: CheckedList;
  catalogue: CheckedList;
  noteRevision: (revision: string | null) => void;
}) {
  const refreshedDay = useRef(initialDay);
  /** The open list reloads only when its own revision moved; the offline copy follows the library's. */
  const checkActiveList = useEffectEvent((signal: AbortSignal) =>
    checkList(
      view === 'library' ? library : catalogue,
      async () => {
        const current = await getApi('revision', signal);
        noteRevision(current.library);
        return view === 'library' ? current.library : current.revision;
      },
      signal,
    ),
  );
  useEffect(() => {
    if (!ready) return;
    const dayChanged = refreshedDay.current !== currentDay;
    refreshedDay.current = currentDay;
    const controller = new AbortController();
    const refresh = refreshGate(() => checkActiveList(controller.signal), {
      minAgeMs: 55_000,
      freshAt: dayChanged ? 0 : Date.now(),
    });
    function onRefresh() {
      if (document.visibilityState === 'visible' && navigator.onLine !== false)
        void refresh().catch(() => {});
    }
    if (dayChanged) onRefresh();
    const timer = setInterval(onRefresh, 60_000);
    window.addEventListener('focus', onRefresh);
    window.addEventListener('online', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('online', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
    };
  }, [ready, view, currentDay]);
}
