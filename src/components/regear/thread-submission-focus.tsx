"use client";

import { useEffect } from "react";

const HIGHLIGHT_MS = 8000;
/** Re-centre after the page settles (images / badges can shift the layout). */
const RECENTRE_AT_MS = [500, 1400];
const FOCUS_ATTR = "data-submission-focus";

/**
 * On thread load, if URL has `#sub-<id>`, scroll that card into view and flash
 * a highlight so officers know which submission they just edited.
 */
export function ThreadSubmissionFocus() {
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash.startsWith("sub-")) return;

    let attempts = 0;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer = 0;
    const recentreTimers: number[] = [];

    const tryFocus = () => {
      const el = document.getElementById(hash);
      if (!el) {
        if (attempts++ < 20) {
          pollTimer = window.setTimeout(tryFocus, 50);
        }
        return;
      }

      document
        .querySelectorAll(`[${FOCUS_ATTR}]`)
        .forEach((node) => node.removeAttribute(FOCUS_ATTR));

      el.setAttribute(FOCUS_ATTR, "");
      el.scrollIntoView({ behavior: "smooth", block: "center" });

      for (const ms of RECENTRE_AT_MS) {
        recentreTimers.push(
          window.setTimeout(
            () => el.scrollIntoView({ behavior: "auto", block: "center" }),
            ms,
          ),
        );
      }

      clearTimer = setTimeout(() => {
        el.removeAttribute(FOCUS_ATTR);
      }, HIGHLIGHT_MS);
    };

    pollTimer = window.setTimeout(tryFocus, 60);

    return () => {
      window.clearTimeout(pollTimer);
      recentreTimers.forEach((t) => window.clearTimeout(t));
      if (clearTimer) clearTimeout(clearTimer);
    };
  }, []);

  return null;
}
