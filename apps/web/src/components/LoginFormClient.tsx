"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { useBlackstartRbac } from "@/lib/rbac";

export function LoginFormClient({ nextPath }: { nextPath: string }) {
  const headingId = useId();
  const emailId = useId();
  const passwordId = useId();
  const passwordConstraintId = useId();
  const toggleWarningId = useId();

  const { refreshSession } = useBlackstartRbac();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setErrorMessage(body.error ?? "Invalid corporate credentials.");
        return;
      }

      await refreshSession();
      window.location.assign(nextPath);
    } catch {
      setErrorMessage("Network error while authenticating. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleFillDemo(): void {
    setEmail("ceo@meralco-blackstart.ph");
    setPassword("Blackstart!2026");
    setErrorMessage(null);
  }

  return (
    <div className="glass-panel w-full max-w-md rounded-2xl p-7 sm:p-9">
      <div className="inline-flex items-center gap-2 rounded-full border border-emerald-stable/35 bg-emerald-stable/10 px-3 py-1 font-mono text-[11px] text-emerald-stable">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>HMAC-SHA256 HTTPONLY SESSION</span>
      </div>

      <h1 id={headingId} className="mt-4 text-2xl font-bold tracking-tight text-text-primary">
        Sign In to Blackstart
      </h1>
      <p className="mt-1.5 text-sm text-text-muted">
        Access executive liquidity stress simulations, feeder loss triage, and tranche gates.
      </p>

      <form
        method="POST"
        action="/api/auth/login"
        aria-labelledby={headingId}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="mt-7 space-y-5"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor={emailId} className="text-xs font-medium text-text-primary">
            Corporate Email <span aria-hidden="true">*</span>
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            required
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errorMessage !== null) setErrorMessage(null);
            }}
            aria-invalid={errorMessage !== null ? "true" : undefined}
            className="min-h-12 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2.5 text-sm text-text-primary"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor={passwordId} className="text-xs font-medium text-text-primary">
              Password <span aria-hidden="true">*</span>
            </label>
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-describedby={toggleWarningId}
              onClick={() => setShowPassword((prev) => !prev)}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-cyan-live hover:underline"
            >
              {showPassword ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{showPassword ? "Hide" : "Show"}</span>
            </button>
          </div>
          <span id={toggleWarningId} className="visually-hidden">
            Warning: this will display your password on the screen.
          </span>
          <input
            id={passwordId}
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            enterKeyHint="done"
            aria-describedby={passwordConstraintId}
            aria-invalid={errorMessage !== null ? "true" : undefined}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errorMessage !== null) setErrorMessage(null);
            }}
            className="min-h-12 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2.5 text-sm text-text-primary"
          />
          <span id={passwordConstraintId} className="text-[11px] text-text-muted">
            Rate-limited endpoint protected by scrypt verification and CSRF double-submit cookies.
          </span>
        </div>

        <div role="status" aria-live="polite">
          {errorMessage !== null && (
            <div className="rounded-xl border border-red-bleed/50 bg-red-bleed/12 px-4 py-2.5 text-xs text-red-bleed">
              {errorMessage}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-live px-5 py-3 text-sm font-semibold text-obsidian transition-colors hover:bg-cyan-live/90 disabled:opacity-60"
        >
          <span>{submitting ? "Verifying Credentials..." : "Sign In to Console"}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleFillDemo}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[rgba(148,163,184,0.22)] bg-surface/80 px-4 py-2.5 font-mono text-xs text-cyan-live transition-colors hover:border-cyan-live/45"
        >
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Fill Demo Executive Credentials</span>
        </button>
      </form>

      <p className="mt-6 border-t border-[rgba(148,163,184,0.12)] pt-5 text-center text-xs text-text-muted">
        Need tenant operator credentials?{" "}
        <Link href="/signup" className="font-semibold text-cyan-live hover:underline">
          Create an executive account
        </Link>
      </p>
    </div>
  );
}
