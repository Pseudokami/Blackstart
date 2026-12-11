import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  canOpenScreen,
  founderRoleFor,
  hasCapability,
  homePathForRole,
  screenForPath,
} from "@/lib/access";
import {
  acceptInvitation,
  createInvitation,
  InvitationError,
  issueAuthToken,
  previewInvitation,
  redeemAuthToken,
  revokeInvitation,
} from "@/lib/account-links";
import { getMemoryAccounts, resetMemoryAccounts, DEMO_ACCOUNT } from "@/lib/account-memory";
import {
  authenticateUser,
  createOrganizationWithFounder,
  DuplicateAccountError,
  listMembers,
  loadSessionAccount,
  MemberUpdateError,
  updateMember,
} from "@/lib/auth-store";
import { hashLinkToken, mayShowSelfServiceLinks } from "@/lib/mailer";
import { DEFAULT_ORGANIZATION_ID } from "@/lib/ph-format";

const PASSWORD = "Founder!Pass2026";

async function makeFounder(email = "gm@sample-coop.ph") {
  return createOrganizationWithFounder({
    fullName: "Ana Cruz",
    email,
    organizationName: "Sample Electric Cooperative",
    organizationType: "ec_partner",
    password: PASSWORD,
  });
}

describe("access rules", () => {
  it("lets each role open only its screens", () => {
    const auditor = { role: "Field Auditor" as const, isOrgAdmin: false };
    const regulator = { role: "ERC Compliance Read-Only" as const, isOrgAdmin: false };
    expect(canOpenScreen(auditor, "field")).toBe(true);
    expect(canOpenScreen(auditor, "macro-shield")).toBe(false);
    expect(canOpenScreen(auditor, "tranches")).toBe(false);
    expect(canOpenScreen(regulator, "field")).toBe(false);
    expect(canOpenScreen(regulator, "erc-report")).toBe(true);
    expect(canOpenScreen(regulator, "members")).toBe(false);
    expect(canOpenScreen({ ...regulator, isOrgAdmin: true }, "members")).toBe(true);
  });

  it("keeps write capabilities to the right roles", () => {
    expect(hasCapability({ role: "ERC Compliance Read-Only", isOrgAdmin: true }, "macro.save")).toBe(false);
    expect(hasCapability({ role: "Field Auditor", isOrgAdmin: false }, "tranche.record")).toBe(false);
    expect(hasCapability({ role: "Field Auditor", isOrgAdmin: false }, "feeders.upload")).toBe(false);
    expect(hasCapability({ role: "EC General Manager", isOrgAdmin: false }, "feeders.upload")).toBe(true);
    expect(hasCapability({ role: "CEO Portfolio View", isOrgAdmin: false }, "members.manage")).toBe(false);
  });

  it("maps paths and home screens", () => {
    expect(screenForPath("/dashboard/members")).toBe("members");
    expect(screenForPath("/field")).toBe("field");
    expect(screenForPath("/dashboard")).toBeNull();
    expect(homePathForRole("Field Auditor")).toBe("/field");
    expect(homePathForRole("ERC Compliance Read-Only")).toBe("/dashboard/erc-report");
    expect(founderRoleFor("du_sponsor")).toBe("CEO Portfolio View");
    expect(founderRoleFor("erc_observer")).toBe("ERC Compliance Read-Only");
  });
});

describe("accounts (in-memory store)", () => {
  beforeEach(() => resetMemoryAccounts());
  afterEach(() => resetMemoryAccounts());

  it("gives each new organization its own id, with the founder as unverified admin", async () => {
    const founder = await makeFounder();
    expect(founder.organizationId).not.toBe(DEFAULT_ORGANIZATION_ID);
    expect(founder.role).toBe("EC General Manager");
    expect(founder.isOrgAdmin).toBe(true);
    expect(founder.emailVerified).toBe(false);
    await expect(makeFounder()).rejects.toBeInstanceOf(DuplicateAccountError);

    const members = await listMembers(founder.organizationId);
    expect(members.map((m) => m.email)).toEqual(["gm@sample-coop.ph"]);
    const demoOrg = await listMembers(DEFAULT_ORGANIZATION_ID);
    expect(demoOrg.some((m) => m.email === "gm@sample-coop.ph")).toBe(false);
  });

  it("joins people only through invitations, with the role the admin chose", async () => {
    const founder = await makeFounder();
    const { token } = await createInvitation({
      organizationId: founder.organizationId,
      email: "Auditor@Sample-Coop.ph",
      role: "Field Auditor",
      invitedBy: founder.id,
    });

    // Only the hash is kept.
    const stored = [...getMemoryAccounts().invitations.values()][0];
    expect(stored?.tokenHash).toBe(hashLinkToken(token));
    expect(JSON.stringify([...getMemoryAccounts().invitations.values()])).not.toContain(token);

    const preview = await previewInvitation(token);
    expect(preview).toMatchObject({
      email: "auditor@sample-coop.ph",
      role: "Field Auditor",
      organizationName: "Sample Electric Cooperative",
    });

    const member = await acceptInvitation({ token, fullName: "Ben Lim", password: "Auditor!Pass2026" });
    expect(member.organizationId).toBe(founder.organizationId);
    expect(member.role).toBe("Field Auditor");
    expect(member.isOrgAdmin).toBe(false);
    expect(member.emailVerified).toBe(true);

    await expect(acceptInvitation({ token, fullName: "Ben Lim", password: "Auditor!Pass2026" })).rejects.toBeInstanceOf(
      InvitationError,
    );
    expect(await previewInvitation(token)).toBeNull();
  });

  it("stops a revoked invitation from working", async () => {
    const founder = await makeFounder();
    const { token, invitation } = await createInvitation({
      organizationId: founder.organizationId,
      email: "late@sample-coop.ph",
      role: "ERC Compliance Read-Only",
      invitedBy: founder.id,
    });
    expect(await revokeInvitation(DEFAULT_ORGANIZATION_ID, invitation.id)).toBe(false);
    expect(await revokeInvitation(founder.organizationId, invitation.id)).toBe(true);
    expect(await previewInvitation(token)).toBeNull();
    await expect(acceptInvitation({ token, fullName: "Late", password: "Late!Pass20266" })).rejects.toMatchObject({
      status: 410,
    });
  });

  it("resets a password once and ends older sessions", async () => {
    const founder = await makeFounder();
    const { token } = await issueAuthToken({
      organizationId: founder.organizationId,
      userId: founder.id,
      purpose: "password_reset",
      createdBy: null,
    });
    expect(await redeemAuthToken(token, "email_verification")).toEqual({ ok: false, reason: "invalid" });

    const result = await redeemAuthToken(token, "password_reset", "Brand!New2026x");
    expect(result.ok).toBe(true);
    expect((await authenticateUser("gm@sample-coop.ph", PASSWORD)).status).toBe("invalid");
    expect((await authenticateUser("gm@sample-coop.ph", "Brand!New2026x")).status).toBe("ok");

    const state = await loadSessionAccount(founder.id, founder.organizationId);
    expect(state?.passwordChangedAtMs).not.toBeNull();
    expect(await redeemAuthToken(token, "password_reset", "Again!New2026x")).toEqual({ ok: false, reason: "expired" });
  });

  it("verifies an email address with its link", async () => {
    const founder = await makeFounder();
    const { token } = await issueAuthToken({
      organizationId: founder.organizationId,
      userId: founder.id,
      purpose: "email_verification",
      createdBy: null,
    });
    expect((await redeemAuthToken(token, "email_verification")).ok).toBe(true);
    const state = await loadSessionAccount(founder.id, founder.organizationId);
    expect(state?.account.emailVerified).toBe(true);
  });

  it("lets admins change others but never themselves, and blocks deactivated sign-ins", async () => {
    const founder = await makeFounder();
    const { token } = await createInvitation({
      organizationId: founder.organizationId,
      email: "gm2@sample-coop.ph",
      role: "Field Auditor",
      invitedBy: founder.id,
    });
    const member = await acceptInvitation({ token, fullName: "Cora Diaz", password: "Member!Pass2026" });

    await expect(updateMember(founder.organizationId, founder.id, founder.id, { role: "Field Auditor" })).rejects.toBeInstanceOf(
      MemberUpdateError,
    );
    await expect(
      updateMember(DEFAULT_ORGANIZATION_ID, DEMO_ACCOUNT.id, member.id, { active: false }),
    ).rejects.toMatchObject({ status: 404 });

    const promoted = await updateMember(founder.organizationId, founder.id, member.id, {
      role: "EC General Manager",
      isOrgAdmin: true,
    });
    expect(promoted.role).toBe("EC General Manager");
    expect(promoted.isOrgAdmin).toBe(true);

    await updateMember(founder.organizationId, founder.id, member.id, { active: false });
    expect((await authenticateUser("gm2@sample-coop.ph", "Member!Pass2026")).status).toBe("deactivated");
    await updateMember(founder.organizationId, founder.id, member.id, { active: true });
    expect((await authenticateUser("gm2@sample-coop.ph", "Member!Pass2026")).status).toBe("ok");
  });

  it("keeps the seeded demo executive as a verified admin", async () => {
    const result = await authenticateUser(DEMO_ACCOUNT.email, DEMO_ACCOUNT.password);
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.account.isOrgAdmin).toBe(true);
      expect(result.account.emailVerified).toBe(true);
    }
  });
});

describe("self-service links", () => {
  const saved = { vercel: process.env.VERCEL, key: process.env.RESEND_API_KEY };
  afterEach(() => {
    process.env.VERCEL = saved.vercel;
    process.env.RESEND_API_KEY = saved.key;
    if (saved.vercel === undefined) delete process.env.VERCEL;
    if (saved.key === undefined) delete process.env.RESEND_API_KEY;
  });

  it("never shows links on screen on Vercel", () => {
    process.env.VERCEL = "1";
    expect(mayShowSelfServiceLinks()).toBe(false);
  });
});
