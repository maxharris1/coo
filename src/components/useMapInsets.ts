"use client";

import { useEffect, useRef, useState } from "react";

/** Room above a pin's point: the 40 px pin and its label, plus a margin. */
export const PIN_ROOM_PX = 52;

/**
 * How far a tracker's card overlaps the bottom of its map: the map's
 * `margin-bottom: -28px` in Tracker.module.css and JobTracker.module.css. The
 * map ends there whatever the card's height, so this, not the card's height,
 * is what the card covers.
 */
export const CARD_OVERLAP_PX = 28;

export type MapInsets = { top: number; bottom: number };
type Box = { offsetTop: number; offsetHeight: number };

/**
 * How much of the map the screen's chrome covers: the header's bottom edge
 * plus room for a pin under it, and the card's fixed overlap.
 */
export function insetsOf(header: Box | null, fallback: MapInsets): MapInsets {
  const measured = header && header.offsetHeight > 0;
  return {
    top: measured
      ? Math.round(header.offsetTop + header.offsetHeight + PIN_ROOM_PX)
      : fallback.top,
    bottom: fallback.bottom,
  };
}

/**
 * A tracker map's insets. The header floats over the top of the map, so the
 * top inset is measured, and kept current as the header resizes, so the
 * camera, the bird, the pins and the clouds stay clear of it; until the first
 * measurement it is `initial.top`. The card only overlaps the map's bottom
 * edge, so the bottom inset is that overlap, `initial.bottom`, as given.
 */
export function useMapInsets(initial: MapInsets) {
  const headerRef = useRef<HTMLElement>(null);
  const [top, setTop] = useState(initial.top);
  const { top: fallbackTop, bottom } = initial;

  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setTop(insetsOf(header, { top: fallbackTop, bottom }).top);
    });
    observer.observe(header);
    return () => observer.disconnect();
  }, [fallbackTop, bottom]);

  return { headerRef, insets: { top, bottom } };
}
