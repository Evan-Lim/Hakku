// Make follow-up answers smarter, so Hakku never asks the exact same question twice.
// Pure functions; used by the desk before an answer goes to the agent.
//  - "I'm paid monthly" to "How much per hour?" → switch to a monthly-paid employee case
//  - "RM9 an hour" to "What's your basic salary?" → switch to a part-time (hourly) case
//  - "2k", "RM 2,000", "9.50" → the number
//  - "don't know / tak tahu / 不知道" → the user can't answer; explain what to look for instead

import type { ContractFacts } from "@/lib/engines/contractEngine";
import type { AgentCaseType, AgentFactKey, AgentRequest } from "./types";

export type AnswerRead =
  | { kind: "switch"; answers: NonNullable<AgentRequest["answers"]> }
  | { kind: "value"; value: number }
  | { kind: "unknown" }
  | { kind: "none" };

const MONTHLY = /(month|monthly|per\s*mth|\bmth\b|sebulan|bulanan|setiap bulan|tiap bulan|gaji bulan|月薪|每个?月|一个月|按月|மாத)/i;
const HOURLY = /(per\s*hour|an hour|hourly|\/\s*(?:hr|hour|jam)\b|\bper\s*hr\b|sejam|setiap jam|ikut jam|时薪|每小时|一小时|按小时|மணி)/i;
const DONT_KNOW = /(don'?t know|dunno|not sure|no idea|forgot|can'?t remember|tak tahu|tidak tahu|tak pasti|tidak pasti|lupa|不知道|不清楚|忘了|不记得|தெரியாது)/i;

/** First amount in the text: "RM2,000", "2000", "2.5k", "RM 9.50". */
export function readAmount(text: string): number | undefined {
  const m = /(?<![A-Za-z0-9])(?:RM\s?)?([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k)?(?![0-9])/i.exec(text);
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) ? n : undefined;
}

export function interpretAnswer(key: AgentFactKey, text: string, caseType: AgentCaseType | null): AnswerRead {
  const n = readAmount(text);
  // Asked for an hourly rate, but they're paid by the month.
  if (key === "hourlyRateRm" && MONTHLY.test(text) && !HOURLY.test(text)) {
    return { kind: "switch", answers: { caseType: "employee", ...(n !== undefined && n >= 100 ? { basicSalaryRm: n } : {}) } };
  }
  // Asked for a monthly salary, but they're paid by the hour.
  if (key === "basicSalaryRm" && caseType === "employee" && HOURLY.test(text) && !MONTHLY.test(text)) {
    return { kind: "switch", answers: { caseType: "part_time", ...(n !== undefined ? { hourlyRateRm: n } : {}) } };
  }
  // A salary or hourly rate of 0 is a typo, not an answer.
  if (n !== undefined && n <= 0 && (key === "basicSalaryRm" || key === "hourlyRateRm")) return { kind: "none" };
  if (n !== undefined) return { kind: "value", value: n };
  if (DONT_KNOW.test(text)) return { kind: "unknown" };
  return { kind: "none" };
}

/** What a checked contract already told us, so the complaint flow doesn't ask again. */
export function contractToAnswers(f: ContractFacts | undefined): NonNullable<AgentRequest["answers"]> {
  if (!f) return {};
  const out: NonNullable<AgentRequest["answers"]> = {};
  const type = f.employmentType;
  if (type === "part_time") out.caseType = "part_time";
  else if (type === "freelance") out.caseType = "freelancer";
  else if (type === "full_time" || type === "contract" || type === "intern") out.caseType = "employee";
  else if (f.monthlySalaryRm !== undefined) out.caseType = "employee";
  else if (f.hourlyRateRm !== undefined) out.caseType = "part_time";
  if (f.monthlySalaryRm !== undefined) out.basicSalaryRm = f.monthlySalaryRm;
  if (f.hourlyRateRm !== undefined) out.hourlyRateRm = f.hourlyRateRm;
  return out;
}
