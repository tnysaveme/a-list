'use client';
import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Choice } from './choice-menu';
import { popovers } from './deferred';
import './choice-control.css';

/** Shows the current choice and opens the rest in a menu. */
export function ChoiceControl({
  label,
  choices,
  value,
  disabled,
  icon,
  align = 'start',
  className = '',
  onChange,
}: {
  label: string;
  choices: readonly Choice[];
  value: string;
  disabled: boolean;
  icon?: ReactNode;
  align?: 'start' | 'end';
  className?: string;
  onChange: (value: string) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const panels = popovers.use(open);
  const current = choices.find(([id]) => id === value)?.[1];
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`choice-control ${className}`}
        aria-label={`${label}: ${current}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-state={open ? 'open' : 'closed'}
        disabled={disabled}
        onClick={(event) => {
          // Keyboards report no click count.
          setInstant(event.detail === 0);
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          setInstant(true);
          setOpen(true);
        }}
      >
        {icon}
        <span>{current}</span>
        <ChevronDown aria-hidden="true" size={14} />
      </button>
      {panels && (
        <panels.ChoiceMenu
          trigger={trigger}
          open={open && !disabled}
          onOpenChange={setOpen}
          instant={instant}
          align={align}
          choices={choices}
          value={value}
          onChange={onChange}
        />
      )}
    </>
  );
}
