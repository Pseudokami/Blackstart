import type { Metadata } from "next";
import { VerifyEmailClient } from "@/components/AccountLinkForms";

export const metadata: Metadata = { title: "Confirm your email — Blackstart", referrer: "no-referrer" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="mx-auto flex min-h-[calc(100vh-76px)] max-w-7xl items-center justify-center px-5 py-12 sm:px-8">
      <VerifyEmailClient token={typeof token === "string" && token.length > 0 ? token : null} />
    </main>
  );
}
