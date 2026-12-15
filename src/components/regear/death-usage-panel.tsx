import type { DeathUsage } from "@/lib/death-usage";

function Stat({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-surface/50 px-2 py-2 text-center">
      <div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div
        className={
          "mt-0.5 font-mono text-lg tabular-nums " +
          (emphasis ? "text-primary" : "text-foreground")
        }
      >
        {value}
      </div>
    </div>
  );
}

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** Admin-only: requests per role and OC Break per role. */
export function DeathUsagePanel({ data }: { data: DeathUsage }) {
  if (data.totalRequests === 0) {
    return (
      <div className="surface-panel border border-dashed border-border/70 p-8 text-center text-sm text-muted-foreground">
        No death requests in this range.
      </div>
    );
  }

  const byRequests = data.roles;
  const byOc = [...data.roles].sort(
    (a, b) => b.ocBreak - a.ocBreak || a.role.localeCompare(b.role),
  );
  const topReq = byRequests[0]?.requests || 1;
  const topOc = byOc[0]?.ocBreak || 1;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        <Stat label="Requests" value={data.totalRequests.toLocaleString()} />
        <Stat
          label="With OC Break"
          value={data.totalOcBreak.toLocaleString()}
          emphasis
        />
        <Stat
          label="OC Break rate"
          value={`${pct(data.totalOcBreak, data.totalRequests)}%`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="surface-panel border border-border/70 p-4">
          <h2 className="font-display text-base font-semibold tracking-wide text-foreground">
            Most requests by role
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Every submitted death request. Gucci Return is not included.
          </p>
          <ul className="space-y-2.5">
            {byRequests.map((r) => (
              <li
                key={r.role}
                className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-sm"
              >
                <span className="truncate text-foreground">{r.role}</span>
                <div className="h-2.5 rounded-full bg-border/40">
                  <div
                    className="h-2.5 rounded-full bg-sky-200 dark:bg-sky-400/40"
                    style={{ width: `${Math.max(2, (r.requests / topReq) * 100)}%` }}
                  />
                </div>
                <span className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                  {r.requests.toLocaleString()}
                  {r.rejected > 0 && (
                    <span className="ml-1.5 text-[0.65rem] text-rose-700/80 dark:text-rose-300/80">
                      {r.rejected} rej.
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="surface-panel border border-border/70 p-4">
          <h2 className="font-display text-base font-semibold tracking-wide text-foreground">
            OC Break by role
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Requests with an OC Break video · share of that role’s requests.
          </p>
          <ul className="space-y-2.5">
            {byOc.map((r) => (
              <li
                key={r.role}
                className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-sm"
              >
                <span className="truncate text-foreground">{r.role}</span>
                <div className="h-2.5 rounded-full bg-border/40">
                  <div
                    className="h-2.5 rounded-full bg-orange-200 dark:bg-orange-400/40"
                    style={{
                      width: `${r.ocBreak > 0 ? Math.max(2, (r.ocBreak / topOc) * 100) : 0}%`,
                    }}
                  />
                </div>
                <span className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                  {r.ocBreak.toLocaleString()}
                  <span className="ml-1.5 text-[0.65rem]">
                    {pct(r.ocBreak, r.requests)}%
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
