'use client';
import { useEffect } from 'react';
import { deferredModule } from '../lib/deferred-module';

/** Film details, calendar settings and About, with the dialog they share. */
export const sheets = deferredModule(() => import('./sheets'));
/** The header, filter and sort menus, search results and poster previews, with the library that places them. */
export const popovers = deferredModule(() => import('./popovers'));
export const accountSettings = deferredModule(() => import('./account-settings'));

// Film details are the likeliest first tap, so they download while the page is getting ready.
if (typeof window !== 'undefined') void sheets.load();

/** Loads the rest once the page is idle, or at the first touch or key press. */
export function useDeferredLoading() {
  useEffect(() => {
    const start = () => {
      stop();
      void popovers.load();
    };
    const events = ['pointerdown', 'keydown', 'focusin'] as const;
    for (const event of events) document.addEventListener(event, start, true);
    // Safari has no idle callback.
    const idle = window.requestIdleCallback?.(start, { timeout: 1000 });
    const timer = idle === undefined ? setTimeout(start, 200) : undefined;
    function stop() {
      for (const event of events) document.removeEventListener(event, start, true);
      if (idle !== undefined) cancelIdleCallback(idle);
      clearTimeout(timer);
    }
    return stop;
  }, []);
}
