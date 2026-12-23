import type { UserRole } from "@prisma/client";
import type { IconName } from "@/components/ui/icon";
import { canViewCta } from "@/lib/cta-comp";
import { ROLES } from "@/lib/permissions";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Roles allowed to see this link. `undefined` = everyone (incl. signed-out). */
  roles?: UserRole[];
}

export const primaryNav: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: "dashboard",
    roles: ["MEMBER", "OFFICER", "ADMIN", "OWNER"],
  },
  {
    href: "/regear",
    label: "Regears",
    icon: "swords",
    roles: ["MEMBER", "OFFICER", "ADMIN", "OWNER"],
  },
  {
    href: "/overview",
    label: "Overview",
    icon: "clipboard",
    roles: ["MEMBER", "OFFICER", "ADMIN", "OWNER"],
  },
  {
    href: "/bracket",
    label: "Bracket",
    icon: "trophy",
    roles: ["MEMBER", "OFFICER", "ADMIN", "OWNER"],
  },
  {
    href: "/cta",
    label: "CTA",
    icon: "party",
    roles: ROLES.filter(canViewCta),
  },
];

export const officerNav: NavItem[] = [
  {
    href: "/officer",
    label: "Queue",
    icon: "package-check",
    // Admins get Inventory in this spot; the queue itself still works for them.
    roles: ["OFFICER"],
  },
  {
    href: "/officer/inventory",
    label: "Inventory",
    icon: "package-check",
    roles: ["ADMIN", "OWNER"],
  },
  {
    href: "/officer/tally",
    label: "Tally",
    icon: "bar-chart",
    roles: ["OFFICER", "ADMIN", "OWNER"],
  },
  {
    href: "/admin/requests",
    label: "Requests",
    icon: "user-check",
    roles: ["OFFICER", "ADMIN", "OWNER"],
  },
  {
    href: "/admin/users",
    label: "Users",
    icon: "users",
    roles: ["OFFICER", "ADMIN", "OWNER"],
  },
];
