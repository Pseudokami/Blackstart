import type { AuthRole } from "@/lib/session-token";

/**
 * Who may open which screen and call which API. Shared by the proxy (page gate), the API
 * guard and the navigation, so the three never disagree.
 */

export type Screen = "macro-shield" | "feeders" | "tranches" | "erc-report" | "field" | "members";

export type Capability =
  | "macro.simulate"
  | "macro.save"
  | "feeders.view"
  | "feeders.upload"
  | "tranche.view"
  | "tranche.record"
  | "erc.view"
  | "erc.sign"
  | "field.sync"
  | "storage.view"
  | "members.manage";

const ALL_ROLES: readonly AuthRole[] = [
  "CEO Portfolio View",
  "EC General Manager",
  "Field Auditor",
  "ERC Compliance Read-Only",
];

export const SCREEN_ROLES: Record<Exclude<Screen, "members">, readonly AuthRole[]> = {
  "macro-shield": ["CEO Portfolio View", "EC General Manager", "ERC Compliance Read-Only"],
  feeders: ALL_ROLES,
  tranches: ["CEO Portfolio View", "EC General Manager", "ERC Compliance Read-Only"],
  "erc-report": ALL_ROLES,
  field: ["CEO Portfolio View", "EC General Manager", "Field Auditor"],
};

const CAPABILITY_ROLES: Record<Exclude<Capability, "members.manage">, readonly AuthRole[]> = {
  "macro.simulate": SCREEN_ROLES["macro-shield"],
  "macro.save": ["CEO Portfolio View", "EC General Manager"],
  "feeders.view": SCREEN_ROLES.feeders,
  "feeders.upload": ["CEO Portfolio View", "EC General Manager"],
  "tranche.view": SCREEN_ROLES.tranches,
  "tranche.record": ["CEO Portfolio View", "EC General Manager"],
  "erc.view": SCREEN_ROLES["erc-report"],
  "erc.sign": ALL_ROLES,
  "field.sync": SCREEN_ROLES.field,
  "storage.view": ALL_ROLES,
};

/** Capabilities that change records others rely on also need a verified email address. */
export const CAPABILITIES_NEEDING_VERIFIED_EMAIL: ReadonlySet<Capability> = new Set<Capability>([
  "erc.sign",
  "tranche.record",
  "macro.save",
  "members.manage",
]);

export interface AccessSubject {
  role: AuthRole;
  isOrgAdmin: boolean;
}

export function hasCapability(subject: AccessSubject, capability: Capability): boolean {
  if (capability === "members.manage") {
    return subject.isOrgAdmin;
  }
  return CAPABILITY_ROLES[capability].includes(subject.role);
}

export function canOpenScreen(subject: AccessSubject, screen: Screen): boolean {
  if (screen === "members") {
    return subject.isOrgAdmin;
  }
  return SCREEN_ROLES[screen].includes(subject.role);
}

export const SCREEN_PATHS: Record<Screen, string> = {
  "macro-shield": "/dashboard/macro-shield",
  feeders: "/dashboard/feeders",
  tranches: "/dashboard/tranches",
  "erc-report": "/dashboard/erc-report",
  field: "/field",
  members: "/dashboard/members",
};

/** The screen a path belongs to, or null for paths that are not gated by role. */
export function screenForPath(pathname: string): Screen | null {
  for (const [screen, path] of Object.entries(SCREEN_PATHS) as Array<[Screen, string]>) {
    if (pathname === path || pathname.startsWith(`${path}/`)) {
      return screen;
    }
  }
  return null;
}

const HOME_SCREEN: Record<AuthRole, Screen> = {
  "CEO Portfolio View": "macro-shield",
  "EC General Manager": "feeders",
  "Field Auditor": "field",
  "ERC Compliance Read-Only": "erc-report",
};

export function homePathForRole(role: AuthRole): string {
  return SCREEN_PATHS[HOME_SCREEN[role]];
}

/** The role a new organization's founder gets, from the kind of organization it is. */
export const ORGANIZATION_TYPES = [
  {
    id: "du_sponsor",
    label: "Distribution utility (portfolio sponsor)",
    founderRole: "CEO Portfolio View",
  },
  {
    id: "ec_partner",
    label: "Electric cooperative",
    founderRole: "EC General Manager",
  },
  {
    id: "erc_observer",
    label: "Regulator or compliance observer",
    founderRole: "ERC Compliance Read-Only",
  },
] as const satisfies ReadonlyArray<{ id: string; label: string; founderRole: AuthRole }>;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number]["id"];

export function founderRoleFor(type: OrganizationType): AuthRole {
  const found = ORGANIZATION_TYPES.find((entry) => entry.id === type);
  return found === undefined ? "ERC Compliance Read-Only" : found.founderRole;
}
