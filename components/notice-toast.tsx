'use client';
import { X } from 'lucide-react';
import type { Notice } from '../hooks/use-notice';
import type { NoticeUndo } from '../lib/library-changes';
import { FeedbackSurface } from './feedback-surface';

export function NoticeToast({
  notice,
  disabled,
  onUndo,
  onDismiss,
}: {
  notice: Notice | null;
  disabled: boolean;
  onUndo: (change: NoticeUndo) => void;
  onDismiss: () => void;
}) {
  return (
    <FeedbackSurface
      open={!!notice}
      className={`toast ${notice?.error ? 'error' : ''}`}
      role={notice?.error ? 'alert' : 'status'}
    >
      <span>{notice?.message}</span>
      {notice?.undo && (
        <button disabled={disabled} onClick={() => onUndo(notice.undo!)}>
          Undo
        </button>
      )}
      <button className="icon-button" onClick={onDismiss} aria-label="Dismiss message">
        <X aria-hidden="true" size={16} />
      </button>
    </FeedbackSurface>
  );
}
