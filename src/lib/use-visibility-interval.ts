"use client";

import { useEffect, useRef } from "react";

/**
 * `setInterval` that only fires while the tab is visible, plus one catch-up
 * call when the tab comes back. Hidden tabs cost zero requests — that's what
 * lets Neon's compute scale to zero overnight.
 */
export function useVisibilityInterval(
  fn: () => void,
  ms: number,
  enabled = true,
): void {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return;
    let id: number | null = null;
    const start = () => {
      if (id === null) id = window.setInterval(() => fnRef.current(), ms);
    };
    const stop = () => {
      if (id !== null) window.clearInterval(id);
      id = null;
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        fnRef.current();
        start();
      } else {
        stop();
      }
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ms, enabled]);
}
