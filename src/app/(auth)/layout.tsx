import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4.25rem)] items-center justify-center overflow-hidden bg-background px-4 py-12 sm:py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-grid-fade opacity-70"
      />

      <div className="w-full max-w-md animate-fade-in">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="transition-transform duration-300 hover:scale-[1.02]">
            <Image
              src="/images/oc-logo-full.png"
              alt="One Class"
              width={320}
              height={320}
              className="pointer-events-none h-28 w-auto select-none object-contain sm:h-36"
              priority
              draggable={false}
            />
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-border bg-surface/90 p-6 sm:p-7">
          {children}
        </div>
      </div>
    </div>
  );
}
