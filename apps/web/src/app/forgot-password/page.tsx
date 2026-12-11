import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/AccountLinkForms";

export const metadata: Metadata = { title: "Reset password — Blackstart" };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-76px)] max-w-7xl items-center justify-center px-5 py-12 sm:px-8">
      <ForgotPasswordForm />
    </main>
  );
}
