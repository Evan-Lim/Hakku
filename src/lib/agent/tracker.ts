// Case tracker: after the user sends their message, Hakku remembers the case on this device and
// tells them when to follow up and what to do next if nobody replies. Pure functions + a small
// localStorage wrapper (no server, no personal data beyond what the user already typed).

import type { AgentCaseType } from "./types";

export type TrackChannel = "wa" | "email" | "jtk";
export type TrackStatus = "waiting" | "paid" | "escalated";

export interface TrackedCase {
  id: string;
  createdAt: string; // ISO
  channel: TrackChannel;
  caseType: AgentCaseType | null;
  perkara: string;
  totalRm: number;
  counterparty?: string;
  followUpAt: string; // ISO
  status: TrackStatus;
}

const DAY = 24 * 60 * 60 * 1000;
export const TRACKER_STORAGE_KEY = "hakku-tracked-cases-v1";

/** A message to the employer/client gets a week; an agency complaint gets two. */
export function followUpDays(channel: TrackChannel): number {
  return channel === "jtk" ? 14 : 7;
}

export function createTrackedCase(input: {
  channel: TrackChannel;
  caseType: AgentCaseType | null;
  perkara: string;
  totalRm: number;
  counterparty?: string;
  now?: Date;
}): TrackedCase {
  const now = input.now ?? new Date();
  return {
    id: `HK-${now.getTime().toString(36).toUpperCase()}`,
    createdAt: now.toISOString(),
    channel: input.channel,
    caseType: input.caseType,
    perkara: input.perkara,
    totalRm: Math.max(0, input.totalRm),
    counterparty: input.counterparty,
    followUpAt: new Date(now.getTime() + followUpDays(input.channel) * DAY).toISOString(),
    status: "waiting",
  };
}

/** Whole days until follow-up (negative = overdue). */
export function daysUntilFollowUp(c: TrackedCase, now: Date = new Date()): number {
  return Math.ceil((new Date(c.followUpAt).getTime() - now.getTime()) / DAY);
}

export interface NextStep {
  en: string;
  ms: string;
  url?: string;
}

/** What to do if the follow-up date passes with no reply. Kept short and hedged: guidance, not legal advice. */
export function nextStepIfNoReply(c: TrackedCase): NextStep {
  if (c.channel === "jtk") {
    return {
      en: "No update yet? Call or visit the JTKSM office that handles your workplace and quote your complaint date.",
      ms: "Belum ada maklum balas? Hubungi atau kunjungi pejabat JTKSM yang menjaga tempat kerja anda dan nyatakan tarikh aduan anda.",
      url: "https://jtksm.gov.my/en",
    };
  }
  switch (c.caseType) {
    case "gig_rider":
      return {
        en: "No reply from the platform? Lodge an Act 872 complaint. For a deactivation, conciliation must be filed within 60 days.",
        ms: "Tiada jawapan daripada platform? Buat aduan Akta 872. Untuk penyahaktifan, konsiliasi mesti difailkan dalam tempoh 60 hari.",
        url: "https://eaduan-gig.mohr.gov.my/",
      };
    case "freelancer":
      return {
        en: "Still unpaid? If you were hired through a platform or in a scheduled sector, lodge an Act 872 complaint. Otherwise, claims up to RM5,000 can go to the Small Claims court.",
        ms: "Masih belum dibayar? Jika anda diambil melalui platform atau dalam sektor berjadual, buat aduan Akta 872. Jika tidak, tuntutan sehingga RM5,000 boleh dibawa ke Mahkamah Tuntutan Kecil.",
        url: "https://eaduan-gig.mohr.gov.my/",
      };
    case "sme":
      return {
        en: "Fix the payroll before payday and keep the corrected payslip on file.",
        ms: "Betulkan gaji sebelum hari gaji dan simpan slip gaji yang telah dibetulkan.",
      };
    default:
      return {
        en: "No reply from your employer? Lodge the report with JTKSM. Hakku can turn your case into the JTKSM report.",
        ms: "Tiada jawapan daripada majikan? Hantar laporan kepada JTKSM. Hakku boleh menukar kes anda menjadi laporan JTKSM.",
        url: "https://www.workforworkers.com.my/",
      };
  }
}

export function sortCases(cases: TrackedCase[]): TrackedCase[] {
  const rank = (c: TrackedCase) => (c.status === "waiting" ? 0 : 1);
  return [...cases].sort((a, b) => rank(a) - rank(b) || a.followUpAt.localeCompare(b.followUpAt));
}

export function updateStatus(cases: TrackedCase[], id: string, status: TrackStatus): TrackedCase[] {
  return cases.map((c) => (c.id === id ? { ...c, status } : c));
}

// ---- storage (browser only; every call is safe to make on the server or with storage blocked) ----

function isTrackedCase(x: unknown): x is TrackedCase {
  const c = x as TrackedCase;
  return !!c && typeof c.id === "string" && typeof c.followUpAt === "string" && typeof c.perkara === "string";
}

export function loadCases(): TrackedCase[] {
  try {
    const raw = window.localStorage.getItem(TRACKER_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isTrackedCase) : [];
  } catch {
    return [];
  }
}

export function saveCases(cases: TrackedCase[]): void {
  try {
    window.localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(cases.slice(0, 20)));
  } catch {
    /* storage blocked: the tracker just won't persist */
  }
}
