import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/dashboard" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="group ml-2 inline-flex items-center sm:ml-3"
      aria-label="One Class home"
    >
      <Image
        src="/images/oc-logo.png"
        alt="One Class Death Regear"
        width={280}
        height={64}
        className="h-12 w-auto object-contain sm:h-14"
        priority
      />
    </Link>
  );
}
