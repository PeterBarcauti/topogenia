// Dialog.tsx
// A modal dialog: title, focus kept inside (its trap of Tab lent to the other modal views, past its hidden controls) and given back (to the group of its element when that element is gone), Escape closes, even with the focus fallen on the page, the shortcuts below are silent while it is open (B-2.5-03); in the middle of the window, or next to what it is about (3.6).

import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useKeyLayer } from '../keyboard/KeyboardContext.tsx';
import type { KeyHandler } from '../keyboard/keyboard.ts';
import { Icon } from './Icon.tsx';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  readonly title: string;
  readonly testId: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** The buttons at the bottom of the dialog. */
  readonly footer?: ReactNode;
  readonly wide?: boolean;
  /** A point of the window it stands at, over a page left clear (the note it reads or edits); the middle of the window without it. */
  readonly at?: { readonly x: number; readonly y: number } | undefined;
  /** What a press outside it does, for a dialog that holds nothing typed; nothing without it. */
  readonly onPressOutside?: (() => void) | undefined;
}

/** What Tab walks in a modal element: the focusable elements, and the title of a folding group; read through {@link tabbablesOf}. */
const TABBABLE = `${FOCUSABLE}, summary`;

/**
 * Whether Tab can reach an element of a modal element: not an input of type hidden, nor under a hidden, inert or not
 * displayed element up to the modal element, nor invisible itself, nor in a closed folding group but as its summary
 * (neutral audit P2-WEB-02: a hidden field at an end of the dialog let Tab out behind the backdrop).
 */
function reachable(element: HTMLElement, container: HTMLElement): boolean {
  if ((element instanceof HTMLInputElement && element.type === 'hidden') || getComputedStyle(element).visibility === 'hidden') return false;
  for (let node: HTMLElement | null = element; node !== null && node !== container; node = node.parentElement) {
    if (node.hasAttribute('hidden') || node.hasAttribute('inert') || getComputedStyle(node).display === 'none') return false;
    const group: HTMLElement | null = node.parentElement;
    if (group instanceof HTMLDetailsElement && !group.open && node !== [...group.children].find((child) => child.tagName === 'SUMMARY')) return false;
  }
  return true;
}

/** The controls Tab reaches in a modal element, in their order (a dialog, the view of a comparison). */
export function tabbablesOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(TABBABLE)].filter((element) => reachable(element, container));
}

/**
 * Keeps Tab and Shift+Tab inside a modal element (a dialog, the view of a comparison): past its last control back to its
 * first, and the other way; from the element itself, focused at its opening, to its first or last control.
 */
export function trapTab(event: KeyboardEvent<HTMLElement>): void {
  const items = tabbablesOf(event.currentTarget);
  const first = items[0];
  const last = items.at(-1);
  if (first === undefined || last === undefined) return;
  const itself = document.activeElement === event.currentTarget;
  if (event.shiftKey && (itself || document.activeElement === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (itself || document.activeElement === last)) {
    event.preventDefault();
    first.focus();
  }
}

/** The first element to focus: the one marked `data-autofocus`, else the first field or button of the body, else the close button. */
function firstFocus(box: HTMLElement | null): HTMLElement | null {
  if (box === null) return null;
  const shown = (selector: string) => [...box.querySelectorAll<HTMLElement>(selector)].find((element) => reachable(element, box));
  return box.querySelector<HTMLElement>('[data-autofocus]') ?? shown(`.dialog-body :is(${FOCUSABLE}), .dialog-foot :is(${FOCUSABLE})`) ?? shown(FOCUSABLE) ?? null;
}

/**
 * The keys of the dialog on top heard while the focus is out of its box, fallen on the page with the element that what
 * the dialog did removed (a milestone deleted): Escape closes it, Tab and Shift+Tab bring the focus back to its first or
 * last control (neutral audit P2-WEB-02). A key in the box is left to the box and to what it holds (a form that Escape
 * gives up alone); the layers ask the dialog on top only.
 */
function keyFromPage(box: HTMLElement | null, onClose: () => void, ...[event, chord]: Parameters<KeyHandler>): boolean {
  if (box === null || (event.target instanceof Node && box.contains(event.target))) return false;
  if (chord === 'Escape') {
    if (event.type === 'keydown') onClose();
    return true;
  }
  if (chord !== 'Tab' && chord !== 'Shift+Tab') return false;
  if (event.type === 'keydown') {
    const items = tabbablesOf(box);
    (chord === 'Tab' ? items[0] : items.at(-1))?.focus();
  }
  return true;
}

export function Dialog({ title, testId, onClose, children, footer, wide = false, at, onPressOutside }: DialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  useKeyLayer('modal', (event, chord) => keyFromPage(box.current, onClose, event, chord));
  useEffect(() => {
    const before = document.activeElement;
    const group = before?.parentElement ?? null;
    firstFocus(box.current)?.focus();
    return () => {
      // An element gone with what the dialog did (the button of a removal) gives the focus to the first control of its group, still there.
      const back = before?.isConnected === true ? before : group?.isConnected === true ? group.querySelector(FOCUSABLE) : null;
      if (back instanceof HTMLElement || back instanceof SVGElement) back.focus();
    };
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    } else if (event.key === 'Tab') trapTab(event);
  };
  return (
    <div className={at === undefined ? 'overlay' : 'overlay overlay--clear'} data-testid={`${testId}-overlay`}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onPressOutside?.();
      }}>
      <div ref={box} className={wide ? 'dialog dialog--wide' : at === undefined ? 'dialog' : 'dialog dialog--placed'} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid={testId} onKeyDown={onKeyDown}
        style={at === undefined ? undefined : { '--dialog-x': `${String(at.x)}px`, '--dialog-y': `${String(at.y)}px` } as CSSProperties}>
        <header className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" aria-label={t('app.close')} title={t('app.close')} data-testid={`${testId}-close`} onClick={onClose}>
            <Icon icon={X} size={16} />
          </button>
        </header>
        <div className="dialog-body">{children}</div>
        {footer !== undefined && <footer className="dialog-foot">{footer}</footer>}
      </div>
    </div>
  );
}
