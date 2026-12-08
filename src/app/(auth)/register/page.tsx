import type { Metadata } from "next";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create your account" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { usdot } = await searchParams;
  return <RegisterForm usdot={typeof usdot === "string" ? usdot.replace(/\D/g, "").slice(0, 8) : undefined} />;
}
