import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/dashboard" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="group ml-1 inline-flex shrink-0 items-center sm:ml-2"
      aria-label="One Class home"
    >
      <Image
        src="/images/oc-logo.png"
        alt="One Class Death Regear"
        width={154}
        height={160}
        className="h-11 w-auto object-contain object-left sm:h-12"
        priority
      />
    </Link>
  );
}
