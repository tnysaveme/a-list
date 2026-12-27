'use client';
import { useEffect, type RefObject } from 'react';
import { DropdownMenu } from 'radix-ui';
import { Check } from 'lucide-react';
import { useExitPresence } from '../hooks/use-exit-presence';
import { TriggerBridge } from './trigger-bridge';

export type Choice = readonly [id: string, label: string];

/** The list behind a `ChoiceControl`, in the same dress as the header menu. */
export function ChoiceMenu({
  trigger,
  open,
  onOpenChange,
  instant,
  align,
  choices,
  value,
  onChange,
}: {
  trigger: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instant: boolean;
  align: 'start' | 'end';
  choices: readonly Choice[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { ref, mounted } = useExitPresence<HTMLDivElement>(open);
  useEffect(() => {
    if (!open) return;
    // Nothing is left to point at once the control scrolls away or gives way to the tabs.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) onOpenChange(false);
    });
    if (trigger.current) observer.observe(trigger.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once each time it opens
  }, [open]);
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>
        {/* Only its place matters here: the control opens on a tap, so a scroll can start on it. */}
        <TriggerBridge target={trigger} accepts={() => false} />
      </DropdownMenu.Trigger>
      {mounted && (
        <DropdownMenu.Portal forceMount>
          <div>
            {/* A tap outside only closes the menu; it never reaches the film underneath. */}
            <div
              className="choice-menu-backdrop"
              aria-hidden="true"
              onClick={() => onOpenChange(false)}
            />
            <DropdownMenu.Content
              forceMount
              ref={ref}
              data-instant={instant}
              inert={!open}
              className="app-header-menu choice-menu"
              align={align}
              sideOffset={8}
              collisionPadding={12}
              onPointerDownOutside={(event) => event.preventDefault()}
              onFocus={(event) => {
                // The keyboard starts from the current choice, once the menu has focused its first.
                const menu = event.currentTarget;
                if (instant && event.target === menu && !menu.contains(event.relatedTarget))
                  queueMicrotask(() =>
                    menu
                      .querySelector<HTMLElement>('[role="menuitemradio"][data-state="checked"]')
                      ?.focus(),
                  );
              }}
              onCloseAutoFocus={(event) => {
                const focused = document.activeElement;
                if (
                  focused instanceof HTMLElement &&
                  focused !== document.body &&
                  !focused.closest('[data-radix-menu-content]')
                )
                  event.preventDefault();
              }}
            >
              <DropdownMenu.RadioGroup
                value={value}
                onValueChange={(next) => next !== value && onChange(next)}
              >
                {choices.map(([id, label]) => (
                  <DropdownMenu.RadioItem key={id} value={id} className="app-header-menu-item">
                    {label}
                    <DropdownMenu.ItemIndicator className="choice-menu-check">
                      <Check size={17} aria-hidden="true" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </div>
        </DropdownMenu.Portal>
      )}
    </DropdownMenu.Root>
  );
}
