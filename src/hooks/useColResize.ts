import { useRef, useState, useCallback } from "react";

export interface ColSpec {
  init:  number;
  min:   number;
  flex?: boolean;
}

/** Live state during a column-reorder drag, exposed so the component can render a ghost + indicator */
export interface ColDragState {
  fromVisual: number;   // visual index being dragged
  toVisual:   number;   // insertion point (0 = before first col, n = after last)
  clientX:    number;   // current cursor position
  clientY:    number;
  live:       boolean;  // true once user moved > 5px
}

interface UseColResizeReturn {
  containerRef:  React.RefObject<HTMLDivElement | null>;
  gridTemplate:  string;
  order:         number[];   // order[visualIdx] = specIndex
  startResize:   (visualIdx: number, e: React.MouseEvent) => void;
  /**
   * Call this from onMouseDown on a column header.
   * @param onClickSort  - called on mouseup if user never dragged (quick tap = sort intent)
   */
  startReorder:  (visualIdx: number, e: React.MouseEvent, onClickSort?: () => void) => void;
  dragState:     ColDragState | null;
}

export function useColResize(specs: ColSpec[]): UseColResizeReturn {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [widths,    setWidths]    = useState<number[]>(() => specs.map(s => s.init));
  const [order,     setOrder]     = useState<number[]>(() => specs.map((_, i) => i));
  const [dragState, setDragState] = useState<ColDragState | null>(null);

  // Stable refs so callbacks always see latest state without re-creating
  const orderRef  = useRef(order);  orderRef.current  = order;
  const widthsRef = useRef(widths); widthsRef.current = widths;

  // Build CSS grid-template-columns from current order + widths
  const gridTemplate = order
    .map(si => {
      const s = specs[si];
      const w = widths[si];
      if (!s) return `${w ?? 100}px`;
      return s.flex
        ? `minmax(${Math.max(w, s.min)}px, 1fr)`
        : `${Math.max(w, s.min)}px`;
    })
    .join(" ");

  // ── Resize: drag right-edge handle ────────────────────────────────────────
  const startResize = useCallback((visualIdx: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const specIdx = orderRef.current[visualIdx];
    const startX  = e.clientX;
    const startW  = widthsRef.current[specIdx] ?? specs[specIdx]?.init ?? 100;

    const onMove = (mv: MouseEvent) => {
      const newW = Math.max(startW + mv.clientX - startX, specs[specIdx]?.min ?? 32);
      setWidths(prev => { const n = [...prev]; n[specIdx] = newW; return n; });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup",   onUp);
      document.body.style.cursor = document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup",   onUp);
  }, [specs]);

  // ── Reorder: drag column header to new position ────────────────────────────
  const startReorder = useCallback((
    visualIdx: number,
    e: React.MouseEvent,
    onClickSort?: () => void
  ) => {
    e.preventDefault(); // prevent text selection while dragging
    e.stopPropagation();

    const startX = e.clientX;
    let ds: ColDragState = {
      fromVisual: visualIdx, toVisual: visualIdx,
      clientX: e.clientX, clientY: e.clientY,
      live: false,
    };

    const getInsertIdx = (clientX: number): number => {
      const el = containerRef.current;
      if (!el) return visualIdx;
      const cells = Array.from(el.children) as HTMLElement[];
      let best = 0;
      for (let i = 0; i < cells.length; i++) {
        const r = cells[i].getBoundingClientRect();
        if (clientX >= r.left + r.width / 2) best = i + 1;
      }
      return Math.min(best, cells.length);
    };

    const onMove = (mv: MouseEvent) => {
      const moved = Math.abs(mv.clientX - startX) > 5;
      if (moved && !ds.live) {
        // Crossed threshold — now in drag mode
        ds = { ...ds, live: true };
        document.body.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
      }
      if (ds.live) {
        ds = {
          ...ds,
          toVisual: getInsertIdx(mv.clientX),
          clientX: mv.clientX,
          clientY: mv.clientY,
        };
        setDragState({ ...ds });
      }
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup",   onUp);
      document.body.style.cursor = document.body.style.userSelect = "";

      if (!ds.live) {
        // User just clicked — fire sort callback
        onClickSort?.();
      } else {
        // Apply reorder if position actually changed
        const { fromVisual, toVisual } = ds;
        if (toVisual !== fromVisual && toVisual !== fromVisual + 1) {
          setOrder(prev => {
            const next = [...prev];
            const [moved] = next.splice(fromVisual, 1);
            const adj = Math.max(0, toVisual > fromVisual ? toVisual - 1 : toVisual);
            next.splice(Math.min(adj, next.length), 0, moved);
            return next;
          });
        }
      }
      setDragState(null);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup",   onUp);
  }, []);

  return { containerRef, gridTemplate, order, startResize, startReorder, dragState };
}
