import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

const DRAG_BLOCKED_SELECTOR =
  'button,input,textarea,select,a,label,[role="slider"],[data-no-drag],.liquid-glass-scroll';

interface DragOffset {
  x: number;
  y: number;
}

/**
 * Freely draggable panel offsets, clamped so the panel NEVER leaves the
 * viewport during dragging. All bounds are measured live from
 * `getBoundingClientRect()` and `window.innerWidth/Height` — no hardcoded
 * distances. Dragging starts only from non-interactive, non-scrollable parts
 * of the panel, so buttons, sliders and inner scrolling keep working.
 */
export function useDraggablePanel(active: boolean) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const offsetRef = useRef<DragOffset>({x: 0, y: 0});
  const pointerIdRef = useRef<number | null>(null);
  const startRef = useRef({px: 0, py: 0, ox: 0, oy: 0});
  const [offset, setOffset] = useState<DragOffset>({x: 0, y: 0});
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (active) return;
    offsetRef.current = {x: 0, y: 0};
    setOffset({x: 0, y: 0});
    setDragging(false);
    pointerIdRef.current = null;
  }, [active]);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest(DRAG_BLOCKED_SELECTOR)) return;
    pointerIdRef.current = e.pointerId;
    startRef.current = {
      px: e.clientX,
      py: e.clientY,
      ox: offsetRef.current.x,
      oy: offsetRef.current.y,
    };
    setDragging(true);
  }, []);

  useEffect(() => {
    if (!dragging) return;

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerIdRef.current) return;
      const el = wrapperRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cur = offsetRef.current;
      const baseLeft = rect.left - cur.x;
      const baseTop = rect.top - cur.y;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let nx = startRef.current.ox + (e.clientX - startRef.current.px);
      let ny = startRef.current.oy + (e.clientY - startRef.current.py);

      const minX = -baseLeft;
      const maxX = vw - baseLeft - rect.width;
      const minY = -baseTop;
      const maxY = vh - baseTop - rect.height;

      nx = maxX >= minX ? Math.min(Math.max(nx, minX), maxX) : (minX + maxX) / 2;
      ny = maxY >= minY ? Math.min(Math.max(ny, minY), maxY) : (minY + maxY) / 2;

      offsetRef.current = {x: nx, y: ny};
      setOffset({x: nx, y: ny});
    };

    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerIdRef.current) return;
      pointerIdRef.current = null;
      setDragging(false);
    };

    window.addEventListener('pointermove', move, {passive: true});
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [dragging]);

  const dragStyle = {
    transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
    touchAction: 'manipulation' as const,
  };

  return {wrapperRef, dragOffset: offset, dragging, dragHandlers: {onPointerDown}, dragStyle};
}
