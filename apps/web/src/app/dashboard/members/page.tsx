import type { Metadata } from "next";
import { MembersClient } from "@/components/MembersClient";

export const metadata: Metadata = { title: "Members — Blackstart" };

export default function MembersPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <MembersClient />
    </main>
  );
}
