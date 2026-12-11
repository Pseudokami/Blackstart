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
  WifiOff,
  X,
} from "lucide-react";
import { AntigravityGridCanvas } from "@/components/AntigravityGridCanvas";
import {
  ERC_CAP_CLUSTER_1_PCT,
  ERC_CAP_CLUSTER_2_PCT,
  ERC_CAP_CLUSTER_3_PCT,
  formatManilaTimestamp,
  MERALCO_BENCHMARK_DSL_PCT,
} from "@/lib/ph-format";
import { BLACKSTART_ROLES, useBlackstartRbac, type BlackstartRole } from "@/lib/rbac";

const WORKSPACE_LINKS = [
  { href: "/dashboard/macro-shield", label: "Macro Shield", sub: "Pax Silica & Monte Carlo", icon: ShieldAlert },
  { href: "/dashboard/feeders", label: "Feeder Triage", sub: "Isolation Forest & CSV ETL", icon: Activity },
  { href: "/dashboard/tranches", label: "Capital Tranches", sub: "Gate Locks & ROI", icon: GitBranch },
  { href: "/dashboard/erc-report", label: "ERC Report", sub: "Loss Segregation & Sign-Off", icon: FileText },
  { href: "/field", label: "Field PWA", sub: "Offline IndexedDB Sync", icon: WifiOff },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, activeRole, setActiveRole, logout } = useBlackstartRbac();
  const [manilaClock, setManilaClock] = useState<string>("--:--:-- PHT");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPublicRoute = pathname === "/" || pathname === "/login" || pathname === "/signup";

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
      <div className="relative min-h-screen bg-obsidian text-text-primary">
        <div className="fixed inset-0 z-0 opacity-75">
          <AntigravityGridCanvas mode="backdrop" showControls={false} />
        </div>

        <header className="sticky top-0 z-30 border-b border-[rgba(148,163,184,0.12)] bg-obsidian/75 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <Link href="/" className="flex items-center gap-3 text-text-primary">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-live/45 bg-cyan-live/12 text-cyan-live shadow-sm">
                <Layers className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <div className="text-sm font-bold tracking-wider">BLACKSTART</div>
                <div className="font-mono text-[10px] tracking-widest text-text-muted">
                  PH GRID CAPITAL DSS
                </div>
              </div>
            </Link>

            <nav aria-label="Public navigation" className="hidden items-center gap-7 text-sm md:flex">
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
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-stable/35 bg-emerald-stable/10 px-3 py-1 font-mono text-[11px] text-emerald-stable lg:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                OT READ-ONLY
              </span>

              {user !== null ? (
                <>
                  <Link
                    href="/dashboard/macro-shield"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-live px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-cyan-live/90"
                  >
                    <span>Open Console</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      void logout();
                    }}
                    className="rounded-lg border border-[rgba(148,163,184,0.22)] bg-surface px-3 py-2 text-xs font-medium text-text-muted hover:text-text-primary"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="rounded-lg border border-[rgba(148,163,184,0.2)] bg-surface/80 px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-cyan-live/45"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-live px-4 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-cyan-live/90"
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
    <div className="relative flex min-h-screen bg-obsidian text-text-primary">
      <div className="fixed inset-0 z-0 opacity-45 print:hidden">
        <AntigravityGridCanvas mode="backdrop" showControls={false} />
      </div>

      {/* Desktop Left Sidebar Rail */}
      <aside className="relative z-20 hidden w-68 print:hidden! shrink-0 flex-col justify-between border-r border-[rgba(148,163,184,0.14)] bg-obsidian/88 p-5 backdrop-blur-xl lg:flex">
        <div className="space-y-7">
          <Link href="/" className="flex items-center gap-3 px-1">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-live/45 bg-cyan-live/12 text-cyan-live">
              <Layers className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="text-sm font-bold tracking-wider text-text-primary">BLACKSTART</div>
              <div className="font-mono text-[10px] text-text-muted">EXECUTIVE COMMAND</div>
            </div>
          </Link>

          <nav aria-label="Workspace modules" className="space-y-1.5">
            <div className="px-2 pb-1 font-mono text-[10px] tracking-widest text-text-muted">
              GOVERNANCE MODULES
            </div>
            {WORKSPACE_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "flex items-start gap-3 rounded-xl border border-cyan-live/40 bg-cyan-live/12 px-3.5 py-3 text-text-primary"
                      : "flex items-start gap-3 rounded-xl border border-transparent px-3.5 py-3 text-text-muted transition-colors hover:border-[rgba(148,163,184,0.14)] hover:bg-surface/80 hover:text-text-primary"
                  }
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${isActive ? "text-cyan-live" : "text-text-muted"}`}
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-xs font-semibold">{item.label}</div>
                    <div className="mt-0.5 text-[11px] text-text-muted">{item.sub}</div>
                  </div>
                </Link>
              );
            })}

            <Link
              href="/"
              className="mt-4 flex items-center gap-3 rounded-xl border border-transparent px-3.5 py-2.5 text-xs text-text-muted transition-colors hover:border-[rgba(148,163,184,0.14)] hover:text-text-primary"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>Public Executive Overview</span>
            </Link>
          </nav>
        </div>

        <div className="space-y-3 border-t border-[rgba(148,163,184,0.12)] pt-4">
          <div className="rounded-xl border border-[rgba(148,163,184,0.14)] bg-surface/85 p-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] text-emerald-stable">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>VERIFIED SESSION</span>
            </div>
            <div className="mt-1.5 truncate text-xs font-semibold text-text-primary">
              {user?.fullName ?? "Executive Session"}
            </div>
            <div className="truncate font-mono text-[11px] text-text-muted">
              {user?.email ?? "Authenticated Tenant"}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[rgba(148,163,184,0.18)] bg-surface px-3.5 py-2.5 text-xs font-medium text-text-muted transition-colors hover:border-red-bleed/45 hover:text-red-bleed"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b print:hidden border-[rgba(148,163,184,0.12)] bg-obsidian/80 backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 lg:px-10">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Toggle workspace menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.2)] bg-surface text-text-primary lg:hidden"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Menu className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-stable/40 bg-emerald-stable/10 px-3 py-1 font-mono text-[11px] text-emerald-stable">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                AIR-GAPPED OT READ-ONLY
              </span>

              <span className="tabular-nums-mono hidden text-xs text-text-muted sm:inline">
                {manilaClock}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <label
                htmlFor="rbac-role-select"
                className="hidden font-mono text-[11px] text-text-muted sm:inline"
                title="Previews another role's workspace. Server permissions always follow your signed-in role."
              >
                VIEW AS
              </label>
              <select
                id="rbac-role-select"
                value={activeRole}
                onChange={(event) => setActiveRole(event.target.value as BlackstartRole)}
                className="rounded-lg border border-[rgba(148,163,184,0.22)] bg-surface px-3 py-1.5 font-mono text-xs text-text-primary"
              >
                {BLACKSTART_ROLES.map((entry) => (
                  <option key={entry.role} value={entry.role}>
                    {entry.badge}: {entry.role}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {currentRoleMeta !== undefined && (
            <div className="border-t border-[rgba(148,163,184,0.08)] bg-surface/65 px-5 py-1.5 text-xs text-text-muted lg:px-10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="font-mono text-cyan-live">{currentRoleMeta.badge}</strong> —{" "}
                  {currentRoleMeta.scopeSummary}
                </span>
                <span className="tabular-nums-mono text-[11px]">
                  MERALCO DSL: {MERALCO_BENCHMARK_DSL_PCT}% · ERC CAPS C1: {ERC_CAP_CLUSTER_1_PCT}% · C2:{" "}
                  {ERC_CAP_CLUSTER_2_PCT}% · C3: {ERC_CAP_CLUSTER_3_PCT}%
                </span>
              </div>
            </div>
          )}

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile workspace navigation"
              className="border-t border-[rgba(148,163,184,0.14)] bg-surface p-4 lg:hidden"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                {WORKSPACE_LINKS.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={
                        isActive
                          ? "flex items-center gap-2.5 rounded-lg border border-cyan-live/45 bg-cyan-live/15 px-3 py-2.5 text-xs font-semibold text-cyan-live"
                          : "flex items-center gap-2.5 rounded-lg border border-[rgba(148,163,184,0.14)] bg-obsidian px-3 py-2.5 text-xs text-text-primary"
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
          {children}
        </div>
      </div>
    </div>
  );
}
