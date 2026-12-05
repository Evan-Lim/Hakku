import type { ContributionStatus } from "./types";

const MONEY_TERM = String.raw`\b(?:payment|payout)\s+terms?\b|\bdue date\b|tempoh bayaran|tarikh bayar|账期|付款期`;

export function readPaymentTerm(text: string): { hasPaymentTerm?: boolean; contractPaymentDays?: number } {
  const absent = new RegExp(String.raw`\b(?:no|without|tiada|takde|tak ada|belum|didn'?t agree(?: on)?)\s+(?:agreed\s+)?(?:${MONEY_TERM}|payment date)\b|没有(?:约定)?(?:账期|付款期限)`, "i").test(text);
  const durations = [...text.matchAll(/\bnet\s*([0-9]{1,3})(?!\d|\.\d)|(?:payment\s+terms?|payout\s+terms?|agreed\s+(?:to\s+)?pay(?:ment)?|pay(?:s|able|ment)?\s+within|due\s+in|bayar\s+dalam|tempoh\s+bayaran|付款期(?:限)?|账期)\s*(?:of\s+|is\s+|within\s+|dalam\s+|[:：]?\s*)([0-9]{1,3})\s*(?:days?\b|hari\b|天)/gi)]
    .map((match) => Number(match[1] ?? match[2]));
  const stated = durations.length > 0 || new RegExp(MONEY_TERM, "i").test(text)
    || /\b(?:agreed to pay|agreed payment|agreed payment date|pay within)\b|约定付款/i.test(text);
  // Conflicting terms or a known agreement without a usable duration require a follow-up.
  if (absent && durations.length === 0) return { hasPaymentTerm: false };
  if (!stated) return {};
  const days = [...new Set(durations)];
  return {
    hasPaymentTerm: true,
    ...(!absent && days.length === 1 && days[0] > 0 ? { contractPaymentDays: days[0] } : {}),
  };
}

export function readContributionStatuses(text: string): { epfStatus: ContributionStatus; socsoStatus: ContributionStatus } {
  const read = (fund: string): ContributionStatus => {
    const subject = String.raw`(?:${fund})(?:\s+(?:and|dan|&)\s+(?:epf|kwsp|socso|perkeso))?(?:\s+contributions?|\s+caruman)?`;
    const clauses = text.split(/[.;。；\n]|\bbut\b|\btetapi\b/i)
      .filter((clause) => !/\?|\b(?:not sure|unsure|maybe|tak pasti|tidak pasti|mungkin)\b|不确定|可能/i.test(clause));
    const unpaid = clauses.some((clause) =>
      new RegExp(String.raw`${subject}\s+(?:(?:was|were|is|are)\s+)?(?:not\s+(?:paid|remitted|deducted|contributed)|unpaid|tak\s+bayar|tidak\s+(?:dibayar|dicarum))|(?:no|without|tiada|takde)\s+(?:caruman\s+)?${subject}|(?:never|not|doesn'?t|didn'?t|tak|tidak)\s+(?:\w+\s+){0,2}(?:pay|paid|deduct|deducted|contribute|potong|carum)\s+(?:my\s+)?${subject}|${subject}\s*(?:没交|没缴|未缴|没有缴)`, "i").test(clause));
    const paid = clauses.some((clause) =>
      new RegExp(String.raw`${subject}\s+(?:(?:was|were|is|are|have been|has been|already|sudah|telah)\s+)*(?:paid|remitted|contributed|dibayar|dicarum)\b|(?:already paid|already remitted|sudah bayar|telah dicarum)\s+(?:my\s+)?${subject}|${subject}\s*(?:已交|已缴|已支付)`, "i").test(clause));
    return paid === unpaid ? "unknown" : paid ? "paid" : "unpaid";
  };
  return { epfStatus: read(String.raw`\b(?:epf|kwsp)\b|公积金|公積金`), socsoStatus: read(String.raw`\b(?:socso|perkeso)\b|社保|社险`) };
}

export function readDayHoursList(value: unknown): number[] | undefined {
  const raw = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  if (!/^\d+(?:\.\d{1,2})?(?:\s*[,，、;/]\s*\d+(?:\.\d{1,2})?)*$/.test(raw)) return undefined;
  const hours = raw.split(/[,，、;/]/).map(Number);
  return hours.length <= 31 && hours.every((n) => n > 0 && n <= 24) ? hours : undefined;
}

const DAY_COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7 };
const COUNT = String.raw`(\d{1,2}|${Object.keys(DAY_COUNT).join("|")})`;
const HOUR = String.raw`(\d+(?:\.\d{1,2})?)\s*(?:hours?|hrs?|jam|小时|小時)`;

/** Only infer a distribution from stated per-day data or a clearly singular day. */
export function readSpecialDayHours(text: string, label: string, total?: number): number[] | undefined {
  const target = String.raw`(?:${label})`;
  const perDay = new RegExp(String.raw`\b${COUNT}\s+(?:separate\s+|different\s+)?${target}s?[^.;。；]{0,32}?${HOUR}\s*(?:on\s+)?(?:each\b|per\s+day\b|sehari\b|setiap\b|每天)`, "i").exec(text);
  if (perDay) {
    const count = DAY_COUNT[perDay[1].toLowerCase()] ?? Number(perDay[1]);
    const hours = Number(perDay[2]);
    if (count >= 1 && count <= 31 && hours > 0 && hours <= 24 && (total === undefined || total === hours || Math.abs(total - count * hours) < 0.001)) {
      return Array<number>(count).fill(hours);
    }
    return undefined;
  }
  const list = new RegExp(String.raw`${target}s?\s*[:：]\s*(\d+(?:\.\d{1,2})?(?:\s*[,，、;/]\s*\d+(?:\.\d{1,2})?)+)`, "i").exec(text);
  if (list) return readDayHoursList(list[1]);
  if (total === undefined || total <= 0 || total > 24) return undefined;
  const plural = new RegExp(String.raw`\b${COUNT}\s+(?:separate\s+|different\s+)?${target}s\b|${target}s\b|(?:几个|幾個|多个|多個)${target}`, "i").test(text);
  if (plural || /\b(?:total|altogether|combined)\b|总计|总共|總共/i.test(text)) return undefined;
  const single = new RegExp(String.raw`(?:\b(?:my|one|a|the|single)\s+${target}(?!s\b)|(?:一个|一個)${target})`, "i").test(text);
  const onDay = new RegExp(String.raw`\b(?:on|pada)\s+(?:my\s+|the\s+)?${target}(?!s\b)`, "i").test(text);
  return single || (onDay && total <= 8) ? [total] : undefined;
}
