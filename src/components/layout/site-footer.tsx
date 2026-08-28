import { env } from "@/lib/env";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border/70 bg-background/60">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
        <p>
          &copy; {new Date().getFullYear()} {env.NEXT_PUBLIC_APP_NAME}. Fan project — not affiliated with Sandbox Interactive.
        </p>
        <p className="tracking-widest uppercase text-[0.65rem] text-muted-foreground/70">
          For the guild.
        </p>
      </div>
    </footer>
  );
}
