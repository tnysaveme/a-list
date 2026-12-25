import type { ReactNode } from 'react';

let outline: ReactNode = null;

/**
 * The main screen leaves its outline here, so a page opened from it can show the way back at once.
 * Someone who opened that page directly, perhaps signed out, has no outline.
 */
export function rememberHomeOutline(value: ReactNode) {
  outline = value;
}
export const homeOutline = () => outline;
