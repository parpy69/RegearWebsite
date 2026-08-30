"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";

export function SignOutButton({
  size = "sm",
  variant = "secondary",
  label = "Sign out",
}: {
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  label?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    start(() => {
      router.push("/");
      router.refresh();
    });
  }

  return (
    <Button variant={variant} size={size} onClick={signOut} loading={pending}>
      <LogOut className="h-4 w-4" />
      <span className="hidden xl:inline">{label}</span>
    </Button>
  );
}
