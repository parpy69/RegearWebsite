import type { UserRole } from "@prisma/client";
import type { IconName } from "@/components/ui/icon";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Roles allowed to see this link. `undefined` = everyone (incl. signed-out). */
  roles?: UserRole[];
}

export const primaryNav: NavItem[] = [
  { href: "/regear", label: "Regears", icon: "swords", roles: ["MEMBER", "OFFICER", "ADMIN"] },
];

export const officerNav: NavItem[] = [
  { href: "/officer", label: "Queue", icon: "package-check", roles: ["OFFICER", "ADMIN"] },
  { href: "/officer/overview", label: "Overview", icon: "dashboard", roles: ["OFFICER", "ADMIN"] },
  { href: "/officer/tally", label: "Tally", icon: "bar-chart", roles: ["OFFICER", "ADMIN"] },
  { href: "/admin/requests", label: "Requests", icon: "user-check", roles: ["ADMIN"] },
  { href: "/admin/users", label: "Users", icon: "users", roles: ["ADMIN"] },
];
