'use client';

import { useEffect, useState } from 'react';

/** Where the chart draws its months, relative to the wrapper (px). */
export interface PlotBox {
  top: number;
  height: number;
  /** Start of the first month band (after the y-axis) and the width of all bands together. */
  start: number;
  width: number;
}

/** The ProgressChart's fixed plot margins: a 48 px y-axis at the start and 16 px at the end (packages/ui). */
const Y_AXIS = 48;
const END_MARGIN = 16;

function measure(wrapper: HTMLElement): PlotBox | null {
  const plot = wrapper.querySelector<HTMLElement>('[role="img"]');
  if (!plot) return null;
  const outer = wrapper.getBoundingClientRect();
  const inner = plot.getBoundingClientRect();
  const width = inner.width - Y_AXIS - END_MARGIN;
  if (width <= 0 || inner.height <= 0) return null;
  // The band runs down through the month axis under the plot (the selector is part of the column).
  const axis = wrapper.querySelector<HTMLElement>('[data-testid="month-axis"]');
  const bottom = Math.max(inner.bottom, axis?.getBoundingClientRect().bottom ?? 0);
  return {
    top: inner.top - outer.top,
    height: bottom - inner.top,
    start: inner.left - outer.left + Y_AXIS,
    width,
  };
}

const same = (a: PlotBox | null, b: PlotBox | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.top === b.top &&
    a.height === b.height &&
    a.start === b.start &&
    a.width === b.width);

/**
 * Measures the chart's plot so the month axis and the selected-month band line up with the chart's own month bands.
 * Null while the chart shows as a table, before layout, or where nothing is laid out (tests): the axis then spans the row.
 */
export function usePlotBox<T extends HTMLElement>() {
  // A callback ref (state): the wrapper mounts only once the live figures have loaded.
  const [wrapper, ref] = useState<T | null>(null);
  const [box, setBox] = useState<PlotBox | null>(null);
  useEffect(() => {
    if (!wrapper) return undefined;
    let frame = 0;
    const apply = () => {
      frame = 0;
      setBox((prev) => {
        const next = measure(wrapper);
        return same(prev, next) ? prev : next;
      });
    };
    // At most one measure per frame: recharts mutates its SVG on every animation frame.
    const update = () => {
      if (frame === 0) frame = requestAnimationFrame(apply);
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(wrapper);
    // The Chart | Table toggle swaps the plot without resizing the wrapper.
    const mutations = new MutationObserver(update);
    mutations.observe(wrapper, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutations.disconnect();
    };
  }, [wrapper]);
  return [ref, box] as const;
}
