"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, MailCheck } from "lucide-react";

const INPUT_CLASS =
  "min-h-11 border border-[rgba(160,180,210,0.22)] bg-page/90 px-4 py-2 text-sm text-text-primary";
const PRIMARY_BUTTON =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 border border-accent bg-transparent uppercase tracking-[0.06em] px-5 py-3 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-page disabled:opacity-60";

function Card({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="glass-panel w-full max-w-md p-7 sm:p-9">
      <h1 className="font-display text-3xl font-medium leading-tight text-text-primary">{title}</h1>
      <p className="mt-2 text-sm text-text-muted">{intro}</p>
      <div className="mt-6">{children}</div>
    </div>
  );
}

function ErrorLine({ message }: { message: string | null }) {
  return (
    <div role="status" aria-live="polite">
      {message !== null && (
        <div className="border border-bleed/50 bg-bleed/12 px-4 py-2.5 text-xs text-bleed">{message}</div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------- */

export function ForgotPasswordForm() {
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ message: string; devLink?: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const body = (await response.json()) as { message?: string; devLink?: string; error?: string };
      if (!response.ok) {
        setError(body.error ?? "Could not send a reset link right now.");
        return;
      }
      setResult({ message: body.message ?? "Check your inbox.", devLink: body.devLink });
    } catch {
      setError("Network error. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Reset your password" intro="Enter the email you sign in with. We'll send a link that works once, for 1 hour.">
      {result !== null ? (
        <div className="space-y-4 text-sm">
          <p role="status" className="flex items-start gap-3 border border-pass/40 bg-pass/10 px-4 py-3 text-text-primary">
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-pass" aria-hidden="true" />
            <span>{result.message}</span>
          </p>
          {result.devLink !== undefined && (
            <p className="text-text-muted">
              Testing only (no email delivery on this server):{" "}
              <a href={result.devLink} className="break-all text-accent underline">
                open the reset link
              </a>
            </p>
          )}
          <Link href="/login" className="inline-block font-semibold text-accent hover:underline">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={emailId} className="text-xs font-medium text-text-primary">
              Email
            </label>
            <input
              id={emailId}
              type="email"
              required
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <ErrorLine message={error} />
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
            <span>{busy ? "Sending..." : "Send reset link"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <p className="text-center text-xs text-text-muted">
            No email arriving? Your organization&apos;s admin can make a reset link for you from the Members screen.
          </p>
        </form>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------------------------------- */

export function ResetPasswordForm({ token }: { token: string | null }) {
  const passwordId = useId();
  const confirmId = useId();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Could not update the password.");
        return;
      }
      setDone(true);
    } catch {
      setError("Network error. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  if (token === null) {
    return (
      <Card title="Reset your password" intro="This page needs the link from your reset email or from your admin.">
        <Link href="/forgot-password" className="font-semibold text-accent hover:underline">
          Ask for a reset link
        </Link>
      </Card>
    );
  }

  return (
    <Card
      title="Choose a new password"
      intro="Signing in with the new password ends every other session on this account."
    >
      {done ? (
        <div className="space-y-4 text-sm">
          <p role="status" className="flex items-start gap-3 border border-pass/40 bg-pass/10 px-4 py-3 text-text-primary">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-pass" aria-hidden="true" />
            <span>Password updated. Sign in with your new password.</span>
          </p>
          <Link href="/login" className="inline-block font-semibold text-accent hover:underline">
            Go to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={passwordId} className="text-xs font-medium text-text-primary">
              New password
            </label>
            <input
              id={passwordId}
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={INPUT_CLASS}
            />
            <span className="text-xs text-text-muted">
              Minimum 10 characters with uppercase, lowercase, number, and symbol.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={confirmId} className="text-xs font-medium text-text-primary">
              Type it again
            </label>
            <input
              id={confirmId}
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <ErrorLine message={error} />
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
            <span>{busy ? "Saving..." : "Save new password"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------------------------------- */

type VerifyState = { status: "working" } | { status: "done" } | { status: "error"; message: string };

export function VerifyEmailClient({ token }: { token: string | null }) {
  const [state, setState] = useState<VerifyState>(
    token === null ? { status: "error", message: "This page needs the link from your verification email." } : { status: "working" },
  );
  const started = useRef(false);

  useEffect(() => {
    if (token === null || started.current) {
      return;
    }
    started.current = true;
    const run = async () => {
      try {
        const response = await fetch("/api/auth/verify-email/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const body = (await response.json()) as { error?: string };
        setState(response.ok ? { status: "done" } : { status: "error", message: body.error ?? "Could not verify this address." });
      } catch {
        setState({ status: "error", message: "Network error. Reload the page to retry." });
      }
    };
    void run();
  }, [token]);

  return (
    <Card title="Confirm your email" intro="This confirms the address you signed up with.">
      <div role="status" className="space-y-4 text-sm">
        {state.status === "working" && <p className="text-text-muted">Confirming...</p>}
        {state.status === "done" && (
          <>
            <p className="flex items-start gap-3 border border-pass/40 bg-pass/10 px-4 py-3 text-text-primary">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-pass" aria-hidden="true" />
              <span>Email confirmed. You can now sign reports, record decisions and invite your team.</span>
            </p>
            <Link href="/dashboard" className="inline-block font-semibold text-accent hover:underline">
              Open your dashboard
            </Link>
          </>
        )}
        {state.status === "error" && (
          <>
            <p className="border border-bleed/50 bg-bleed/12 px-4 py-3 text-bleed">{state.message}</p>
            <Link href="/login" className="inline-block font-semibold text-accent hover:underline">
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </Card>
  );
}
