'use client';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { HoverCard } from 'radix-ui';
import { sheets } from './deferred';
import { TriggerBridge } from './trigger-bridge';

// Tab moves focus in the same task as its key press.
let tabbing = false;
if (typeof document !== 'undefined')
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab') return;
      tabbing = true;
      setTimeout(() => (tabbing = false));
    },
    true,
  );
/** Closing a film hands focus back to a poster; only someone tabbing there asked for its preview. */
const asksForPreview = (event: Event) => event.type !== 'focus' || tabbing;

export function PosterPreview({
  poster,
  children,
}: {
  poster: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const dismissed = useRef(false);
  return (
    <HoverCard.Root
      open={open}
      // A film already opening needs no preview.
      onOpenChange={(next) => setOpen(next && !dismissed.current && sheets.status() === 'idle')}
      openDelay={350}
      closeDelay={100}
    >
      <HoverCard.Trigger
        asChild
        onPointerEnter={() => {
          dismissed.current = false;
        }}
        onFocus={() => {
          dismissed.current = false;
        }}
        onClick={() => {
          dismissed.current = true;
          setOpen(false);
        }}
      >
        <TriggerBridge target={poster} accepts={asksForPreview} />
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          className="film-preview"
          side="right"
          align="center"
          sideOffset={16}
          collisionPadding={20}
          aria-hidden="true"
        >
          {children}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}
