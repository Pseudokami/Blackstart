"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Compass,
  FileText,
  GitBranch,
  Layers,
  LogOut,
  Menu,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import {
  ERC_CAP_CLUSTER_1_PCT,
  ERC_CAP_CLUSTER_2_PCT,
  ERC_CAP_CLUSTER_3_PCT,
  formatManilaTimestamp,
  MERALCO_BENCHMARK_DSL_PCT,
} from "@/lib/ph-format";
import { canOpenScreen, type Screen } from "@/lib/access";
import { BLACKSTART_ROLES, useBlackstartRbac } from "@/lib/rbac";
import { AccessNotice } from "@/components/AccessNotice";
import { EmailVerificationBanner } from "@/components/EmailVerificationBanner";
import { AntigravityGridCanvas } from "@/components/AntigravityGridCanvas";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { DatabaseBadge } from "@/components/DatabaseBadge";

const WORKSPACE_LINKS: ReadonlyArray<{
  screen: Screen;
  href: string;
  label: string;
  sub: string;
  icon: typeof Activity;
}> = [
  { screen: "macro-shield", href: "/dashboard/macro-shield", label: "Macro Shield", sub: "Pax Silica & Monte Carlo", icon: ShieldAlert },
  { screen: "feeders", href: "/dashboard/feeders", label: "Feeder Triage", sub: "Isolation Forest & CSV ETL", icon: Activity },
  { screen: "tranches", href: "/dashboard/tranches", label: "Capital Tranches", sub: "Gate Locks & ROI", icon: GitBranch },
  { screen: "erc-report", href: "/dashboard/erc-report", label: "ERC Report", sub: "Loss Segregation & Sign-Off", icon: FileText },
  { screen: "field", href: "/field", label: "Field PWA", sub: "Offline IndexedDB Sync", icon: WifiOff },
  { screen: "members", href: "/dashboard/members", label: "Members", sub: "Invitations & Roles", icon: Users },
];

const PUBLIC_ROUTES = new Set(["/", "/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"]);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, activeRole, logout } = useBlackstartRbac();
  const [manilaClock, setManilaClock] = useState<string>("--:--:-- PHT");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPublicRoute = PUBLIC_ROUTES.has(pathname);
  // Only the screens this role may open (the server enforces the same rule).
  const visibleLinks = user === null ? [] : WORKSPACE_LINKS.filter((item) => canOpenScreen(user, item.screen));

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      setManilaClock(formatManilaTimestamp(new Date()));
    }, 0);
    const intervalId = window.setInterval(() => {
      setManilaClock(formatManilaTimestamp(new Date()));
    }, 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, []);

  if (isPublicRoute) {
    return (
      <div className="relative min-h-screen bg-page text-text-primary">
        <RevealOnScroll />
        <div className="fixed inset-0 z-0 opacity-40 print:hidden">
          <AntigravityGridCanvas mode="backdrop" showControls={false} />
        </div>

        <header className="sticky top-0 z-30 border-b border-[rgba(160,180,210,0.12)] bg-page/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
            <Link href="/" className="flex items-center gap-3 text-text-primary">
              <span className="flex h-9 w-9 items-center justify-center border border-accent/45 bg-accent/12 text-accent">
                <Layers className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <div className="text-lg font-bold tracking-wide">BLACKSTART</div>
                <div className="text-xs tracking-[0.06em] text-text-muted">
                  PH GRID CAPITAL DSS
                </div>
              </div>
            </Link>

            <nav aria-label="Public navigation" className="hidden items-center gap-8 text-base font-medium md:flex">
              <Link href="/#architecture" className="text-text-muted transition-colors hover:text-text-primary">
                Architecture
              </Link>
              <Link href="/#ec-portfolio" className="text-text-muted transition-colors hover:text-text-primary">
                EC Portfolio
              </Link>
              <Link href="/#security" className="text-text-muted transition-colors hover:text-text-primary">
                Security &amp; RA 10173
              </Link>
            </nav>

            <div className="flex items-center gap-2.5">
              <span className="hidden items-center gap-1.5 border border-pass/35 bg-pass/10 px-3 py-1.5 text-xs font-semibold text-pass lg:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                OT READ-ONLY
              </span>

              {user !== null ? (
                <>
                  <Link
                    href="/dashboard/macro-shield"
                    className="inline-flex items-center gap-1.5 border border-accent bg-transparent uppercase tracking-[0.06em] px-5 py-2.5 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-page"
                  >
                    <span>Open dashboard</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      void logout();
                    }}
                    className="border border-[rgba(160,180,210,0.22)] bg-surface px-4 py-2.5 text-sm font-medium text-text-muted hover:text-text-primary"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="border border-[rgba(160,180,210,0.2)] bg-surface/80 px-5 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:border-accent/45"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex items-center gap-1.5 border border-accent bg-transparent uppercase tracking-[0.06em] px-5 py-2.5 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-page"
                  >
                    <span>Create Account</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="relative z-10">{children}</div>
      </div>
    );
  }

  const currentRoleMeta = BLACKSTART_ROLES.find((item) => item.role === activeRole);

  return (
    <div className="relative flex min-h-screen bg-page text-text-primary">
      <RevealOnScroll />
      <div className="fixed inset-0 z-0 opacity-25 print:hidden">
        <AntigravityGridCanvas mode="backdrop" showControls={false} />
      </div>

      {/* Desktop Left Sidebar Rail */}
      <aside className="relative z-20 hidden w-68 print:hidden! shrink-0 flex-col justify-between border-r border-[rgba(160,180,210,0.14)] bg-page/95 p-5 lg:flex">
        <div className="space-y-7">
          <Link href="/" className="flex items-center gap-3 px-1">
            <span className="flex h-9 w-9 items-center justify-center border border-accent/45 bg-accent/12 text-accent">
              <Layers className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-bold tracking-wider text-text-primary">BLACKSTART</div>
              <div className="text-xs text-text-muted">CAPITAL GOVERNANCE</div>
            </div>
          </Link>

          <nav aria-label="Workspace modules" className="space-y-1.5">
            <div className="px-2 pb-1 text-xs tracking-[0.06em] text-text-muted">
              GOVERNANCE MODULES
            </div>
            {visibleLinks.map((item) => {
              const Icon = item.icon;
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "flex items-start gap-3  border border-accent/40 bg-accent/12 px-3.5 py-3 text-text-primary"
                      : "flex items-start gap-3  border border-transparent px-3.5 py-3 text-text-muted transition-colors hover:border-[rgba(160,180,210,0.14)] hover:bg-surface/80 hover:text-text-primary"
                  }
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${isActive ? "text-accent" : "text-text-muted"}`}
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-xs font-semibold">{item.label}</div>
                    <div className="mt-0.5 text-xs text-text-muted">{item.sub}</div>
                  </div>
                </Link>
              );
            })}

            <Link
              href="/"
              className="mt-4 flex items-center gap-3 border border-transparent px-3.5 py-2.5 text-xs text-text-muted transition-colors hover:border-[rgba(160,180,210,0.14)] hover:text-text-primary"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>Public Executive Overview</span>
            </Link>
          </nav>
        </div>

        <div className="space-y-3 border-t border-[rgba(160,180,210,0.12)] pt-4">
          <div className="border border-[rgba(160,180,210,0.14)] bg-surface/85 p-3.5">
            <div className="flex items-center gap-2 text-xs text-pass">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>VERIFIED SESSION</span>
            </div>
            <div className="mt-1.5 truncate text-xs font-semibold text-text-primary">
              {user?.fullName ?? "Executive Session"}
            </div>
            <div className="truncate text-xs text-text-muted">
              {user?.email ?? "Authenticated Tenant"}
            </div>
            {user !== null && (
              <div className="mt-1 truncate text-xs text-text-muted">{user.organizationName}</div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="flex w-full items-center justify-center gap-2 border border-[rgba(160,180,210,0.18)] bg-surface px-3.5 py-2.5 text-xs font-medium text-text-muted transition-colors hover:border-bleed/45 hover:text-bleed"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b print:hidden border-[rgba(160,180,210,0.12)] bg-page/95">
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 lg:px-10">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Toggle workspace menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="inline-flex h-9 w-9 items-center justify-center border border-[rgba(160,180,210,0.2)] bg-surface text-text-primary lg:hidden"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Menu className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <span className="inline-flex items-center gap-1.5 border border-pass/40 bg-pass/10 px-3 py-1.5 text-xs font-semibold text-pass">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                AIR-GAPPED OT READ-ONLY
              </span>

              <span className="tabular-nums-mono hidden text-sm text-text-muted sm:inline">
                {manilaClock}
              </span>

              {user !== null && <DatabaseBadge />}
            </div>

            {user !== null && (
              <div className="flex items-center gap-2 text-sm">
                <span className="hidden text-xs text-text-muted sm:inline">SIGNED IN AS</span>
                <span className="border border-[rgba(160,180,210,0.22)] bg-surface px-3 py-2 text-text-primary">
                  {currentRoleMeta !== undefined ? `${currentRoleMeta.badge}: ` : ""}
                  {user.role}
                  {user.isOrgAdmin ? " · Admin" : ""}
                </span>
              </div>
            )}
          </div>

          {currentRoleMeta !== undefined && (
            <div className="border-t border-[rgba(160,180,210,0.1)] bg-surface px-5 py-3 text-sm text-text-muted lg:px-10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-accent">{currentRoleMeta.badge}</strong> —{" "}
                  {currentRoleMeta.scopeSummary}
                </span>
                <span className="tabular-nums-mono text-xs">
                  MERALCO DSL: {MERALCO_BENCHMARK_DSL_PCT}% · ERC CAPS C1: {ERC_CAP_CLUSTER_1_PCT}% · C2:{" "}
                  {ERC_CAP_CLUSTER_2_PCT}% · C3: {ERC_CAP_CLUSTER_3_PCT}%
                </span>
              </div>
            </div>
          )}

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile workspace navigation"
              className="border-t border-[rgba(160,180,210,0.14)] bg-surface p-4 lg:hidden"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                {visibleLinks.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={
                        isActive
                          ? "flex items-center gap-2.5  border border-accent/45 bg-accent/15 px-3 py-2.5 text-xs font-semibold text-accent"
                          : "flex items-center gap-2.5  border border-[rgba(160,180,210,0.14)] bg-page px-3 py-2.5 text-xs text-text-primary"
                      }
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </nav>
          )}
        </header>

        <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
          {user !== null && !user.emailVerified && <EmailVerificationBanner email={user.email} />}
          <AccessNotice />
          {children}
        </div>
      </div>
    </div>
  );
}
