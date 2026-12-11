"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Copy, KeyRound, MailPlus, ShieldCheck, UserX, UserCheck } from "lucide-react";
import { getCsrfHeaders } from "@/lib/csrf-client";
import { formatManilaTimestamp } from "@/lib/ph-format";
import { BLACKSTART_ROLES, type BlackstartRole } from "@/lib/rbac";

interface Member {
  id: string;
  fullName: string;
  email: string;
  role: BlackstartRole;
  isOrgAdmin: boolean;
  emailVerified: boolean;
  active: boolean;
  createdAt: string;
}

interface Invitation {
  id: string;
  email: string;
  role: BlackstartRole;
  createdAt: string;
  expiresAt: string;
  status: "pending" | "accepted" | "revoked" | "expired";
}

interface MembersResponse {
  organizationName: string;
  currentUserId: string;
  mailConfigured: boolean;
  members: Member[];
  invitations: Invitation[];
}

type Notice = { tone: "ok" | "error"; text: string } | null;

/** A link the admin must pass on themselves (invite or password reset). */
interface SharedLink {
  label: string;
  url: string;
  detail: string;
}

const INPUT_CLASS =
  "min-h-11 border border-[rgba(160,180,210,0.22)] bg-page/90 px-3 py-2 text-sm text-text-primary";

function errorText(body: unknown, fallback: string): string {
  return typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
    ? body.error
    : fallback;
}

const STATUS_STYLE: Record<Invitation["status"], string> = {
  pending: "border-steel/40 text-steel",
  accepted: "border-pass/40 text-pass",
  revoked: "border-[rgba(160,180,210,0.3)] text-text-muted",
  expired: "border-warn/40 text-warn",
};

export function MembersClient() {
  const headingId = useId();
  const emailId = useId();
  const roleId = useId();

  const [data, setData] = useState<MembersResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [sharedLink, setSharedLink] = useState<SharedLink | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<BlackstartRole>("Field Auditor");
  const [inviting, setInviting] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/members", { cache: "no-store" });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError(errorText(body, "Could not load members."));
        return;
      }
      setData(body as MembersResponse);
      setLoadError(null);
    } catch {
      setLoadError("Network error while loading members.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function send(
    url: string,
    method: "POST" | "PATCH",
    payload: unknown,
  ): Promise<{ ok: boolean; body: unknown }> {
    const res = await fetch(url, {
      method,
      headers: getCsrfHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload),
    });
    const body: unknown = await res.json().catch(() => null);
    return { ok: res.ok, body };
  }

  async function invite(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setInviting(true);
    setNotice(null);
    setSharedLink(null);
    try {
      const { ok, body } = await send("/api/v1/members/invitations", "POST", {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      if (!ok) {
        setNotice({ tone: "error", text: errorText(body, "Could not create the invitation.") });
        return;
      }
      const result = body as { inviteUrl: string; emailed: boolean; invitation: Invitation };
      setSharedLink({
        label: `Invitation for ${result.invitation.email}`,
        url: result.inviteUrl,
        detail: result.emailed
          ? "We emailed this link. You can also send it yourself. It works once and expires in 7 days."
          : "Email delivery isn't set up, so send this link yourself over a channel you trust. It works once and expires in 7 days.",
      });
      setInviteEmail("");
      await load();
    } catch {
      setNotice({ tone: "error", text: "Network error. Please retry." });
    } finally {
      setInviting(false);
    }
  }

  async function updateMember(member: Member, changes: Partial<Pick<Member, "role" | "isOrgAdmin" | "active">>): Promise<void> {
    setBusyId(member.id);
    setNotice(null);
    try {
      const { ok, body } = await send(`/api/v1/members/${member.id}`, "PATCH", changes);
      setNotice(
        ok
          ? { tone: "ok", text: `Updated ${member.fullName}. It applies within a few seconds.` }
          : { tone: "error", text: errorText(body, "Could not update the member.") },
      );
      await load();
    } catch {
      setNotice({ tone: "error", text: "Network error. Please retry." });
    } finally {
      setBusyId(null);
    }
  }

  async function makeResetLink(member: Member): Promise<void> {
    setBusyId(member.id);
    setNotice(null);
    setSharedLink(null);
    try {
      const { ok, body } = await send(`/api/v1/members/${member.id}/reset-link`, "POST", {});
      if (!ok) {
        setNotice({ tone: "error", text: errorText(body, "Could not create a reset link.") });
        return;
      }
      const result = body as { resetUrl: string; expiresAt: string };
      setSharedLink({
        label: `Password reset link for ${member.fullName}`,
        url: result.resetUrl,
        detail: `Send it to ${member.email} yourself. It works once and expires at ${formatManilaTimestamp(new Date(result.expiresAt))}.`,
      });
    } catch {
      setNotice({ tone: "error", text: "Network error. Please retry." });
    } finally {
      setBusyId(null);
    }
  }

  async function revoke(invitation: Invitation): Promise<void> {
    setBusyId(invitation.id);
    setNotice(null);
    try {
      const { ok, body } = await send(`/api/v1/members/invitations/${invitation.id}/revoke`, "POST", {});
      setNotice(
        ok
          ? { tone: "ok", text: `Revoked the invitation for ${invitation.email}.` }
          : { tone: "error", text: errorText(body, "Could not revoke the invitation.") },
      );
      await load();
    } catch {
      setNotice({ tone: "error", text: "Network error. Please retry." });
    } finally {
      setBusyId(null);
    }
  }

  async function copyLink(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-labelledby={headingId} data-reveal-group="" className="space-y-6">
      <div className="module-header flex flex-col items-center gap-5 border-b border-[rgba(160,180,210,0.14)] pb-9 text-center">
        <div className="mx-auto max-w-3xl">
          <span className="text-xs tracking-[0.06em] text-accent">ORGANIZATION ADMIN</span>
          <h1 id={headingId} className="mt-3 font-display text-4xl font-medium leading-tight text-text-primary">
            Members &amp; Invitations
          </h1>
          <p className="mt-1 text-sm text-text-muted">
            {data?.organizationName ?? "Your organization"}. People join only through an invitation, with the
            role you give them. Every change here is written to the audit log.
          </p>
        </div>
      </div>

      {notice !== null && (
        <p
          role="status"
          className={`border px-4 py-3 text-sm ${notice.tone === "ok" ? "border-pass/40 bg-pass/10 text-pass" : "border-bleed/50 bg-bleed/10 text-bleed"}`}
        >
          {notice.text}
        </p>
      )}

      {sharedLink !== null && (
        <div role="status" className="border border-accent/45 bg-accent/10 px-5 py-4 text-sm">
          <div className="font-semibold text-text-primary">{sharedLink.label}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="tabular-nums-mono min-w-0 flex-1 break-all border border-[rgba(160,180,210,0.2)] bg-page/80 px-3 py-2 text-xs text-text-primary">
              {sharedLink.url}
            </code>
            <button
              type="button"
              onClick={() => void copyLink(sharedLink.url)}
              className="inline-flex items-center gap-1.5 border border-accent/50 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/15"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <p className="mt-2 text-text-muted">{sharedLink.detail}</p>
        </div>
      )}

      <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5">
        <h2 className="font-display text-2xl font-medium text-text-primary">Invite someone</h2>
        <p className="mt-1 text-xs text-text-muted">
          {data === null || data.mailConfigured
            ? "They get an email with a one-time link. You'll also see the link here."
            : "Email delivery isn't set up on this server, so you'll get a link to send yourself."}
        </p>
        <form onSubmit={(event) => void invite(event)} className="mt-4 grid gap-3 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={emailId} className="text-xs font-medium text-text-primary">
              Email
            </label>
            <input
              id={emailId}
              type="email"
              required
              autoCapitalize="none"
              spellCheck={false}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={roleId} className="text-xs font-medium text-text-primary">
              Role
            </label>
            <select
              id={roleId}
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as BlackstartRole)}
              className={INPUT_CLASS}
            >
              {BLACKSTART_ROLES.map((entry) => (
                <option key={entry.role} value={entry.role}>
                  {entry.role}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={inviting}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 border border-accent bg-accent/10 px-4 py-2 text-sm font-semibold text-accent hover:bg-accent hover:text-page disabled:opacity-60"
          >
            <MailPlus className="h-4 w-4" aria-hidden="true" />
            {inviting ? "Inviting..." : "Create invitation"}
          </button>
        </form>
      </div>

      <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5">
        <h2 className="font-display text-2xl font-medium text-text-primary">Members</h2>
        {loadError !== null && <p className="mt-3 text-sm text-bleed">{loadError}</p>}
        {data === null && loadError === null && <p className="mt-3 text-sm text-text-muted">Loading members...</p>}
        {data !== null && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="text-xs text-text-muted">
                <tr className="border-b border-[rgba(160,180,210,0.14)]">
                  <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Role</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Status</th>
                  <th scope="col" className="py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.members.map((member) => {
                  const isSelf = member.id === data.currentUserId;
                  const busy = busyId === member.id;
                  return (
                    <tr key={member.id} className="border-b border-[rgba(160,180,210,0.08)] align-top">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-text-primary">
                          {member.fullName}
                          {isSelf && <span className="ml-2 text-xs font-normal text-text-muted">(you)</span>}
                        </div>
                        <div className="text-xs text-text-muted">{member.email}</div>
                      </td>
                      <td className="py-3 pr-3">
                        {isSelf ? (
                          <span className="text-text-primary">{member.role}</span>
                        ) : (
                          <select
                            aria-label={`Role for ${member.fullName}`}
                            value={member.role}
                            disabled={busy}
                            onChange={(e) => void updateMember(member, { role: e.target.value as BlackstartRole })}
                            className="border border-[rgba(160,180,210,0.22)] bg-page/90 px-2 py-1.5 text-sm text-text-primary"
                          >
                            {BLACKSTART_ROLES.map((entry) => (
                              <option key={entry.role} value={entry.role}>
                                {entry.role}
                              </option>
                            ))}
                          </select>
                        )}
                        {member.isOrgAdmin && (
                          <div className="mt-1 inline-flex items-center gap-1 text-xs text-accent">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Admin
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        <div className={member.active ? "text-pass" : "text-bleed"}>
                          {member.active ? "Active" : "Deactivated"}
                        </div>
                        <div className={member.emailVerified ? "text-text-muted" : "text-warn"}>
                          {member.emailVerified ? "Email confirmed" : "Email not confirmed"}
                        </div>
                      </td>
                      <td className="py-3">
                        {isSelf ? (
                          <span className="text-xs text-text-muted">Another admin can change your access.</span>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateMember(member, { isOrgAdmin: !member.isOrgAdmin })}
                              className="border border-[rgba(160,180,210,0.22)] px-2.5 py-1.5 text-xs text-text-primary hover:border-accent/50 disabled:opacity-50"
                            >
                              {member.isOrgAdmin ? "Remove admin" : "Make admin"}
                            </button>
                            <button
                              type="button"
                              disabled={busy || !member.active}
                              onClick={() => void makeResetLink(member)}
                              className="inline-flex items-center gap-1 border border-[rgba(160,180,210,0.22)] px-2.5 py-1.5 text-xs text-text-primary hover:border-accent/50 disabled:opacity-50"
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Reset link
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateMember(member, { active: !member.active })}
                              className={`inline-flex items-center gap-1 border px-2.5 py-1.5 text-xs disabled:opacity-50 ${
                                member.active
                                  ? "border-bleed/40 text-bleed hover:bg-bleed/10"
                                  : "border-pass/40 text-pass hover:bg-pass/10"
                              }`}
                            >
                              {member.active ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" aria-hidden="true" /> Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Reactivate
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="border border-[rgba(160,180,210,0.14)] bg-surface/90 p-5">
        <h2 className="font-display text-2xl font-medium text-text-primary">Invitations</h2>
        {data !== null && data.invitations.length === 0 && (
          <p className="mt-3 text-sm text-text-muted">No invitations yet.</p>
        )}
        {data !== null && data.invitations.length > 0 && (
          <ul className="mt-4 space-y-2">
            {data.invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-[rgba(160,180,210,0.12)] bg-page/60 px-4 py-3 text-sm"
              >
                <span className="font-semibold text-text-primary">{invitation.email}</span>
                <span className="text-text-muted">{invitation.role}</span>
                <span className={`border px-2 py-0.5 text-xs ${STATUS_STYLE[invitation.status]}`}>
                  {invitation.status}
                </span>
                <span className="text-xs text-text-muted">
                  {invitation.status === "pending"
                    ? `expires ${formatManilaTimestamp(new Date(invitation.expiresAt))}`
                    : `sent ${formatManilaTimestamp(new Date(invitation.createdAt))}`}
                </span>
                {invitation.status === "pending" && (
                  <button
                    type="button"
                    disabled={busyId === invitation.id}
                    onClick={() => void revoke(invitation)}
                    className="ml-auto border border-bleed/40 px-2.5 py-1 text-xs text-bleed hover:bg-bleed/10 disabled:opacity-50"
                  >
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
