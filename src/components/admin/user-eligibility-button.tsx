"use client";

import { useState } from "react";
import { EligibilityEditor } from "@/components/admin/eligibility-editor";

/**
 * Admin-only: per-player regear eligibility (tier ceiling / per-item tiers),
 * on top of whatever the player's roles already allow. Opens inline under
 * the player's role chips.
 */
export function UserEligibilityButton({
  userId,
  albionName,
}: {
  userId: string;
  albionName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-[0.7rem] font-semibold uppercase tracking-wider text-muted-foreground underline-offset-2 transition hover:text-primary hover:underline"
      >
        {open ? "Hide regear eligibility" : "Regear eligibility"}
      </button>
      {open ? (
        <div className="mt-2">
          <EligibilityEditor scope={{ userId }} subject={albionName} />
        </div>
      ) : null}
    </div>
  );
}
