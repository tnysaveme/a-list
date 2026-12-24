'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  beginOfflineSession,
  clearOfflineLibrary,
  confirmOfflineLibrary,
  readOfflineLibrary,
  saveOfflineLibrary,
} from '../public/offline-store.js';
import type { OfflineResponse } from '../lib/offline-library';
import type { ConfirmedRevision } from '../lib/refresh-rules';

/** Public shell only. Authenticated HTML and API responses never enter Cache Storage. */
export function OfflineLifecycle() {
  const path = usePathname();
  useEffect(() => {
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker
        .register('/sw.js', { type: 'module', updateViaCache: 'none' })
        .catch(() => {});
    const clear = () => {
      void clearOfflineLibrary().catch(() => {});
    };
    const submit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || new URL(form.action).pathname !== '/auth/signout')
        return;
      event.preventDefault();
      void clearOfflineLibrary()
        .catch(() => {})
        .finally(() => form.submit());
    };
    const message = (event: MessageEvent) => {
      if (event.data?.type === 'offline-cleared') clear();
    };
    document.addEventListener('submit', submit, true);
    navigator.serviceWorker?.addEventListener('message', message);
    return () => {
      document.removeEventListener('submit', submit, true);
      navigator.serviceWorker?.removeEventListener('message', message);
    };
  }, []);
  useEffect(() => {
    if (path === '/login' || path.startsWith('/auth/')) void clearOfflineLibrary().catch(() => {});
  }, [path]);
  return null;
}

/**
 * Keeps the device's copy at the library revision the app last heard from the server. A copy that
 * already holds that revision is only marked as current; nothing is downloaded.
 */
export function OfflineLibrarySync({
  owner,
  current,
}: {
  owner: string;
  current: ConfirmedRevision | null;
}) {
  const wanted = useRef(current);
  const synchronize = useRef<(() => void) | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let stopped = false;
    let running = false;
    let epoch: string;
    let done: ConfirmedRevision | null = null;
    const stop = () => {
      stopped = true;
      controller.abort();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === 'alist-offline-cleared') stop();
    };
    const store = async (target: ConfirmedRevision) => {
      const held = await readOfflineLibrary();
      const revision: string | undefined =
        held?.owner === owner && Array.isArray(held.movies) ? held.revision : undefined;
      const confirm = (value: string, syncedAt: string) =>
        confirmOfflineLibrary(owner, epoch, value, syncedAt);
      if (revision === target.revision) return confirm(revision, new Date(target.at).toISOString());
      const response = await fetch(
        `/api/library/offline${revision ? `?revision=${revision}` : ''}`,
        {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        },
      );
      if (response.status === 401) {
        await clearOfflineLibrary();
        return null;
      }
      if (!response.ok) throw new Error('Offline copy unavailable');
      const snapshot: OfflineResponse = await response.json();
      if (stopped || snapshot.owner !== owner) return null;
      return 'movies' in snapshot
        ? saveOfflineLibrary(snapshot, epoch)
        : confirm(snapshot.revision, snapshot.syncedAt);
    };
    const sync = async () => {
      if (running || !epoch || navigator.onLine === false || document.visibilityState !== 'visible')
        return;
      running = true;
      try {
        // A revision that arrives during a download is handled right after it.
        while (!stopped && wanted.current && wanted.current !== done) {
          const target = wanted.current;
          const saved = await store(target);
          if (saved?.owner !== owner || saved.epoch !== epoch) return stop();
          done = target;
          window.dispatchEvent(new Event('alist-offline-synced'));
        }
      } catch {
        /* The last copy stays readable; the next check or return to the app tries again. */
      } finally {
        running = false;
      }
    };
    const start = () => void sync();
    synchronize.current = start;
    window.addEventListener('alist-offline-cleared', stop);
    window.addEventListener('storage', storage);
    window.addEventListener('online', start);
    document.addEventListener('visibilitychange', start);
    let timer: ReturnType<typeof setTimeout>;
    void beginOfflineSession(owner)
      .then((value) => {
        if (stopped) return;
        timer = setTimeout(() => {
          epoch = value;
          start();
        }, 500);
      })
      .catch(() => {});
    return () => {
      stop();
      synchronize.current = null;
      clearTimeout(timer);
      window.removeEventListener('alist-offline-cleared', stop);
      window.removeEventListener('storage', storage);
      window.removeEventListener('online', start);
      document.removeEventListener('visibilitychange', start);
    };
  }, [owner]);
  useEffect(() => {
    wanted.current = current;
    synchronize.current?.();
  }, [current]);
  return null;
}
