import type { Metadata } from "next";
import { SignupFormClient } from "@/components/SignupFormClient";
import { AntigravityGridCanvas } from "@/components/AntigravityGridCanvas";

// Invitation links carry a token in the URL; never send it on as a referrer.
export const metadata: Metadata = { title: "Create an account — Blackstart", referrer: "no-referrer" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string | string[] }>;
}) {
  const { invite } = await searchParams;
  const inviteToken = typeof invite === "string" && invite.length > 0 ? invite : null;

  return (
    <main className="mx-auto grid min-h-[calc(100vh-76px)] max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-12">
      <div className="relative hidden min-h-[560px] flex-col justify-between overflow-hidden border border-[rgba(160,180,210,0.16)] bg-surface/50 p-10 lg:col-span-6 lg:flex">
        <AntigravityGridCanvas mode="hero" showControls={false} />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-b from-surface/90 via-surface/30 to-surface/90" />
        <div className="relative z-10 space-y-4">
          <span className="text-xs text-pass">
            RA 10173 · ERC LOSS GOVERNANCE · MULTI-TENANT RLS
          </span>
          <h2 className="font-display text-4xl font-medium leading-tight text-text-primary">
            Each Organization Gets Its Own Workspace.
          </h2>
          <p className="text-sm leading-relaxed text-text-muted">
            Create an organization and you become its admin. Everyone else joins through an
            invitation, with the role the admin gives them. Row-level security keeps each
            organization&apos;s records apart.
          </p>
        </div>

        <ul className="relative z-10 space-y-2.5 border-t border-[rgba(160,180,210,0.14)] pt-6 text-xs text-text-muted">
          <li>• Distribution utility founder: CEO Portfolio View</li>
          <li>• Electric cooperative founder: EC General Manager</li>
          <li>• Regulator founder: ERC Compliance Read-Only</li>
          <li>• Field Auditors and other roles: invited by an admin</li>
        </ul>
      </div>

      <div className="flex justify-center lg:col-span-6">
        <SignupFormClient inviteToken={inviteToken} />
      </div>
    </main>
  );
}
