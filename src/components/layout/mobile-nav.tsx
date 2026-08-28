"use client";

import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/lib/nav";
import { NavLink } from "./nav-link";
import { cn } from "@/lib/utils";

export function MobileNav({
  primary,
  officer,
}: {
  primary: NavItem[];
  officer: NavItem[];
}) {
  const [open, setOpen] = useState(false);
  const allHrefs = [...primary, ...officer].map((n) => n.href);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label="Toggle menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-surface text-foreground hover:bg-surface-raised"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      <div
        className={cn(
          "fixed inset-x-0 top-[4.25rem] z-40 origin-top border-b border-border bg-background/95 backdrop-blur transition-all",
          open ? "opacity-100 translate-y-0" : "pointer-events-none -translate-y-2 opacity-0",
        )}
      >
        <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4">
          {primary.map((item) => (
            <NavLink
              key={item.href}
              {...item}
              siblings={allHrefs}
              onClick={() => setOpen(false)}
            />
          ))}
          {officer.length > 0 ? (
            <>
              <div className="mt-3 px-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-primary/70">
                Officer
              </div>
              {officer.map((item) => (
                <NavLink
                  key={item.href}
                  {...item}
                  siblings={allHrefs}
                  onClick={() => setOpen(false)}
                />
              ))}
            </>
          ) : null}
        </nav>
      </div>
    </div>
  );
}
