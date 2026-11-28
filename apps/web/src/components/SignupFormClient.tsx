"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { BLACKSTART_ROLES, useBlackstartRbac, type BlackstartRole } from "@/lib/rbac";

function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
} {
  let score = 0;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  const labels = ["Weak", "Fair", "Good", "Strong", "Hardened"] as const;
  return { score, label: labels[score] ?? "Weak" };
}

export function SignupFormClient() {
  const headingId = useId();
  const fullNameId = useId();
  const emailId = useId();
  const orgId = useId();
  const roleId = useId();
  const passwordId = useId();
  const passwordHelpId = useId();
  const toggleWarningId = useId();

  const { refreshSession } = useBlackstartRbac();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [organizationName, setOrganizationName] = useState("Manila Electric Company (DU)");
  const [role, setRole] = useState<BlackstartRole>("CEO Portfolio View");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(password);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          organizationName: organizationName.trim(),
          role,
          password,
        }),
      });

      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setErrorMessage(body.error ?? "Unable to create executive account.");
        return;
      }

      await refreshSession();
      window.location.assign("/dashboard/macro-shield");
    } catch {
      setErrorMessage("Network error during registration. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="glass-panel w-full max-w-lg rounded-2xl p-7 sm:p-9">
      <div className="inline-flex items-center gap-2 rounded-full border border-cyan-live/35 bg-cyan-live/10 px-3 py-1 font-mono text-[11px] text-cyan-live">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>SCRYPT + MULTI-TENANT RLS PROVISIONING</span>
      </div>

      <h1 id={headingId} className="mt-4 text-2xl font-bold tracking-tight text-text-primary">
        Create Blackstart Operator Account
      </h1>
      <p className="mt-1.5 text-sm text-text-muted">
        Provision scoped access for Distribution Utility executives, EC managers, or ERC auditors.
      </p>

      <form
        method="POST"
        action="/api/auth/signup"
        aria-labelledby={headingId}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="mt-6 space-y-4"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fullNameId} className="text-xs font-medium text-text-primary">
            Full Name <span aria-hidden="true">*</span>
          </label>
          <input
            id={fullNameId}
            name="fullName"
            type="text"
            required
            autoComplete="name"
            maxLength={120}
            enterKeyHint="next"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="min-h-11 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2 text-sm text-text-primary"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={emailId} className="text-xs font-medium text-text-primary">
              Corporate Email <span aria-hidden="true">*</span>
            </label>
            <input
              id={emailId}
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2 text-sm text-text-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={orgId} className="text-xs font-medium text-text-primary">
              Utility / EC Organization <span aria-hidden="true">*</span>
            </label>
            <input
              id={orgId}
              name="organizationName"
              type="text"
              required
              autoComplete="organization"
              enterKeyHint="next"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="min-h-11 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2 text-sm text-text-primary"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={roleId} className="text-xs font-medium text-text-primary">
            Governance Role Scope <span aria-hidden="true">*</span>
          </label>
          <select
            id={roleId}
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value as BlackstartRole)}
            className="min-h-11 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2 text-sm text-text-primary"
          >
            {BLACKSTART_ROLES.map((item) => (
              <option key={item.role} value={item.role}>
                {item.role} — {item.badge}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor={passwordId} className="text-xs font-medium text-text-primary">
              Hardened Password <span aria-hidden="true">*</span>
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
            minLength={10}
            autoComplete="new-password"
            enterKeyHint="done"
            aria-describedby={passwordHelpId}
            aria-invalid={errorMessage !== null ? "true" : undefined}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errorMessage !== null) setErrorMessage(null);
            }}
            className="min-h-11 rounded-xl border border-[rgba(148,163,184,0.22)] bg-obsidian/90 px-4 py-2 text-sm text-text-primary"
          />

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="grid flex-1 grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 rounded-full ${
                    strength.score >= step
                      ? strength.score >= 4
                        ? "bg-emerald-stable"
                        : "bg-cyan-live"
                      : "bg-[rgba(148,163,184,0.18)]"
                  }`}
                />
              ))}
            </div>
            <span className="font-mono text-[11px] text-text-muted">{strength.label}</span>
          </div>

          <span id={passwordHelpId} className="text-[11px] text-text-muted">
            Minimum 10 characters with uppercase, lowercase, number, and symbol.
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
          <span>{submitting ? "Provisioning Account..." : "Create Account & Launch"}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <p className="mt-6 border-t border-[rgba(148,163,184,0.12)] pt-5 text-center text-xs text-text-muted">
        Already provisioned?{" "}
        <Link href="/login" className="font-semibold text-cyan-live hover:underline">
          Sign in to your workspace
        </Link>
      </p>
    </div>
  );
}
