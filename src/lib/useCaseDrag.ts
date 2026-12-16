import {
  type DOMAttributes,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
} from "react";

const dragThreshold = 8;

type CasePress = {
  filmId: number;
  pointerId: number;
  button: HTMLButtonElement;
  startX: number;
  startY: number;
  dragging: boolean;
  bounds?: DOMRect;
  target: HTMLDivElement | null;
};

export function useCaseDrag(
  onDrop: (filmId: number) => void,
  onLift: (filmId: number) => void,
) {
  const tvRef = useRef<HTMLDivElement>(null);
  const active = useRef<CasePress | null>(null);
  const suppressClick = useRef<HTMLButtonElement | null>(null);

  const finish = useCallback((press: CasePress, suppress: boolean) => {
    press.button.style.removeProperty("translate");
    active.current = null;
    if (suppress) suppressClick.current = press.button;
    delete press.button.dataset.dragging;

    if (press.target) delete press.target.dataset.dropTarget;
  }, []);

  const cancel = useCallback(() => {
    const press = active.current;
    if (!press) return;
    finish(press, true);
    if (press.button.hasPointerCapture(press.pointerId)) {
      press.button.releasePointerCapture(press.pointerId);
    }
  }, [finish]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && active.current) {
        event.preventDefault();
        cancel();
      }
    };
    const invalidateBounds = () => {
      if (active.current) active.current.bounds = undefined;
    };
    window.addEventListener("scroll", invalidateBounds, { passive: true });
    window.addEventListener("resize", invalidateBounds);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("scroll", invalidateBounds);
      window.removeEventListener("resize", invalidateBounds);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [cancel]);

  function getPress(event: PointerEvent<HTMLButtonElement>) {
    const press = active.current;
    if (
      press?.pointerId === event.pointerId &&
      press.button === event.currentTarget
    ) {
      return press;
    }
  }

  function move(press: CasePress, x: number, y: number, ending = false) {
    const dx = x - press.startX;
    const dy = y - press.startY;
    if (!press.dragging && Math.hypot(dx, dy) < dragThreshold) return;

    const tv = tvRef.current;
    // The screen is stationary during normal pointer movement.
    if (!press.bounds || ending) press.bounds = tv?.getBoundingClientRect();
    const bounds = press.bounds;
    const target =
      bounds &&
      x >= bounds.left &&
      x < bounds.right &&
      y >= bounds.top &&
      y < bounds.bottom
        ? tv
        : null;

    if (!press.dragging) {
      press.dragging = true;
      onLift(press.filmId);
      press.button.dataset.dragging = "true";
    }
    // Move the actual case while its grid cell reserves the shelf position.
    press.button.style.translate = `${dx}px ${dy}px`;
    if (target !== press.target) {
      if (press.target) delete press.target.dataset.dropTarget;
      if (target) target.dataset.dropTarget = "true";
      press.target = target;
    }
  }

  function cancelPointer(event: PointerEvent<HTMLButtonElement>) {
    if (getPress(event)) cancel();
  }

  function bind(filmId: number) {
    return {
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0 || active.current) return;

        const button = event.currentTarget;
        button.setPointerCapture(event.pointerId);
        suppressClick.current = null;
        active.current = {
          filmId,
          pointerId: event.pointerId,
          button,
          startX: event.clientX,
          startY: event.clientY,
          dragging: false,
          target: null,
        };
      },
      onDragStart(event) {
        event.preventDefault();
      },
      onPointerMove(event) {
        const press = getPress(event);
        if (press) move(press, event.clientX, event.clientY);
      },
      onPointerUp(event) {
        const press = getPress(event);
        if (!press) return;

        move(press, event.clientX, event.clientY, true);
        const dropped = press.target !== null;
        finish(press, press.dragging);
        if (dropped) onDrop(press.filmId);
      },
      onPointerCancel: cancelPointer,
      onLostPointerCapture: cancelPointer,
      onBlur(event) {
        if (active.current?.button === event.currentTarget) cancel();
      },
      onClickCapture(event) {
        // Keyboard and assistive activations have no pointer click count.
        if (event.detail === 0 || suppressClick.current !== event.currentTarget)
          return;

        suppressClick.current = null;
        event.preventDefault();
        event.stopPropagation();
      },
    } satisfies DOMAttributes<HTMLButtonElement>;
  }

  return { tvRef, bind, cancel };
}
