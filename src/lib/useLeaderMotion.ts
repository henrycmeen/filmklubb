import { useLayoutEffect, useRef } from "react";

function measure(list: HTMLUListElement) {
  return new Map(
    Array.from(
      list.querySelectorAll<HTMLLIElement>(":scope > li[data-film-id]"),
      (item) => [
        item.dataset.filmId,
        { item, x: item.offsetLeft, y: item.offsetTop },
      ],
    ),
  );
}

export function useLeaderMotion(
  leaderId: number,
  group: string,
  order: string,
) {
  const listRef = useRef<HTMLUListElement>(null);
  const previous = useRef<{
    leaderId: number;
    positions: ReturnType<typeof measure>;
  } | null>(null);
  const animations = useRef(new Map<HTMLLIElement, Animation>());

  useLayoutEffect(() => {
    const list = listRef.current;
    if (
      !list ||
      typeof ResizeObserver === "undefined" ||
      list.closest('[data-simple="true"]')
    )
      return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const active = animations.current;
    const cancel = () => {
      for (const animation of active.values()) animation.cancel();
      active.clear();
    };
    const refresh = () => {
      cancel();
      if (previous.current) previous.current.positions = measure(list);
    };

    // Reflow changes the slots, even when the order stays the same.
    let width = list.clientWidth;
    const observer = new ResizeObserver(() => {
      if (list.clientWidth === width) return;
      width = list.clientWidth;
      refresh();
    });
    observer.observe(list);
    window.addEventListener("resize", refresh);
    motion.addEventListener("change", refresh);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
      motion.removeEventListener("change", refresh);
      cancel();
      previous.current = null;
    };
  }, [group]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (
      !list ||
      typeof ResizeObserver === "undefined" ||
      list.closest('[data-simple="true"]')
    )
      return;

    const positions = measure(list);
    const before = previous.current;
    previous.current = { leaderId, positions };
    if (!before) return;

    const active = animations.current;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    for (const [id, { item, x, y }] of positions) {
      const from = before.positions.get(id);
      const interrupted = active.get(item);
      // Sample the old animation's offset before replacing it, so rapid votes
      // start from the visible position instead of the last destination.
      const style = interrupted && getComputedStyle(item);
      const offset =
        style?.translate && style.translate !== "none"
          ? style.translate.split(" ").map(parseFloat)
          : [];
      const rotate = style ? style.rotate : "none";
      const scale = style ? style.scale : "none";
      interrupted?.cancel();
      active.delete(item);
      if (reduced || from?.item !== item || typeof item.animate !== "function")
        continue;

      const dx = from.x - x + (offset[0] ?? 0);
      const dy = from.y - y + (offset[1] ?? 0);
      if (!interrupted && dx === 0 && dy === 0) continue;

      const leads = before.leaderId !== leaderId && id === String(leaderId);
      const layer = leads ? { zIndex: "10" } : {};
      const translate = (left: number, top: number) => `${left}px ${top}px`;
      const frames: Keyframe[] = [
        { translate: translate(dx, dy), rotate, scale, ...layer },
      ];
      if (leads) {
        const lift = Math.min(38, Math.max(16, Math.hypot(dx, dy) * 0.14));
        for (const progress of [0.25, 0.55, 0.8]) {
          const height = Math.sin(Math.PI * progress);
          frames.push({
            offset: progress,
            translate: translate(
              dx * (1 - progress),
              dy * (1 - progress) - lift * height,
            ),
            rotate: `1 ${dx < 0 ? -0.4 : 0.4} 0.2 ${10 * height}deg`,
            scale: String(1 + 0.07 * height),
            ...layer,
          });
        }
      }
      frames.push({
        translate: "0px 0px",
        rotate: "none",
        scale: "none",
        ...layer,
      });

      const animation = item.animate(frames, {
        duration: leads ? 650 : 540,
        easing: leads
          ? "cubic-bezier(0.35, 0.05, 0.28, 1)"
          : "cubic-bezier(0.2, 0.65, 0.3, 1)",
        fill: "backwards",
      });
      active.set(item, animation);
      animation.onfinish = () => {
        if (active.get(item) === animation) active.delete(item);
      };
    }

    for (const { item } of before.positions.values()) {
      if (item.parentElement === list) continue;
      active.get(item)?.cancel();
      active.delete(item);
    }
  }, [group, leaderId, order]);

  return listRef;
}
