import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Register" };
export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return <RegisterForm />;
}
