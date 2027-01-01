// readingDrag.ts
// A drag of the pointer in the reading window of the documents (3.7, lot A): from the press on an element, each move told by its distance from the press, until the release or the loss of the pointer; the pointer is held by the element, so that the gesture goes on out of it.

/** What a press gives of itself: where, by which pointer, on which element. */
export interface Press {
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerId: number;
  readonly currentTarget: HTMLElement;
  preventDefault(): void;
}

/** Follows the pointer from a press: `move` at each move, `end` once at the release. */
export function dragFrom(press: Press, move: (dx: number, dy: number) => void, end: () => void = () => undefined): void {
  const { clientX, clientY, pointerId, currentTarget: element } = press;
  press.preventDefault();
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // A pointer the browser no longer follows cannot be held: the gesture goes on while it stays over the element.
  }
  const moved = (event: PointerEvent): void => { move(event.clientX - clientX, event.clientY - clientY); };
  const ended = (): void => {
    element.removeEventListener('pointermove', moved);
    element.removeEventListener('pointerup', ended);
    element.removeEventListener('pointercancel', ended);
    end();
  };
  element.addEventListener('pointermove', moved);
  element.addEventListener('pointerup', ended);
  element.addEventListener('pointercancel', ended);
}
