"use client";

import { useEffect, useState } from "react";

const QUERY = "(min-width: 768px)";

/** Tailwind `md` breakpoint. `null` until mounted (SSR has no viewport). */
export function useMinWidthMd(): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return matches;
}
