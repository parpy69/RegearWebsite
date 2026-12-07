"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

interface Change {
  userId: string;
  name: string;
  from: string | null;
  to: string | null;
}
interface Result {
  status: string;
  message: string;
  applied: boolean;
  changes: Change[];
  unmatched: number | null;
  multiple: string[];
}

/** Preview / apply the chest sheet sync. Officer+ only (enforced by the API). */
export function ChestSyncButtons() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(apply: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/officer/chests/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apply }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message ?? "Sync failed");
        return;
      }
      setResult(body.result as Result);
      if (apply) router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(false)}>
          {busy ? "Working…" : "Check sheet"}
        </Button>
        {result && !result.applied && result.status === "OK" && result.changes.length > 0 ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => void run(true)}>
            Apply {result.changes.length} change{result.changes.length === 1 ? "" : "s"}
          </Button>
        ) : null}
        {result && !result.applied && result.status === "OK" && result.changes.length === 0 ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => void run(true)}>
            Turn on auto-sync
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {result ? (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">{result.message}</p>
          {result.changes.length > 0 ? (
            <ul className="max-h-64 space-y-0.5 overflow-auto rounded border border-border p-2 text-xs">
              {result.changes.map((c) => (
                <li key={c.userId}>
                  <span className="font-medium">{c.name}</span>{" "}
                  <span className="text-muted-foreground">
                    {c.from ?? "none"} → {c.to ?? "none (chest removed)"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
