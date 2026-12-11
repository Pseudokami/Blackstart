"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { ORGANIZATION_TYPES, founderRoleFor, homePathForRole, type OrganizationType } from "@/lib/access";
import { useBlackstartRbac, type BlackstartRole } from "@/lib/rbac";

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

interface InvitationPreview {
  email: string;
  role: BlackstartRole;
  organizationName: string;
  expiresAt: string;
}

type InvitationState =
  | { status: "none" }
  | { status: "loading" }
  | { status: "ready"; invitation: InvitationPreview }
  | { status: "error"; message: string };

const INPUT_CLASS =
  "min-h-11 border border-[rgba(160,180,210,0.22)] bg-page/90 px-4 py-2 text-sm text-text-primary";

export function SignupFormClient({ inviteToken }: { inviteToken: string | null }) {
  const headingId = useId();
  const fullNameId = useId();
  const emailId = useId();
  const orgId = useId();
  const orgTypeId = useId();
  const passwordId = useId();
  const passwordHelpId = useId();
  const toggleWarningId = useId();

  const { refreshSession } = useBlackstartRbac();

  const [invitation, setInvitation] = useState<InvitationState>(
    inviteToken === null ? { status: "none" } : { status: "loading" },
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [organizationType, setOrganizationType] = useState<OrganizationType>("ec_partner");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(password);
  const isInvite = inviteToken !== null;

  useEffect(() => {
    if (inviteToken === null) {
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/auth/invitation?token=${encodeURIComponent(inviteToken)}`, {
          cache: "no-store",
        });
        const body = (await response.json()) as { invitation?: InvitationPreview; error?: string };
        if (!active) return;
        if (response.ok && body.invitation !== undefined) {
          setInvitation({ status: "ready", invitation: body.invitation });
        } else {
          setInvitation({ status: "error", message: body.error ?? "This invitation link is not valid." });
        }
      } catch {
        if (active) setInvitation({ status: "error", message: "Could not check the invitation. Please retry." });
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [inviteToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);

    const payload = isInvite
      ? { inviteToken, fullName: fullName.trim(), password }
      : {
          fullName: fullName.trim(),
          email: email.trim(),
          organizationName: organizationName.trim(),
          organizationType,
          password,
        };

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as { error?: string; user?: { role: BlackstartRole } };
      if (!response.ok || body.user === undefined) {
        setErrorMessage(body.error ?? "Unable to create the account.");
        return;
      }

      await refreshSession();
      window.location.assign(homePathForRole(body.user.role));
    } catch {
      setErrorMessage("Network error during registration. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isInvite && invitation.status !== "ready") {
    return (
      <div className="glass-panel w-full max-w-lg p-7 sm:p-9">
        <h1 className="font-display text-3xl font-medium leading-tight text-text-primary">Join your organization</h1>
        <p role="status" className="mt-4 text-sm text-text-muted">
          {invitation.status === "error" ? invitation.message : "Checking your invitation..."}
        </p>
        {invitation.status === "error" && (
          <p className="mt-6 text-sm">
            <Link href="/login" className="font-semibold text-accent hover:underline">
              Go to sign in
            </Link>
          </p>
        )}
      </div>
    );
  }

  const invited = invitation.status === "ready" ? invitation.invitation : null;

  return (
    <div className="glass-panel w-full max-w-lg p-7 sm:p-9">
      <div className="inline-flex items-center gap-2 border border-accent/35 bg-accent/10 px-3 py-1 text-xs text-accent">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{invited !== null ? "INVITATION" : "NEW ORGANIZATION"}</span>
      </div>

      <h1 id={headingId} className="mt-4 font-display text-3xl font-medium leading-tight text-text-primary">
        {invited !== null ? `Join ${invited.organizationName}` : "Create your organization"}
      </h1>
      <p className="mt-1.5 text-sm text-text-muted">
        {invited !== null
          ? `You were invited as ${invited.role}. Your admin chose this role; they can change it later.`
          : "You'll be this organization's admin. Invite your team from the Members screen once you're in."}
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
            className={INPUT_CLASS}
          />
        </div>

        {invited !== null ? (
          <div className="grid gap-1 border border-[rgba(160,180,210,0.16)] bg-page/60 px-4 py-3 text-sm">
            <span className="text-xs text-text-muted">Email</span>
            <span className="text-text-primary">{invited.email}</span>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={emailId} className="text-xs font-medium text-text-primary">
                Work Email <span aria-hidden="true">*</span>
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
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={orgId} className="text-xs font-medium text-text-primary">
                Organization Name <span aria-hidden="true">*</span>
              </label>
              <input
                id={orgId}
                name="organizationName"
                type="text"
                required
                minLength={2}
                maxLength={120}
                autoComplete="organization"
                enterKeyHint="next"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={orgTypeId} className="text-xs font-medium text-text-primary">
                Kind of Organization <span aria-hidden="true">*</span>
              </label>
              <select
                id={orgTypeId}
                name="organizationType"
                value={organizationType}
                onChange={(e) => setOrganizationType(e.target.value as OrganizationType)}
                className={INPUT_CLASS}
              >
                {ORGANIZATION_TYPES.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
              <span className="text-xs text-text-muted">
                Your role will be <strong className="text-text-primary">{founderRoleFor(organizationType)}</strong>,
                plus admin rights.
              </span>
            </div>
          </>
        )}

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
              className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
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
            className={INPUT_CLASS}
          />

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="grid flex-1 grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((step) => (
                <span
                  key={step}
                  className={`h-1.5  ${
                    strength.score >= step
                      ? strength.score >= 4
                        ? "bg-pass"
                        : "bg-accent"
                      : "bg-[rgba(160,180,210,0.18)]"
                  }`}
                />
              ))}
            </div>
            <span className="text-xs text-text-muted">{strength.label}</span>
          </div>

          <span id={passwordHelpId} className="text-xs text-text-muted">
            Minimum 10 characters with uppercase, lowercase, number, and symbol.
          </span>
        </div>

        <div role="status" aria-live="polite">
          {errorMessage !== null && (
            <div className="border border-bleed/50 bg-bleed/12 px-4 py-2.5 text-xs text-bleed">
              {errorMessage}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 border border-accent bg-transparent uppercase tracking-[0.06em] px-5 py-3 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-page disabled:opacity-60"
        >
          <span>
            {submitting
              ? "Creating account..."
              : invited !== null
                ? "Accept invitation"
                : "Create organization"}
          </span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      <p className="mt-6 border-t border-[rgba(160,180,210,0.12)] pt-5 text-center text-xs text-text-muted">
        {invited !== null
          ? "Joining an organization needs an invitation from its admin. "
          : "Joining an existing organization? Ask its admin for an invitation link. "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Sign in instead
        </Link>
      </p>
    </div>
  );
}
