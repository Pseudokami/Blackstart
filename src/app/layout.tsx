import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "BLACKSTART — Air-Gapped Grid Telemetry & EC Analytics",
  description:
    "Read-only power distribution telemetry, RA 10173 privacy-preserving metering ingestion, and multi-tenant RLS analytics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-obsidian text-text-primary antialiased">
        {children}
      </body>
    </html>
  );
}
