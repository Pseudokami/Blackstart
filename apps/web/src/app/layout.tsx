import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { RbacProvider } from "@/lib/rbac";
import "./globals.css";

export const metadata: Metadata = {
  title: "Blackstart — Philippine Grid Resilience & Capital Governance DSS",
  description:
    "Executive B2B Decision Support System for performance-gated rural Electric Cooperative turnarounds, ERC DSL compliance, and Pax Silica macro stress modeling.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-obsidian text-text-primary antialiased">
        <RbacProvider>
          <AppShell>{children}</AppShell>
        </RbacProvider>
      </body>
    </html>
  );
}
