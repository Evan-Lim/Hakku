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
const NOTHING_PAID = /(没有?付|沒有?付|没有?给|沒有?給|没有?发|沒有?發|没有?拿到|一分钱?都没|一毛都没|没有$|沒有$|tak (?:bayar|dapat|dibayar)|tidak (?:bayar|dibayar|dapat)|x bayar|belum (?:di)?bayar|langsung tak|satu sen pun|tiada|didn'?t (?:pay|get)|did not (?:pay|get)|not paid|never paid|unpaid|nothing|none|zero|nil|\bno\b)/i;
const DONT_KNOW = /(do not know|don'?t know|dunno|not sure|unsure|no idea|forgot|can'?t remember|\bmaybe\b|tak tahu|tidak tahu|tak pasti|tidak pasti|mungkin|lupa|不知道|不确定|不清楚|可能|忘了|不记得|தெரியாது)/i;

const ALTERNATIVE = /\b(?:or|atau)\b|或者?|还是/i;
const REVISES = /\b(?:actually|instead|now|rather)\b|\b(?:sebenarnya|sekarang|tetapi)\b|而是|其实|現在|现在/i;
const NEGATES = /\b(?:not|bukan)\b|不是/i;
const DURATION = /(?:hours?|hrs?|jam|days?|hari)\b|小时|小時|钟头|天/i;
const DURATION_VALUE = /\d\s*(?:hours?|hrs?|jam|days?|hari)\b|\d\s*(?:个|個)?(?:小时|小時|钟头|天)/i;
const SHORTER_PERIOD = /^(?:\s*(?:\/|per\s+|a\s+|each\s+|every\s+)(?:day|d\b|week|wk\b|hari|minggu)|\s*(?:daily|weekly|sehari|seminggu|每天|每周|每週))/i;
const AMOUNT = /(?<![\dA-Za-z.,])(?:RM\s*)?([+\-−]?\s*(?:\d+(?:[.,]+\d+)*|\.\d+)(?:e[+-]?\d+)?)(?:\s*(k)\b)?(?![\d.,][\d.,]|\d)/gi;
const VALID_AMOUNT = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

/** Reads one complete amount, or the affirmative value of a clear correction. */
export function readAmount(text: string): number | undefined {
  if (DONT_KNOW.test(text) || ALTERNATIVE.test(text)) return undefined;
  const matches = [...text.matchAll(AMOUNT)];
  if (matches.length === 0 || matches.length > 2 || matches.some((match) => !VALID_AMOUNT.test(match[1].trim()))) return undefined;

  const first = matches[0];
  const firstPrefix = text.slice(0, first.index);
  let chosen = first;
  if (matches.length === 2) {
    const second = matches[1];
    const between = text.slice(first.index + first[0].length, second.index);
    if (NEGATES.test(firstPrefix) && REVISES.test(between) && !NEGATES.test(between)) chosen = second;
    else if (NEGATES.test(firstPrefix) || !NEGATES.test(between)) return undefined;
  } else if (NEGATES.test(firstPrefix)) {
    return undefined;
  }
  const amount = Number(chosen[1].trim().replace(/,/g, "")) * (chosen[2] ? 1000 : 1);
  return Number.isFinite(amount) ? amount : undefined;
}

const RATE_LABEL = /\b(?:hourly(?:\s+rate)?|kadar\s+sejam|gaji\s+sejam)\b|时薪|時薪|每小时|每小時/i;
const HOURS_UPDATE = /\b(?:worked|total(?:\s+of)?|bekerja|jumlah)\s*(\d+(?:\.\d{1,2})?)\s*(?:hours?|hrs?|jam)\b|(?:总共|總共|工作了?|工时[是为]?|工時[是為]?)\s*(\d+(?:\.\d{1,2})?)\s*(?:个|個)?(?:小时|小時|钟头)|\b(\d+(?:\.\d{1,2})?)\s*(?:hours?|hrs?|jam)\s*(?:this month|bulan ini|bulan ni)\b/i;

/** Reads the fields a user can explicitly revise in an existing part-time case. */
export function readPartTimeUpdate(text: string): { hourlyRateRm?: number | null; hoursThisMonth?: number } {
  // A clause break here has to introduce another fact, not split a decimal or a correction.
  const clauses = text.split(/(?:\s+and\s+|\s+dan\s+|[,;.!?。；，]\s*)(?=(?:i\s+(?:worked|did)|worked|total|saya\s+bekerja|bekerja|jumlah|我?工作|总共|總共|工[时時]))/i);
  const rate = clauses.find((clause) => RATE_LABEL.test(clause) || HOURLY.test(clause));
  const hoursClause = clauses.find((clause) => HOURS_UPDATE.test(clause));
  const hours = hoursClause?.match(HOURS_UPDATE);
  const hoursText = hours && hours.slice(1).find(Boolean);
  const count = hoursText ? Number(hoursText) : undefined;
  const durationPrefix = hoursClause && hours ? hoursClause.slice(0, hours.index) : "";
  const durationSuffix = hoursClause && hours ? hoursClause.slice((hours.index ?? 0) + hours[0].length) : "";
  const rateValue = rate === undefined || DURATION_VALUE.test(rate) ? undefined : readAmount(rate);
  return {
    ...(rate !== undefined ? { hourlyRateRm: rateValue !== undefined && rateValue > 0 ? rateValue : null } : {}),
    ...(count !== undefined && !SHORTER_PERIOD.test(durationSuffix)
      && !DONT_KNOW.test(hoursClause ?? "") && !ALTERNATIVE.test(hoursClause ?? "")
      && !NEGATES.test(durationPrefix) && !/[-−.,]$/.test(durationPrefix.trimEnd())
      ? { hoursThisMonth: count } : {}),
  };
}

export function interpretAnswer(key: AgentFactKey, text: string, caseType: AgentCaseType | null): AnswerRead {
  if (DONT_KNOW.test(text)) return { kind: "unknown" };
  // "How much OT pay did you get?" → "没有付 / tak bayar langsung / nothing": that's RM0.
  if (/PaidRm$/.test(key) && !/\d/.test(text) && NOTHING_PAID.test(text)) return { kind: "value", value: 0 };
  const isPay = key === "hourlyRateRm" || key === "basicSalaryRm";
  if (isPay && DURATION.test(text) && !HOURLY.test(text)) return { kind: "none" };
  if (!isPay && /^(?:otHours|hoursThisMonth|hoursPerDay|daysWorked|restDayHours|publicHolidayHours|suspensionDays|daysSinceWorkCompleted|contractPaymentDays|yearsOfService|unpaidSalaryMonths|stampYears)$/.test(key) && /\bRM\s*[.\d]/i.test(text)) return { kind: "none" };
  const n = key === "hourlyRateRm" && !MONTHLY.test(text)
    ? (readPartTimeUpdate(text).hourlyRateRm ?? (RATE_LABEL.test(text) || HOURLY.test(text) ? undefined : readAmount(text)))
    : readAmount(text);
  // Asked for an hourly rate, but they're paid by the month.
  if (key === "hourlyRateRm" && MONTHLY.test(text) && !HOURLY.test(text)) {
    return { kind: "switch", answers: { caseType: "employee", ...(n !== undefined && n >= 100 ? { basicSalaryRm: n } : {}) } };
  }
  // Asked for a monthly salary, but they're paid by the hour.
  if (key === "basicSalaryRm" && caseType === "employee" && HOURLY.test(text) && !MONTHLY.test(text)) {
    return { kind: "switch", answers: { caseType: "part_time", ...(n !== undefined ? { hourlyRateRm: n } : {}) } };
  }
  // A salary or hourly rate of 0 is a typo, not an answer.
  if (n !== undefined && n <= 0 && isPay) return { kind: "none" };
  if (n !== undefined) return { kind: "value", value: n };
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
