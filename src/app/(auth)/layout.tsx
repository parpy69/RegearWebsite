import Image from "next/image";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4.25rem)] items-center justify-center overflow-hidden bg-background px-4 py-12 sm:py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-grid-fade opacity-70"
      />

      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link
            href="/"
            className="group relative inline-flex transition-transform duration-300 hover:scale-[1.02]"
            aria-label="One Class home"
          >
            <Image
              src="/images/oc-logo-full.png"
              alt="One Class Death Regear"
              width={320}
              height={320}
              className="h-28 w-auto object-contain sm:h-36"
              priority
            />
          </Link>
          <p className="mt-4 text-[0.65rem] font-semibold uppercase tracking-[0.35em] text-primary/80">
            ZVZ Death Regear
          </p>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-border bg-surface/90 p-6 sm:p-7">
          {children}
        </div>
      </div>
    </div>
  );
}
