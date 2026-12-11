"use client";

import { useEffect, useState } from "react";
import { ShieldX } from "lucide-react";

const SCREEN_NAMES: Record<string, string> = {
  "macro-shield": "Macro Shield",
  feeders: "Feeder Triage",
  tranches: "Capital Tranches",
  "erc-report": "ERC Report",
  field: "Field PWA",
  members: "Members",
};

/** Explains a redirect from a screen this role can't open (the proxy adds ?denied=<screen>). */
export function AccessNotice() {
  const [denied, setDenied] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const value = new URLSearchParams(window.location.search).get("denied");
      setDenied(value !== null && value in SCREEN_NAMES ? (SCREEN_NAMES[value] ?? null) : null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (denied === null) {
    return null;
  }
  return (
    <div role="status" className="mb-6 flex items-start gap-3 border border-bleed/40 bg-bleed/10 px-5 py-4 text-sm text-text-primary">
      <ShieldX className="mt-0.5 h-4.5 w-4.5 shrink-0 text-bleed" aria-hidden="true" />
      <p>
        Your role can&apos;t open <strong className="font-semibold">{denied}</strong>, so you were brought to
        your home screen. Ask your organization&apos;s admin if you need access.
      </p>
    </div>
  );
}
