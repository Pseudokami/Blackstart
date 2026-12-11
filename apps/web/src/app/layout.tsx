import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { RbacProvider } from "@/lib/rbac";
import "./globals.css";

// Self-hosted at build time by next/font, so the CSP's font-src 'self' still holds.
// Atkinson Hyperlegible was designed by the Braille Institute for low-vision readers;
// Source Serif 4 is used for titles only; the mono is used only for figures and codes.
const display = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
});

const sans = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  variable: "--font-atkinson",
  display: "swap",
});

const mono = Atkinson_Hyperlegible_Mono({
  subsets: ["latin"],
  variable: "--font-atkinson-mono",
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
      <body className="min-h-screen bg-page text-text-primary antialiased">
        <RbacProvider>
          <AppShell>{children}</AppShell>
        </RbacProvider>
      </body>
    </html>
  );
}
