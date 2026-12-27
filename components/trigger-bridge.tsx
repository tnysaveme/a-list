'use client';
import { useLayoutEffect, useRef, type Ref, type RefObject } from 'react';

const events = {
  pointerenter: 'onPointerEnter',
  pointerleave: 'onPointerLeave',
  pointerdown: 'onPointerDown',
  keydown: 'onKeyDown',
  focus: 'onFocus',
  blur: 'onBlur',
  click: 'onClick',
  touchstart: 'onTouchStart',
} as const;
type Handlers = Partial<Record<(typeof events)[keyof typeof events], (event: Event) => void>>;

/**
 * Stands in as a Radix trigger's child and connects it to a button that is already on the page.
 * The button is never replaced, so it keeps its focus, its press and its loaded image.
 */
export function TriggerBridge({
  target,
  ref,
  accepts,
  ...props
}: {
  target: RefObject<HTMLElement | null>;
  ref?: Ref<HTMLElement>;
  /** Events it turns down never reach the trigger. */
  accepts?: (event: Event) => boolean;
  id?: string;
  'aria-controls'?: string;
} & Handlers) {
  const latest = useRef(props);
  const filter = useRef(accepts);
  useLayoutEffect(() => {
    latest.current = props;
    filter.current = accepts;
    for (const name of ['id', 'aria-controls'] as const)
      if (props[name]) target.current?.setAttribute(name, props[name]);
      else target.current?.removeAttribute(name);
  });
  useLayoutEffect(() => {
    if (typeof ref === 'function') {
      const cleanup = ref(target.current);
      return typeof cleanup === 'function' ? cleanup : () => void ref(null);
    }
    if (ref) ref.current = target.current;
  }, [ref, target]);
  useLayoutEffect(() => {
    const element = target.current;
    if (!element) return;
    const controller = new AbortController();
    const send = (name: keyof Handlers, event: Event) => {
      if (filter.current?.(event) ?? true) latest.current[name]?.(event);
    };
    for (const [event, name] of Object.entries(events))
      element.addEventListener(event, (value) => send(name, value), {
        signal: controller.signal,
        // As in React: a touch must still become a tap.
        passive: event === 'touchstart',
      });
    // The pointer or focus may have been resting here before this code arrived.
    if (element.matches(':hover'))
      send('onPointerEnter', new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    if (document.activeElement === element) send('onFocus', new FocusEvent('focus'));
    return () => controller.abort();
  }, [target]);
  return null;
}
