'use client';
import { useEffect, useState } from 'react';
import { useDialogHistory } from '../hooks/use-dialog-history';
import { accountSettings, popovers, sheets } from './deferred';
import { FeedbackSurface } from './feedback-surface';

/** Speaks up only when something was opened before its code arrived, or that code failed. */
export function PanelStatus({ onCancel }: { onCancel: () => void }) {
  const sheet = sheets.useStatus(),
    account = accountSettings.useStatus(),
    popover = popovers.useStatus();
  const all = [sheet, account, popover];
  const failed = all.includes('failed');
  const waiting = !failed && all.includes('waiting');
  const [slow, setSlow] = useState(false);
  const [failures, setFailures] = useState(0);
  const [wasFailed, setWasFailed] = useState(failed);
  if (failed !== wasFailed) {
    setWasFailed(failed);
    if (failed) setFailures(failures + 1);
  }
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), 500);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  // Back closes what was asked for, as it will once the dialog is open.
  useDialogHistory(sheet !== 'idle' || account !== 'idle', onCancel, false);
  // A page left open across a release may ask for files that no longer exist.
  const reload = failures > 1;
  return (
    <FeedbackSurface
      open={failed || (waiting && slow)}
      className={`toast ${failed ? 'error' : ''}`}
      role={failed ? 'alert' : 'status'}
    >
      <span>
        {failed ? 'This couldn’t open. Check your connection and try again.' : 'Opening…'}
      </span>
      {failed && (
        <button
          onClick={() => {
            if (reload) window.location.reload();
            else
              for (const code of [sheets, accountSettings, popovers])
                if (code.status() === 'failed') void code.load();
          }}
        >
          {reload ? 'Reload Page' : 'Try Again'}
        </button>
      )}
    </FeedbackSurface>
  );
}
