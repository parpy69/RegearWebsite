"use client";

import {
  BarChart3,
  ClipboardList,
  Home,
  LayoutDashboard,
  PackageCheck,
  Send,
  ShieldCheck,
  Swords,
  Trophy,
  UserCheck,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

// Registry lets us pass icons as plain strings across the server/client
// boundary (React can't serialize forwardRef components as props).
const registry = {
  home: Home,
  send: Send,
  clipboard: ClipboardList,
  "package-check": PackageCheck,
  "bar-chart": BarChart3,
  dashboard: LayoutDashboard,
  users: Users,
  "user-check": UserCheck,
  "shield-check": ShieldCheck,
  swords: Swords,
  trophy: Trophy,
  party: UsersRound,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof registry;

export function Icon({
  name,
  className,
}: {
  name: IconName;
  className?: string;
}) {
  const C = registry[name];
  return <C className={cn("h-4 w-4", className)} aria-hidden />;
}
