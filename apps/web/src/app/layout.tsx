import type { Metadata } from "next";
import { Cormorant_Garamond, Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { RbacProvider } from "@/lib/rbac";
import "./globals.css";

// Self-hosted at build time by next/font, so the CSP's font-src 'self' still holds.
const display = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-cormorant",
  display: "swap",
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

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
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-obsidian text-text-primary antialiased">
        <RbacProvider>
          <AppShell>{children}</AppShell>
        </RbacProvider>
      </body>
    </html>
  );
}
