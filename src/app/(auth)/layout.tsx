import Image from "next/image";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-grid-fade opacity-70"
      />
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link href="/" className="inline-flex" aria-label="One Class home">
            <Image
              src="/images/oc-logo.png"
              alt="One Class Death Regear"
              width={280}
              height={64}
              className="h-14 w-auto object-contain sm:h-16"
              priority
            />
          </Link>
        </div>
        {children}
      </div>
    </div>
  );
}
