"use client";

import { useState } from "react";
import { MailWarning } from "lucide-react";
import { getCsrfHeaders } from "@/lib/csrf-client";

/** Shown until the signed-in founder confirms their email address. */
export function EmailVerificationBanner({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);

  async function resend(): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/auth/verify-email/resend", {
        method: "POST",
        headers: getCsrfHeaders({ "Content-Type": "application/json" }),
        body: "{}",
      });
      const body = (await response.json()) as {
        error?: string;
        emailed?: boolean;
        mailConfigured?: boolean;
        devLink?: string;
        status?: string;
      };
      if (!response.ok) {
        setMessage(body.error ?? "Could not send a link right now.");
      } else if (body.status === "already_verified") {
        window.location.reload();
      } else if (body.emailed === true) {
        setMessage(`Sent. Check ${email} for the link (it expires in 24 hours).`);
      } else if (body.devLink !== undefined) {
        setDevLink(body.devLink);
        setMessage("Email delivery isn't set up here, so the link is shown below (testing only).");
      } else {
        setMessage(
          "Email delivery isn't set up on this server yet. Ask the Blackstart operator to configure it.",
        );
      }
    } catch {
      setMessage("Network error. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="status" className="mb-6 border border-warn/45 bg-warn/10 px-5 py-4 text-sm text-text-primary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <MailWarning className="mt-0.5 h-4.5 w-4.5 shrink-0 text-warn" aria-hidden="true" />
          <p>
            <strong className="font-semibold">Confirm your email address.</strong> Until you do, you can
            look around but can&apos;t sign reports, record gate decisions, save scenarios or invite people.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void resend();
          }}
          className="border border-warn/60 px-4 py-2 text-sm font-semibold text-warn transition-colors hover:bg-warn hover:text-page disabled:opacity-60"
        >
          {busy ? "Sending..." : "Send me the link"}
        </button>
      </div>
      {message !== null && <p className="mt-3 text-text-muted">{message}</p>}
      {devLink !== null && (
        <a href={devLink} className="mt-2 block break-all text-accent underline">
          {devLink}
        </a>
      )}
    </div>
  );
}
