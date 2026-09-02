import { getSession } from "@/lib/auth";
import { hasAtLeastRole } from "@/lib/permissions";
import { StaffChat } from "@/components/layout/staff-chat";

/** Bottom-right staff room. ACTIVE OFFICER+ only — members never mount this. */
export async function StaffChatGate() {
  const session = await getSession();
  if (!session || session.user.status !== "ACTIVE") return null;
  if (!hasAtLeastRole(session.user.role, "OFFICER")) return null;
  return (
    <StaffChat
      selfId={session.user.id}
      selfName={session.user.albionName}
      selfRole={session.user.role}
    />
  );
}
