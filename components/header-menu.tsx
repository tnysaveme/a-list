'use client';
import { useState, type RefObject } from 'react';
import Link from 'next/link';
import { DropdownMenu } from 'radix-ui';
import { CircleHelp, LoaderCircle, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { useExitPresence } from '../hooks/use-exit-presence';
import { TriggerBridge } from './trigger-bridge';

export function HeaderMenu({
  trigger,
  open,
  onOpenChange,
  handoff,
  instant,
  ready,
  onAccount,
  onAbout,
}: {
  trigger: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A dialog is taking over, so the closing menu leaves at once. */
  handoff: boolean;
  instant: boolean;
  ready: boolean;
  onAccount: () => void;
  onAbout: () => void;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const { ref, mounted } = useExitPresence<HTMLDivElement>(open);
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>
        <TriggerBridge target={trigger} />
      </DropdownMenu.Trigger>
      {mounted && !handoff && (
        <DropdownMenu.Portal forceMount>
          <DropdownMenu.Content
            forceMount
            ref={ref}
            data-instant={instant}
            inert={!open}
            className="app-header-menu"
            align="end"
            sideOffset={8}
            collisionPadding={12}
            aria-label="A-List menu"
            onInteractOutside={(event) => {
              // The trigger owns toggling. A retained closing layer must not
              // dismiss the same pointer event again after it reopens the menu.
              if (!open || trigger.current?.contains(event.target as Node)) event.preventDefault();
            }}
            onCloseAutoFocus={(event) => {
              const focused = document.activeElement;
              if (
                document.querySelector('dialog[open]') ||
                (focused instanceof HTMLElement &&
                  focused !== document.body &&
                  focused !== trigger.current &&
                  !focused.closest('[data-radix-menu-content]'))
              )
                event.preventDefault();
            }}
          >
            <DropdownMenu.Label className="app-header-menu-label">
              Settings & Help
            </DropdownMenu.Label>
            <DropdownMenu.Item
              className="app-header-menu-item"
              disabled={!ready}
              onSelect={onAccount}
            >
              <UserRound size={17} aria-hidden="true" />
              Account Settings
            </DropdownMenu.Item>
            <DropdownMenu.Item className="app-header-menu-item" onSelect={onAbout}>
              <CircleHelp size={17} aria-hidden="true" />
              How A-List Works
            </DropdownMenu.Item>
            <DropdownMenu.Item className="app-header-menu-item" asChild>
              <Link href="/privacy">
                <ShieldCheck size={17} aria-hidden="true" />
                Privacy & Your Data
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="app-header-menu-rule" />
            <form action="/auth/signout" method="post" onSubmit={() => setSigningOut(true)}>
              <DropdownMenu.Item
                asChild
                disabled={signingOut}
                onSelect={(event) => event.preventDefault()}
              >
                <button
                  type="submit"
                  className="app-header-control app-header-signout"
                  disabled={signingOut}
                  aria-busy={signingOut}
                  data-state={signingOut ? 'loading' : undefined}
                >
                  {signingOut ? (
                    <LoaderCircle size={17} className="spin" aria-hidden="true" />
                  ) : (
                    <LogOut size={17} aria-hidden="true" />
                  )}
                  {signingOut ? 'Signing out…' : 'Sign Out'}
                </button>
              </DropdownMenu.Item>
            </form>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      )}
    </DropdownMenu.Root>
  );
}
