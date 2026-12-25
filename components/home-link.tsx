'use client';
import type { ReactNode } from 'react';
import Link, { useLinkStatus } from 'next/link';
import { createPortal } from 'react-dom';
import { homeOutline } from '../lib/home-outline';

/** A link to the main screen that shows its outline from the tap until it opens. */
export function HomeLink({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Link href="/" className={className}>
      {children}
      <Opening />
    </Link>
  );
}

function Opening() {
  const { pending } = useLinkStatus();
  const outline = pending && homeOutline();
  // The outline covers the page, so a tap on it must not reach the link that opened it.
  return outline
    ? createPortal(<div onClick={(event) => event.stopPropagation()}>{outline}</div>, document.body)
    : null;
}
