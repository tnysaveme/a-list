'use client';
import { useEffect, type ComponentProps, type RefObject } from 'react';
import { Popover } from 'radix-ui';
import { useExitPresence } from '../hooks/use-exit-presence';
import { ExitContent } from './feedback-surface';
import { MovieSearch } from './movie-search';

/** The results below the header's search box. */
export function SearchPanel({
  header,
  open,
  handoff,
  instant,
  ...results
}: {
  header: RefObject<HTMLElement | null>;
  open: boolean;
  /** A film's details are taking over, so the closing panel leaves at once. */
  handoff: boolean;
  instant: boolean;
} & ComponentProps<typeof MovieSearch>) {
  const { ref, mounted } = useExitPresence<HTMLDivElement>(open);
  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // The portal adds the panel after this effect, so look it up on each update.
        const panel = ref.current;
        if (panel) {
          const room =
            viewport.offsetTop + viewport.height - panel.getBoundingClientRect().top - 12;
          panel.style.setProperty('--search-visible-height', `${Math.max(80, room)}px`);
        }
        // Messages about a save stay above the on-screen keyboard.
        const covered =
          document.documentElement.clientHeight - viewport.offsetTop - viewport.height;
        document.documentElement.style.setProperty(
          '--keyboard-inset',
          `${viewport.scale > 1 ? 0 : Math.max(0, covered)}px`,
        );
      });
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.style.removeProperty('--keyboard-inset');
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [open, ref]);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) results.onClose();
      }}
    >
      <Popover.Anchor virtualRef={header as RefObject<HTMLElement>} />
      {mounted && (open || !handoff) && (
        <Popover.Portal forceMount>
          <Popover.Content
            forceMount
            ref={ref}
            data-instant={instant}
            inert={!open}
            className="app-search-panel"
            aria-label="Film search"
            sideOffset={10}
            collisionPadding={16}
            align="center"
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onInteractOutside={(event) => {
              const target = event.target as Element;
              // Undo and other messages about a save leave the results open.
              if (
                results.search.searchRef.current?.parentElement?.contains(target) ||
                target.closest?.('.toast')
              )
                event.preventDefault();
            }}
            onEscapeKeyDown={() => {
              results.onClose();
            }}
          >
            <ExitContent open={open}>
              <MovieSearch {...results} />
            </ExitContent>
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}
