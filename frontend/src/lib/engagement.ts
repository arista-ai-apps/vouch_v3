"use client";

import { useEffect, useState } from "react";

export const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
export const API_BASE = `${BACKEND_URL}/api/v1`;

export interface EngagementContext {
  engagementId: number | null;
  clientName: string;
  clientGstin: string;
  period: string;
}

const EMPTY: EngagementContext = { engagementId: null, clientName: "", clientGstin: "", period: "" };

function formatPeriod(start?: string, end?: string): string {
  if (!start) return "";
  const s = new Date(start);
  const e = end ? new Date(end) : null;
  const month = (d: Date) => d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  if (!e || (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear())) return month(s);
  return `${s.toLocaleDateString("en-IN", { month: "short", year: "numeric" })} – ${e.toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`;
}

/** The selected engagement (from localStorage) with its client name, GSTIN and period resolved from the API. */
export function useEngagement(): EngagementContext {
  const [ctx, setCtx] = useState<EngagementContext>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    const stored = localStorage.getItem("engagementId");
    const id = stored ? parseInt(stored) : null;
    if (!id) return;
    setCtx({ ...EMPTY, engagementId: id });
    (async () => {
      try {
        const eResp = await fetch(`${API_BASE}/engagements/${id}`);
        if (!eResp.ok) return;
        const eng = await eResp.json();
        const cResp = await fetch(`${API_BASE}/clients/${eng.client_id}`);
        const client = cResp.ok ? await cResp.json() : null;
        if (cancelled) return;
        setCtx({
          engagementId: id,
          clientName: client?.name ?? "",
          clientGstin: client?.gstin ?? "",
          period: formatPeriod(eng.period_start, eng.period_end),
        });
      } catch {
        /* backend unreachable: keep the minimal context */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return ctx;
}
