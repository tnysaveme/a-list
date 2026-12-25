'use client';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { HoverCard } from 'radix-ui';
import { sheets } from './deferred';
import { TriggerBridge } from './trigger-bridge';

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
        <TriggerBridge target={poster} />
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
