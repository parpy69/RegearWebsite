import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/regear" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center"
      aria-label="One Class home"
    >
      <Image
        src="/images/oc-logo.png"
        alt="One Class Death Regear"
        width={220}
        height={48}
        className="h-10 w-auto object-contain"
        priority
      />
    </Link>
  );
}
