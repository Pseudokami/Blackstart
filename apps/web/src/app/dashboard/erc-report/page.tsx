import type { Metadata } from "next";
import { ErcReportClient } from "@/components/ErcReportClient";

export const metadata: Metadata = {
  title: "ERC System Loss Segregation Report — Blackstart",
};

export default function ErcReportPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
      <ErcReportClient />
    </main>
  );
}
