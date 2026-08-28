"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Unlock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  categorySlug: string;
  dateIso: string;
  isLocked: boolean;
  /** Compact toggle for the page header; banner variant for locked state. */
  variant?: "button" | "banner";
  className?: string;
}

/**
 * Officer/admin control to lock or unlock a daily regear thread.
 */
export function ThreadLockControl({
  categorySlug,
  dateIso,
  isLocked,
  variant = "button",
  className,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function toggle() {
    const res = await fetch("/api/regear/threads/lock", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categorySlug,
        date: dateIso,
        isLocked: !isLocked,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      window.alert(body?.error?.message ?? `Request failed (${res.status}).`);
      return;
    }
    startTransition(() => router.refresh());
  }

  if (variant === "banner") {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={toggle}
        disabled={pending}
        className={cn("shrink-0", className)}
      >
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Unlock className="h-3.5 w-3.5" />
        )}
        Unlock day
      </Button>
    );
  }

  return (
    <Button
      type="button"
      size="md"
      variant={isLocked ? "outline" : "ghost"}
      onClick={toggle}
      disabled={pending}
      className={className}
    >
      {pending ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isLocked ? (
        <Unlock className="h-4 w-4" />
      ) : (
        <Lock className="h-4 w-4" />
      )}
      {isLocked ? "Unlock day" : "Lock day"}
    </Button>
  );
}
