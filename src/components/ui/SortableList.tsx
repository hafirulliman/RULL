import { GripVertical } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A vertical list the user can reorder by dragging the grip on each row
 * (finger, mouse or pen), or with the arrow keys on a focused grip.
 * The list scrolls by itself while a row is dragged near the top or bottom
 * of the screen. `onReorder` gets the new order of ids once, on drop.
 */
export function SortableList<T extends { id: string }>({
  items,
  onReorder,
  renderItem,
  itemLabel,
  disabled,
  className,
}: {
  items: T[];
  onReorder: (ids: string[]) => void;
  renderItem: (item: T) => ReactNode;
  itemLabel: (item: T) => string;
  disabled?: boolean;
  className?: string;
}) {
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  type Drag = { id: string; from: number; dy: number; tops: number[]; heights: number[] };
  const [drag, setDrag] = useState<Drag | null>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());
  const start = useRef({ y: 0, scroll: 0 });
  const pointerY = useRef(0);
  const raf = useRef(0);

  // Follow the data (a save, a new category) whenever nothing is being dragged.
  useLayoutEffect(() => {
    if (!drag) setOrder(items.map((i) => i.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const byId = new Map(items.map((i) => [i.id, i]));
  const visible = order.filter((id) => byId.has(id));

  /** Where the dragged row would land, from its centre. */
  function targetIndex({ from, dy, tops, heights }: Drag) {
    const centre = tops[from]! + heights[from]! / 2 + dy;
    let to = 0;
    for (let i = 0; i < tops.length; i++) if (i !== from && centre > tops[i]! + heights[i]! / 2) to++;
    return to;
  }
  function offsetFor(index: number, { from, heights }: Drag, to: number) {
    const h = heights[from] ?? 0;
    if (from < to && index > from && index <= to) return -h;
    if (from > to && index >= to && index < from) return h;
    return 0;
  }

  function onPointerDown(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ids = visible;
    start.current = { y: e.clientY, scroll: window.scrollY };
    pointerY.current = e.clientY;
    setDrag({
      id,
      from: ids.indexOf(id),
      dy: 0,
      tops: ids.map((r) => (rows.current.get(r)?.getBoundingClientRect().top ?? 0) + window.scrollY),
      heights: ids.map((r) => rows.current.get(r)?.offsetHeight ?? 0),
    });
    navigator.vibrate?.(8);
    const tick = () => { // auto-scroll near the screen edges
      const y = pointerY.current, edge = 90, vh = window.innerHeight;
      const v = y < edge ? -(edge - y) / 6 : y > vh - edge - 60 ? (y - (vh - edge - 60)) / 6 : 0;
      if (v) window.scrollBy(0, v);
      setDrag((d) => (d ? { ...d, dy: pointerY.current - start.current.y + window.scrollY - start.current.scroll } : d));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }
  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    if (drag) pointerY.current = e.clientY;
  }
  function finish() {
    cancelAnimationFrame(raf.current);
    if (!drag) return;
    const to = targetIndex(drag);
    setDrag(null);
    if (to === drag.from) return;
    const next = [...visible];
    next.splice(to, 0, next.splice(drag.from, 1)[0]!);
    setOrder(next);
    onReorder(next);
  }
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (disabled || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = visible.indexOf(id), to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= visible.length) return;
    const next = [...visible];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    setOrder(next);
    onReorder(next);
    requestAnimationFrame(() => rows.current.get(id)?.querySelector<HTMLButtonElement>("[data-grip]")?.focus());
  }

  const to = drag ? targetIndex(drag) : -1;
  return (
    <div className={className} role="list">
      {visible.map((id, index) => {
        const item = byId.get(id)!;
        const dragging = drag?.id === id;
        const dy = drag ? (dragging ? drag.dy : offsetFor(index, drag, to)) : 0;
        return (
          <div
            key={id}
            role="listitem"
            ref={(el) => void (el ? rows.current.set(id, el) : rows.current.delete(id))}
            className={cn(
              "relative flex items-center rounded-2xl bg-card",
              dragging ? "z-10 shadow-pop" : drag && "transition-transform duration-150 ease-out",
            )}
            style={dy ? { transform: `translateY(${dy}px)` } : undefined}
          >
            <div className="min-w-0 flex-1">{renderItem(item)}</div>
            {!disabled && (
              <button
                type="button"
                data-grip
                aria-label={`Move ${itemLabel(item)}. Drag, or use the up and down arrow keys.`}
                className={cn(
                  "grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-muted hover:bg-surface",
                  dragging && "cursor-grabbing text-fg",
                )}
                onPointerDown={(e) => onPointerDown(e, id)}
                onPointerMove={onPointerMove}
                onPointerUp={finish}
                onPointerCancel={finish}
                onKeyDown={(e) => onKeyDown(e, id)}
              >
                <GripVertical className="size-5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
