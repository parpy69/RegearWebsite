import Link from "next/link";
import { Shield } from "lucide-react";
import { env } from "@/lib/env";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-grid-fade opacity-70"
      />
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Link
            href="/"
            className="flex h-12 w-12 items-center justify-center rounded-md border border-primary/40 bg-gradient-to-br from-primary/25 to-primary/5 shadow-glow"
          >
            <Shield className="h-6 w-6 text-primary" strokeWidth={2.25} />
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-[0.2em] text-gradient-gold">
            {env.NEXT_PUBLIC_APP_NAME}
          </h1>
        </div>
        {children}
      </div>
    </div>
  );
}
