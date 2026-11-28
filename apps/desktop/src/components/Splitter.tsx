import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../state/store';

/** Panel size persisted in local settings, clamped to [min, max]. */
export function usePanelSize(key: string, initial: number, min: number, max: number) {
  const { db } = useApp();
  const [size, setSize] = useState(initial);
  const saved = useRef<number | null>(null);
  useEffect(() => {
    void db.settings.get<number>(`layout.${key}`, initial).then(v => setSize(Math.min(max, Math.max(min, v))));
  }, [db, key, initial, min, max]);
  const commit = useCallback(
    (v: number) => {
      const clamped = Math.min(max, Math.max(min, Math.round(v)));
      setSize(clamped);
      if (saved.current !== clamped) {
        saved.current = clamped;
        void db.settings.set(`layout.${key}`, clamped);
      }
    },
    [db, key, min, max],
  );
  return [size, commit, setSize] as const;
}

/**
 * Drag handle between two panels. `edge` tells which side the sized panel is
 * on (e.g. "left" for a sidebar on the left of the handle). Keyboard: arrows
 * resize by 16px, Home/End jump to the limits.
 */
export function Splitter({
  orientation,
  edge,
  size,
  min,
  max,
  onResize,
  label,
}: {
  orientation: 'vertical' | 'horizontal';
  edge: 'left' | 'right' | 'top' | 'bottom';
  size: number;
  min: number;
  max: number;
  onResize(size: number): void;
  label: string;
}) {
  const start = useRef<{ pos: number; size: number } | null>(null);
  const sign = edge === 'left' || edge === 'top' ? 1 : -1;
  const axis = orientation === 'vertical' ? 'clientX' : 'clientY';
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      className={`splitter splitter--${orientation}`}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { pos: e[axis], size };
      }}
      onPointerMove={e => {
        if (!start.current) return;
        onResize(start.current.size + sign * (e[axis] - start.current.pos));
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      onKeyDown={e => {
        const grow = orientation === 'vertical' ? (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (grow) {
          e.preventDefault();
          onResize(size + grow * sign * 16);
        } else if (e.key === 'Home') onResize(min);
        else if (e.key === 'End') onResize(max);
      }}
    />
  );
}
