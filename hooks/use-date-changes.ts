'use client';
import { useCallback, useState } from 'react';
import { postApi } from '../lib/client-api';
import type { Notify } from '../lib/library-changes';

/**
 * How far the summary of changed dates is dismissed. It outlives the main screen, so a library
 * remembered from before (after Privacy, or on another shelf) never brings a dismissed one back.
 */
const memory: { owner?: string; through: string | null } = { through: null };

export function useDateChanges(owner: string | undefined, notify: Notify) {
  const [dismissed, setDismissed] = useState(() =>
    memory.owner === owner ? memory.through : null,
  );
  const dismiss = useCallback(
    (through: string) => {
      const before = memory.owner === owner ? memory.through : null;
      const record = (value: string | null) => {
        Object.assign(memory, { owner, through: value });
        setDismissed(value);
      };
      record(through);
      postApi('date-changes', { through }).catch((error: Error) => {
        record(before);
        notify(error.message, true);
      });
    },
    [owner, notify],
  );
  return { dismissed, dismiss };
}
