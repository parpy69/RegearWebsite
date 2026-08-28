"use client";

import { useEffect, useRef } from "react";

/**
 * One-shot cookie refresh after mount. Covers the case where an admin
 * approved / promoted the user while this tab was still open with a JWT
 * minted at register time.
 */
export function SessionSync({ enabled }: { enabled: boolean }) {
  const ran = useRef(false);

  useEffect(() => {
    if (!enabled || ran.current) return;
    ran.current = true;
    void fetch("/api/auth/refresh-session", {
      method: "POST",
      credentials: "same-origin",
    }).catch(() => {
      // Best-effort — pages already read status/role from the DB.
    });
  }, [enabled]);

  return null;
}
