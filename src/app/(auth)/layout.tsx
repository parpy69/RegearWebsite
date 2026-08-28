import Image from "next/image";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-stage relative isolate flex min-h-[calc(100dvh-4.25rem)] items-center justify-center overflow-hidden px-4 py-12 sm:py-16">
      {/* Atmosphere — gold wash + ember corners + soft grid */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="auth-glow-a absolute -left-1/4 top-[-10%] h-[70vmin] w-[70vmin] rounded-full bg-primary/20 blur-3xl" />
        <div className="auth-glow-b absolute -right-1/4 bottom-[-20%] h-[60vmin] w-[60vmin] rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute inset-0 bg-grid-fade opacity-40" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent" />
      </div>

      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link
            href="/"
            className="auth-logo-ring group relative inline-flex rounded-2xl p-1 transition-transform duration-500 hover:scale-[1.03]"
            aria-label="One Class home"
          >
            <span
              aria-hidden
              className="absolute inset-0 rounded-2xl bg-gradient-to-br from-primary/40 via-primary/10 to-transparent opacity-80 blur-md transition-opacity group-hover:opacity-100"
            />
            <Image
              src="/images/oc-logo-full.png"
              alt="One Class Death Regear"
              width={320}
              height={320}
              className="relative h-28 w-auto object-contain drop-shadow-[0_0_24px_hsl(var(--primary)/0.35)] sm:h-36"
              priority
            />
          </Link>
          <p className="mt-4 text-[0.65rem] font-semibold uppercase tracking-[0.35em] text-primary/80">
            ZVZ Death Regear
          </p>
        </div>

        <div className="auth-panel relative overflow-hidden rounded-xl border border-primary/25 bg-surface/70 p-[1px] shadow-glow backdrop-blur-md">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent"
          />
          <div className="rounded-[calc(0.75rem-1px)] bg-surface/90 p-6 sm:p-7">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
