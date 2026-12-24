'use client';
import { useCallback, useEffect, useRef } from 'react';
import type { CardChange } from '../lib/library-changes';
import type { Movie } from '../lib/model';
import type { useLibrary } from './use-library';
import type { OptimisticLibrary } from './use-optimistic-library';

/**
 * The poster button shows its result at once. Requests still run one at a time, in order,
 * and removals tapped while another is being confirmed go together with one shared Undo.
 */
export function useCardChanges({
  library: { announceMove, whenIdle },
  setCardChanges,
  currentIntent,
  save,
  remove,
  focusAfterLeaving,
}: {
  library: ReturnType<typeof useLibrary>;
  setCardChanges: OptimisticLibrary['setCardChanges'];
  currentIntent: () => number;
  save: (film: Movie) => Promise<void>;
  remove: (ids: string[], films?: Movie[]) => Promise<void>;
  focusAfterLeaving: (completed: ReadonlySet<string>, intent: number) => void;
}) {
  const cardQueue = useRef(new Map<string, CardChange>());
  const drainingCards = useRef(false);
  const latestCardActions = useRef({ save, remove, focusAfterLeaving });
  useEffect(() => {
    latestCardActions.current = { save, remove, focusAfterLeaving };
  });
  const changeCard = useCallback(
    async (film: Movie, saved: boolean) => {
      const queue = cardQueue.current;
      if (queue.has(film.id)) return;
      queue.set(film.id, { film, saved });
      setCardChanges((current) => new Map(current).set(film.id, { film, saved }));
      announceMove(saved ? 'add' : 'remove', [film.id]);
      if (!saved)
        latestCardActions.current.focusAfterLeaving(new Set(queue.keys()), currentIntent());
      if (drainingCards.current) return;
      drainingCards.current = true;
      try {
        while (queue.size) {
          await whenIdle();
          const waiting = [...queue.values()];
          const group = waiting[0].saved
            ? waiting.slice(0, 1)
            : waiting.slice(
                0,
                waiting.findIndex((item) => item.saved) === -1
                  ? waiting.length
                  : waiting.findIndex((item) => item.saved),
              );
          const ids = group.map((item) => item.film.id);
          try {
            if (waiting[0].saved) await latestCardActions.current.save(waiting[0].film);
            else
              await latestCardActions.current.remove(
                ids,
                group.map((item) => item.film),
              );
          } finally {
            for (const id of ids) queue.delete(id);
            setCardChanges((current) => new Map([...current].filter(([id]) => !ids.includes(id))));
          }
        }
      } finally {
        drainingCards.current = false;
      }
    },
    [announceMove, whenIdle, setCardChanges, currentIntent],
  );
  const saveCard = useCallback((film: Movie) => changeCard(film, true), [changeCard]);
  const removeCard = useCallback((film: Movie) => changeCard(film, false), [changeCard]);
  return { saveCard, removeCard };
}
