import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * Outbound email for invitations, password resets and address verification.
 *
 * Delivery uses Resend's HTTPS API when RESEND_API_KEY and BLACKSTART_MAIL_FROM are set.
 * Without them nothing is sent: admins can still hand out invite and reset links from the
 * Members screen, and local test servers can opt in to showing self-service links on screen.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 6_000;

export function isMailConfigured(): boolean {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.BLACKSTART_MAIL_FROM;
  return key !== undefined && key.trim().length > 0 && from !== undefined && from.trim().length > 0;
}

/**
 * Whether a self-service link (password reset, email verification) may be returned in the
 * API response instead of being emailed. Only when no mailer is configured, and only off
 * Vercel: in development, or on a local production build that opts in explicitly.
 */
export function mayShowSelfServiceLinks(): boolean {
  if (isMailConfigured() || process.env.VERCEL === "1") {
    return false;
  }
  if (process.env.NODE_ENV !== "production") {
    return true;
  }
  return process.env.BLACKSTART_DEV_AUTH_LINKS === "true";
}

const AppUrlSchema = z.url();

/** Base URL for links in emails. A configured URL wins over the request's own origin. */
export function getAppBaseUrl(request: Request): string {
  const configured = process.env.BLACKSTART_APP_URL;
  if (configured !== undefined && AppUrlSchema.safeParse(configured).success) {
    return configured.replace(/\/+$/, "");
  }
  const vercelProduction = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL_ENV === "production" && vercelProduction !== undefined && vercelProduction.length > 0) {
    return `https://${vercelProduction.replace(/\/+$/, "")}`;
  }
  return new URL(request.url).origin;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Send one email. Returns false (never throws) when delivery is off or fails. */
export async function sendMail(message: MailMessage): Promise<boolean> {
  if (!isMailConfigured()) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY ?? ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.BLACKSTART_MAIL_FROM,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A plain message with one link, as text and as minimal HTML. */
export function linkEmail(input: {
  to: string;
  subject: string;
  intro: string;
  linkLabel: string;
  url: string;
  footer: string;
}): MailMessage {
  const text = `${input.intro}\n\n${input.linkLabel}: ${input.url}\n\n${input.footer}\n\nBlackstart`;
  const html = [
    `<p>${escapeHtml(input.intro)}</p>`,
    `<p><a href="${escapeHtml(input.url)}">${escapeHtml(input.linkLabel)}</a></p>`,
    `<p style="color:#555">${escapeHtml(input.footer)}</p>`,
    "<p>Blackstart</p>",
  ].join("\n");
  return { to: input.to, subject: input.subject, text, html };
}

/* ------------------------------------------------------------------------------------------
 * Link tokens: 32 random bytes in the link, only their SHA-256 hash in the database.
 * ---------------------------------------------------------------------------------------- */

export function generateLinkToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashLinkToken(token) };
}

export function hashLinkToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export const LinkTokenSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{43}$/, "This link is not valid.");
