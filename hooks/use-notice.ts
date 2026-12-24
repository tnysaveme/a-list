'use client';
import { useCallback, useEffect, useState } from 'react';
import type { NoticeUndo, Notify } from '../lib/library-changes';

export type Notice = { message: string; error?: boolean; undo?: NoticeUndo };

export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = useCallback<Notify>((message, error = false, undo) => {
    setNotice({ message, error, undo });
  }, []);
  const dismiss = useCallback(() => setNotice(null), []);
  return { notice, notify, dismiss };
}

/** Clears a message after its time. Undo stays longer, and a paused message waits to be seen. */
export function useNoticeTimer(notice: Notice | null, paused: boolean, dismiss: () => void) {
  useEffect(() => {
    if (!notice || paused) return;
    const timer = setTimeout(dismiss, notice.undo ? 10000 : 6500);
    return () => clearTimeout(timer);
  }, [notice, paused, dismiss]);
}
