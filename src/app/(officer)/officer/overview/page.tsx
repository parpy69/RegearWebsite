import { redirect } from "next/navigation";

/** Old officer stats board — Overview is now the guild regear list. */
export default function OfficerOverviewRedirect() {
  redirect("/overview");
}
