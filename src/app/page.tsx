import { redirect } from "next/navigation";

/**
 * `/` is a hard redirect straight to the regear category grid. Middleware
 * bounces unauthenticated users to `/login?next=/regear` before we get here.
 */
export default function RootPage(): never {
  redirect("/regear");
}
