import Link from "next/link";
import { Shield } from "lucide-react";
import { env } from "@/lib/env";

export function Brand({ href = "/regear" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2.5"
      aria-label={`${env.NEXT_PUBLIC_APP_NAME} home`}
    >
      <span className="relative flex h-9 w-9 items-center justify-center rounded-md border border-primary/40 bg-gradient-to-br from-primary/25 to-primary/5 shadow-glow">
        <Shield className="h-5 w-5 text-primary" strokeWidth={2.25} />
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-lg font-bold tracking-[0.2em] text-gradient-gold">
          {env.NEXT_PUBLIC_APP_NAME}
        </span>
        <span className="text-[0.6rem] uppercase tracking-[0.3em] text-muted-foreground">
          Death Regear
        </span>
      </span>
    </Link>
  );
}
