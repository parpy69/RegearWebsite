import { redirect } from "next/navigation";

/**
 * `/` is a hard redirect to the personal dashboard. Middleware bounces
 * unauthenticated users to `/login` before we get here.
 */
export default function RootPage(): never {
  redirect("/dashboard");
}
