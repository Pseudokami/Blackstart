"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { AuthRole } from "@/lib/session-token";

export type BlackstartRole = AuthRole;

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: BlackstartRole;
}

export const BLACKSTART_ROLES: ReadonlyArray<{
  role: BlackstartRole;
  badge: string;
  scopeSummary: string;
}> = [
  {
    role: "CEO Portfolio View",
    badge: "DU EXEC",
    scopeSummary: "Full Meralco-grade liquidity reserves, Pax Silica stress, and CAPEX gates.",
  },
  {
    role: "EC General Manager",
    badge: "EC PARTNER",
    scopeSummary: "Feeder loss triage, ETL ingestion, and tranche milestone remediation.",
  },
  {
    role: "Field Auditor",
    badge: "LINEMAN PWA",
    scopeSummary: "Offline pilferage inspections, GPS tagging, and UUID sync reconciliation.",
  },
  {
    role: "ERC Compliance Read-Only",
    badge: "REGULATOR",
    scopeSummary: "DSL cap audit trails and RA 10173 anonymized system loss segregation.",
  },
];

interface RbacContextValue {
  user: AuthenticatedUser | null;
  authLoading: boolean;
  activeRole: BlackstartRole;
  setActiveRole: (role: BlackstartRole) => void;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const RbacContext = createContext<RbacContextValue | null>(null);

export function RbacProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeRole, setActiveRole] = useState<BlackstartRole>("CEO Portfolio View");

  const refreshSession = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", { method: "GET", cache: "no-store" });
      if (!response.ok) {
        setUser(null);
        return;
      }
      const data = (await response.json()) as { user?: AuthenticatedUser | null };
      if (data.user !== undefined && data.user !== null) {
        setUser(data.user);
        setActiveRole(data.user.role);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      window.location.assign("/login");
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncAuth = async () => {
      try {
        const response = await fetch("/api/auth/me", { method: "GET", cache: "no-store" });
        if (!active) {
          return;
        }
        if (response.ok) {
          const data = (await response.json()) as { user?: AuthenticatedUser | null };
          if (data.user !== undefined && data.user !== null) {
            setUser(data.user);
            setActiveRole(data.user.role);
          }
        }
      } catch {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    };
    void syncAuth();
    return () => {
      active = false;
    };
  }, []);

  return (
    <RbacContext.Provider
      value={{ user, authLoading, activeRole, setActiveRole, refreshSession, logout }}
    >
      {children}
    </RbacContext.Provider>
  );
}

export function useBlackstartRbac(): RbacContextValue {
  const ctx = useContext(RbacContext);
  if (ctx === null) {
    throw new Error("useBlackstartRbac must be used inside RbacProvider.");
  }
  return ctx;
}
