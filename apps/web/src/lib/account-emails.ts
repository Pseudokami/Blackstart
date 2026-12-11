import { issueAuthToken } from "@/lib/account-links";
import type { AccountRecord } from "@/lib/auth-store";
import { getAppBaseUrl, linkEmail, mayShowSelfServiceLinks, sendMail } from "@/lib/mailer";
import type { AuthRole } from "@/lib/session-token";

/**
 * Builds and delivers the account links. Each returns whether an email went out and, only
 * where `mayShowSelfServiceLinks()` allows (local testing without a mailer), the link itself.
 */

export interface LinkDelivery {
  emailed: boolean;
  devLink?: string;
}

export async function deliverVerificationLink(account: AccountRecord, request: Request): Promise<LinkDelivery> {
  const { token } = await issueAuthToken({
    organizationId: account.organizationId,
    userId: account.id,
    purpose: "email_verification",
    createdBy: null,
  });
  const url = `${getAppBaseUrl(request)}/verify-email?token=${token}`;
  const emailed = await sendMail(
    linkEmail({
      to: account.email,
      subject: "Confirm your Blackstart email address",
      intro: `Hello ${account.fullName}, confirm this address to finish setting up ${account.organizationName} on Blackstart.`,
      linkLabel: "Confirm email address",
      url,
      footer: "The link works once and expires in 24 hours. If you didn't create this account, ignore this email.",
    }),
  );
  return !emailed && mayShowSelfServiceLinks() ? { emailed, devLink: url } : { emailed };
}

export async function deliverPasswordResetLink(account: AccountRecord, request: Request): Promise<LinkDelivery> {
  const { token } = await issueAuthToken({
    organizationId: account.organizationId,
    userId: account.id,
    purpose: "password_reset",
    createdBy: null,
  });
  const url = `${getAppBaseUrl(request)}/reset-password?token=${token}`;
  const emailed = await sendMail(
    linkEmail({
      to: account.email,
      subject: "Reset your Blackstart password",
      intro: `Hello ${account.fullName}, someone asked to reset the password for this Blackstart account.`,
      linkLabel: "Choose a new password",
      url,
      footer: "The link works once and expires in 1 hour. If you didn't ask for this, ignore this email; your password stays the same.",
    }),
  );
  return !emailed && mayShowSelfServiceLinks() ? { emailed, devLink: url } : { emailed };
}

/** Admin-made links are always returned to the admin, who passes them on. */
export async function adminPasswordResetLink(
  member: AccountRecord,
  adminUserId: string,
  request: Request,
): Promise<{ url: string; expiresAt: string }> {
  const { token, expiresAt } = await issueAuthToken({
    organizationId: member.organizationId,
    userId: member.id,
    purpose: "password_reset",
    createdBy: adminUserId,
  });
  return { url: `${getAppBaseUrl(request)}/reset-password?token=${token}`, expiresAt };
}

export async function deliverInvitation(input: {
  email: string;
  role: AuthRole;
  token: string;
  organizationName: string;
  invitedByName: string;
  request: Request;
}): Promise<{ url: string; emailed: boolean }> {
  const url = `${getAppBaseUrl(input.request)}/signup?invite=${input.token}`;
  const emailed = await sendMail(
    linkEmail({
      to: input.email,
      subject: `${input.invitedByName} invited you to ${input.organizationName} on Blackstart`,
      intro: `${input.invitedByName} invited you to join ${input.organizationName} on Blackstart as ${input.role}.`,
      linkLabel: "Accept the invitation",
      url,
      footer: "The invitation expires in 7 days and works once.",
    }),
  );
  return { url, emailed };
}
