"use client";

import { getStaffGreeting, runStaffTurn } from "./staffEngine";
import type { StaffTurnRequest, StaffTurnResponse } from "./types";

const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";

export interface StaffHealthStatus {
  ok: boolean;
  liveIlmuConfigured: boolean;
  chatModel: string;
}

export async function callStaffHealth(): Promise<StaffHealthStatus> {
  if (IS_STATIC_EXPORT) {
    return { ok: true, liveIlmuConfigured: false, chatModel: "hakku-staff-rules" };
  }
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) return { ok: false, liveIlmuConfigured: false, chatModel: "hakku-staff-rules" };
    return (await res.json()) as StaffHealthStatus;
  } catch {
    return { ok: false, liveIlmuConfigured: false, chatModel: "hakku-staff-rules" };
  }
}

export async function callStaffTurn(req: StaffTurnRequest): Promise<StaffTurnResponse> {
  if (!IS_STATIC_EXPORT) {
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      if (res.ok) {
        return (await res.json()) as StaffTurnResponse;
      }
    } catch {
      // Fallback transparently to deterministic engine below
    }
  }
  return runStaffTurn(req);
}

export { getStaffGreeting };
