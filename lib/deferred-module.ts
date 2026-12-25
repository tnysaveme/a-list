import { useEffect, useSyncExternalStore } from 'react';

export type DeferredStatus = 'idle' | 'waiting' | 'failed';

/**
 * Code that loads after the page appears. A failed load can be tried again, and nothing suspends:
 * the page stays as it is until the module arrives.
 */
export function deferredModule<T>(load: () => Promise<T>) {
  let loaded: T | null = null;
  let loading = false;
  let failed = false;
  let wanted = 0;
  const listeners = new Set<() => void>();
  const announce = () => {
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const status = (): DeferredStatus =>
    loaded || !wanted ? 'idle' : failed && !loading ? 'failed' : 'waiting';
  async function start() {
    if (loaded || loading) return;
    loading = true;
    announce();
    try {
      loaded = await load();
    } catch {
      failed = true;
    }
    loading = false;
    announce();
  }
  /** Something on screen is waiting for this code until the returned function is called. */
  function want() {
    wanted++;
    void start();
    announce();
    return () => {
      wanted--;
      announce();
    };
  }
  return {
    load: start,
    want,
    status,
    /** The module once it is here. `needed` loads it now and lets the page say it is waiting. */
    use(needed = false): T | null {
      const value = useSyncExternalStore(
        subscribe,
        () => loaded,
        () => null,
      );
      useEffect(() => (needed ? want() : undefined), [needed]);
      return value;
    },
    useStatus: () => useSyncExternalStore(subscribe, status, () => 'idle' as const),
  };
}
