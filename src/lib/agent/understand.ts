// Step 1–2 of the one-prompt agent: language, case type, facts, follow-up questions.
// Heuristic (works offline / demo / static export). Live mode refines this with ILMU,
// but every number must still appear in the user's own words (see guardFactsAgainstText).

import { MIN_HOURLY_WAGE_2026_RM } from "@/lib/engines/partTimeEngine";
import { readContributionStatuses, readDayHoursList, readPaymentTerm, readSpecialDayHours } from "./payEvidence";
import { normalizeTypos } from "./typos";
import type {
  AgentCaseType,
  AgentFactKey,
  AgentFacts,
  AgentLanguage,
  AgentQuestion,
} from "./types";

const MS_WORDS =
  /\b(saya|aku|gaji|tak|tidak|bos|majikan|bayar|kerja|akaun|dah|sudah|boleh|apa|macam|mana|kedai|staf|pekerja|invois|klien|bulan|kena|potong|belum|sambilan|hari|jam|sejam|elaun|je|padahal|lagi|dapat|lepas|gantung|purata|sehari|syif)\b/gi;
const EN_WORDS =
  /\b(i|my|me|the|is|was|and|but|boss|pay|paid|salary|hours?|month|day|work|working|client|account|an|this|only|not)\b/gi;

export function detectLanguage(text: string): AgentLanguage {
  if (/[஀-௿]/.test(text)) return "ta";
  if (/[㐀-鿿]/.test(text)) return "zh";
  const ms = text.match(MS_WORDS)?.length ?? 0;
  const en = text.match(EN_WORDS)?.length ?? 0;
  return ms > 0 && ms >= en ? "ms" : "en";
}

const CASE_PATTERNS: [AgentCaseType, RegExp][] = [
  ["sme", /(my staff|staf saya|pekerja saya|payroll|i'?m the employer|i am the employer|saya majikan|\bsme owner\b|\bbusiness owner\b|\bhiring\b|my workers|my employees?|my shop|kedai saya|pemilik|i own|owner of|syarikat saya|my company|my foreign worker|pekerja asing saya|stamp duty|duti setem|e-duti setem|setem kontrak|stamp (?:the |my |a |an |our )?(?:lease|contract|tenancy|employment contract)|员工工资|外劳|我的员工|我是老板|聘请|印花税|ஊதியப் பட்டியல்|என் கடை)/i],
  ["part_time", /((?:part[- ]?t?ime(?:r)?|\bpt\s+(?:worker|staff|job|shift)\b)|sambilan|event crew|event helper|kerja event|casual worker|兼职|兼職|临时工|活动兼职|பகுதி நேர|per hour|an hour|sejam|时薪|一小时|\/\s?(?:hr|hour|jam)\b)/i],
  ["gig_rider", /(rider|grab|food ?panda|lalamove|shopee ?food|airasia ride|maxim|goget|in[- ]?drive|suspend|digantung|gantung|deactivat|delivery rider|food delivery|parcel delivery|penghantaran|骑手|外卖|停号|账号被停|被停|ரைடர்|டெலிவரி|இடைநிறுத்த)/i],
  ["freelancer", /(invoice|invois|client|klien|freelanc|project|projek|gig platform|platform gig|graphic design|designer|photograph|videograph|tutor|translat|copywrit|developer|commission(?:ed)? work|发票|客户|接案|விலைப்பட்டியல்|வாடிக்கையாளர்)/i],
  ["employee", /(cashier|juruwang|clerk|kerani|waiter|waitress|pelayan|admin staff|full[- ]?time|sepenuh masa|全职|全職|收银员|文员|服务员|gaji|salary|payslip|slip|\bot\b|overtime|lebih masa|fired|dismissed|terminated|sacked|diberhentikan|buang kerja|kena pecat|without notice|no notice|tanpa notis|被炒|炒鱿鱼|被辞退|被解雇|epf|kwsp|socso|perkeso|lindung|deduct|potong|工资|薪水|月薪|欠薪|加班|底薪|சம்பள|கூடுதல் நேர)/i],
];

export function classifyCase(text: string): AgentCaseType | null {
  const normalized = normalizeTypos(text);
  // "my company potong gaji I" / "syarikat saya tak bayar saya": the company is the worker's employer.
  if (/\b(?:my company|syarikat saya)\b/i.test(normalized) && /(potong|deduct|cut|tak bayar|tidak bayar|x bayar|didn'?t pay|not pay|pecat|fired|sack|terminate|suruh|force|paksa|扣|没有?付)[^.?!]{0,25}(?:\b(?:i|me|saya|aku|my salary|my pay)\b|gaji (?:i|saya|aku)\b)|\b(?:gaji|salary) (?:i|saya|aku)\b/i.test(normalized)) {
    const rider = CASE_PATTERNS.find(([k]) => k === "gig_rider")?.[1].test(normalized);
    if (!rider) return "employee";
  }
  for (const [type, re] of CASE_PATTERNS) if (re.test(normalized)) return type;
  return null;
}

const NUM = "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";
const toNum = (s: string | undefined) => (s === undefined ? undefined : Number(s.replace(/,/g, "")));
const first = (...xs: (number | undefined)[]) => xs.find((x) => x !== undefined);
/** Gap between a keyword and its amount: no digits, and never jumps over another "RM". */
const gapRe = (n: number) => `(?:(?!(?<![A-Za-z])RM)[^0-9\\n]){0,${n}}?`;

/** First number appearing within `gap` characters after any keyword. */
function numAfter(text: string, keywords: string, gap = 28): number | undefined {
  const m = new RegExp(`(?:${keywords})${gapRe(gap)}(?:(?<![A-Za-z])RM)?\\s?${NUM}(?![0-9.,]|\\s*(?:${UNIT_WORDS}))`, "i").exec(text);
  return toNum(m?.[1]);
}

/** Number immediately followed by a unit word. */
function numBefore(text: string, units: string): number | undefined {
  const m = new RegExp(`${NUM}\\s*(?:${units})`, "i").exec(text);
  return toNum(m?.[1]);
}

/**
 * A ringgit amount tied to a keyword. "RM" must be written, so an hours/days count can
 * never be read as money ("RM250 allowance, 16 hours OT" → 250, not 16).
 * Looks for "RM250 allowance" / "RM15.40 for Lindung" first, then "allowance RM250".
 */
function money(text: string, keywords: string, gap = 24): number | undefined {
  const before = new RegExp(`(?<![A-Za-z])RM\\s?${NUM}${gapRe(gap)}(?:${keywords})`, "i").exec(text);
  const after = new RegExp(`(?:${keywords})${gapRe(gap)}(?<![A-Za-z])RM\\s?${NUM}`, "i").exec(text);
  // Both sides have an amount: the one written closer to the keyword wins, unless the earlier
  // amount sits in another clause ("only got RM100, salary RM1,800" → RM1,800).
  if (before && after) {
    // NUM may swallow a trailing comma ("RM100,"), so check that too.
    const beforeGap = before[1].slice(-1) + before[0].slice(before[0].indexOf(before[1]) + before[1].length);
    if (/[,;.，。；]/.test(beforeGap)) return toNum(after[1]);
    return toNum((before[0].length <= after[0].length ? before : after)[1]);
  }
  return toNum((before ?? after)?.[1]);
}

/** Salary amount next to a salary word, skipping "potong gaji RM200" / "deducted salary RM200" / "扣薪水RM200". */
function salaryAmount(text: string): number | undefined {
  const re = new RegExp(`(salary|gaji|earning|earn|pay is|சம்பளம்|工资|薪水|月薪)${gapRe(24)}(?<![A-Za-z])RM\\s?${NUM}`, "gi");
  let skipped = false;
  for (const m of text.matchAll(re)) {
    const pre = text.slice(Math.max(0, (m.index ?? 0) - 14), m.index ?? 0);
    if (/(potong|dipotong|tolak|deduct\w*|cut|kurang|minus|扣|罚|denda)\s*(?:my\s*|saya\s*|我|I\s*)?$/i.test(pre)) {
      skipped = true;
      continue;
    }
    const v = toNum(m[2]);
    if (v !== undefined) return v;
  }
  return skipped ? undefined : money(text, "salary|gaji|earning|earn|pay is|சம்பளம்|工资|薪水|月薪");
}

export const OT = "\\bOT\\b|overtime|lebih masa|加班|கூடுதல் நேர(?:\\s*வேலை|ம்)?";
const HOURS = "jam|hours?|hrs?|h\\b|个小时|個小時|个钟头?|個鐘頭?|钟头|小时|小時|மணி(?:\\s*நேரம்)?";
const DAYS = "hari|days?|天|日|நாட்கள்|நாள்";
const UNIT_WORDS = "jam|hours?|hrs?|小时|小時|மணி|hari|days?|天|日|நாட்கள்|நாள்";
const UNPAID = "unpaid|not paid|never paid|没有pay|没pay|没有付|没有给|没给钱|没发|没拿到|tak dapat (?:extra )?(?:pay|bayaran|duit|gaji|ot)|tidak dapat (?:bayaran|gaji)|didn'?t get (?:paid|any|extra)|never got paid|no (?:extra |ot )?pay|doesn'?t pay|does not pay|don'?t pay|never pays?|wasn'?t paid|weren'?t paid|was not paid|not been paid|haven'?t been paid|never pay(?:ing)?|didn'?t pay|did not pay|not pay(?:ing)?|no pay|tak bayar|x bayar|tk bayar|tak byr|x byr|x dibayar|tidak dibayar|tak dibayar|belum dibayar|belum bayar|没给|沒給|没有给|没付|未付|拖欠|欠薪|未发|கொடுக்கவில்லை|செலுத்தவில்லை";
const MONTHS_UNIT = "months?|mos?|bulan|个月|個月|மாதம்";
const WORD_NUMS: Record<string, number> = {
  one: 1, satu: 1, sebulan: 1, 一: 1,
  two: 2, dua: 2, 两: 2, 兩: 2, 二: 2,
  three: 3, tiga: 3, 三: 3,
  four: 4, empat: 4, 四: 4,
  five: 5, lima: 5, 五: 5,
  six: 6, enam: 6, 六: 6,
  ஒரு: 1, இரண்டு: 2, மூன்று: 3, நான்கு: 4, ஐந்து: 5, ஆறு: 6,
};
const WORD_NUM_RE = Object.keys(WORD_NUMS).join("|");
const HAS_OT_CLAUSE = new RegExp(`(?:${OT}|rest day|hari rehat|public holiday|cuti umum|epf|kwsp|socso|perkeso)`, "i");

/** Expand shorthand like "RM2.5k" or "2.5k" (case-insensitive) into full numeric string for extraction & guards. */
export function expandShorthandK(text: string): string {
  return text.replace(/(\bRM\s?)?([0-9]+(?:\.[0-9]+)?)\s*k\b/gi, (_, prefix: string | undefined, n: string) => {
    const val = Math.round(Number(n) * 1000);
    return `${prefix ?? ""}${val}`;
  });
}

function detectJurisdiction(text: string): "sabah" | "sarawak" | undefined {
  if (/\b(?:sabah|kota kinabalu|sandakan|tawau|lahad datu|penampang)\b|\b(?:in|di|kat)\s+kk\b|\bKK\b/i.test(text) && (/\bKK\b/.test(text) || /\b(?:sabah|kota kinabalu|sandakan|tawau|lahad datu|penampang)\b|\b(?:in|di|kat)\s+kk\b/i.test(text))) {
    return "sabah";
  }
  if (/\b(?:sarawak|kuching|miri|sibu|bintulu)\b/i.test(text)) {
    return "sarawak";
  }
  return undefined;
}

export function mentionsUnpaidSalary(rawText: string): boolean {
  const text = normalizeTypos(rawText);
  if (/没发工资|没发薪水|没给工资|没给薪水|没付工资|没付薪水|拖欠工资|拖欠薪水|欠我.{0,12}(?:薪水|工资)|欠薪/i.test(text)) return true;
  if (/சம்பளம்.{0,20}(?:கொடுக்கவில்லை|செலுத்தவில்லை|நிலுவை)/i.test(text)) return true;
  const clauses = text.split(/[,.!;?\n]+/);
  return clauses.some((c) => {
    if (HAS_OT_CLAUSE.test(c)) return false;
    return (
      /(?:salary|wages?|gaji)\b[^.]{0,36}\b(?:not paid|never paid|unpaid|hasn'?t been paid|haven'?t been paid|pending|delayed|overdue|withheld|missing|tak bayar|tidak dibayar|tak dibayar|belum dibayar|belum bayar|tertunggak)/i.test(c) ||
      /\b(?:unpaid|pending|overdue|withheld|delayed)\s+(?:salary|wages?|gaji)\b/i.test(c) ||
      /(?:didn'?t|did not|hasn'?t|haven'?t|never|tak|tidak|belum)\s+(?:di)?bayar\s+(?:my\s+|me\s+|his\s+|her\s+)?(?:salary|wages?|gaji)/i.test(c) ||
      /(?:didn'?t|did not|hasn'?t|haven'?t|never)\s+(?:pay|paid)\s+(?:my\s+|me\s+)?(?:salary|wages?|RM|for\s)/i.test(c) ||
      /(?:haven'?t|hasn'?t|not)\s+(?:been\s+)?paid\s+(?:for\s+)?(?:\d+|one|two|three|four|five|six|last)\s+months?/i.test(c) ||
      /(?:bos|boss|majikan|employer|company|syarikat)\s+(?:tak|tidak|belum|didn'?t|did not|hasn'?t|haven'?t|never)\s+(?:pay|paid|bayar|dibayar)/i.test(c) ||
      /(?:owes?|owing|owed|tertunggak)\s+(?:me\s+)?(?:(?:\d+|one|two|three|four|five|six)\s+months?'?\s+)?(?:salary|wages?|gaji)/i.test(c)
    );
  });
}

function extractUnpaidMonths(text: string): number | undefined {
  if (!mentionsUnpaidSalary(text)) return undefined;
  const digitM =
    new RegExp(`(?:${UNPAID}|owes?\\s+(?:me\\s+)?|tertunggak|for|selama|for\\s+the\\s+past)[^0-9\\n]{0,24}([1-9][0-9]?)\\s*(?:${MONTHS_UNIT})`, "i").exec(text) ??
    new RegExp(`([1-9][0-9]?)\\s*(?:${MONTHS_UNIT})(?:'?s?)?\\s*(?:of\\s+)?(?:salary|wages?|gaji|薪水|工资)?[^.]{0,24}(?:${UNPAID}|owe|tertunggak|pending|delay)`, "i").exec(text) ??
    new RegExp(`([1-9][0-9]?)\\s*(?:${MONTHS_UNIT})(?:'?s?)?\\s*(?:salary|wages?|gaji|薪水|工资)`, "i").exec(text);
  if (digitM) {
    const n = Number(digitM[1]);
    if (n >= 1 && n <= 24) return n;
  }
  const wordM =
    new RegExp(`\\b(${WORD_NUM_RE})\\s*(?:${MONTHS_UNIT})`, "i").exec(text) ??
    new RegExp(`(${WORD_NUM_RE})(?:个月|個月| bulan|\\s*மாத)`, "i").exec(text);
  if (wordM) {
    const val = WORD_NUMS[wordM[1].toLowerCase()] ?? WORD_NUMS[wordM[1]];
    if (val) return val;
  }
  if (/\b(?:last month|bulan lepas)\b|上个月|上個月/i.test(text)) return 1;
  return undefined;
}

export function derivePartTimeHours(facts: AgentFacts): AgentFacts {
  if (facts.hoursPerDay !== undefined && facts.daysWorked !== undefined) {
    if (facts.hoursThisMonth === undefined) {
      facts.hoursThisMonth = Math.round(facts.hoursPerDay * facts.daysWorked * 100) / 100;
    }
    if (facts.otHours === undefined && facts.hoursPerDay > 8) {
      facts.otHours = Math.round((facts.hoursPerDay - 8) * facts.daysWorked * 100) / 100;
    }
  }
  return facts;
}
const PLATFORMS = ["Grab", "Foodpanda", "ShopeeFood", "Lalamove", "AirAsia Ride", "Maxim", "inDrive", "Deliveroo", "GoGet", "Fiverr", "Upwork", "Freelancer.com"];
const MONTHS_EN = "January|February|March|April|May|June|July|August|September|October|November|December";
const MONTHS_MS = "Januari|Februari|Mac|April|Mei|Jun|Julai|Ogos|September|Oktober|November|Disember";

/** "RM-500", "-3 hours": a negative amount or count is never a valid fact. */
export function hasNegativeNumber(text: string): boolean {
  return /(?:(?<![A-Za-z])RM\s?-\s?\d|(?:^|[\s(:=])-\s?\d)/i.test(text);
}
function dropNegatives(text: string): string {
  return text.replace(/((?<![A-Za-z])RM\s?)-\s?[0-9][0-9,]*(?:\.[0-9]+)?/gi, "$1 ? ").replace(/(^|[\s(:=])-\s?[0-9][0-9,]*(?:\.[0-9]+)?/g, "$1 ? ");
}

/** IDs the user typed: SM-042, GR-9912, PAY-8821, INV-2026-088. Dates/years are not IDs. */
function referenceIds(text: string): string[] | undefined {
  const ids = [...text.matchAll(/\b([A-Z]{1,5}-[A-Z0-9]{2,}(?:-[A-Z0-9]+)*)\b/g)].map((m) => m[1]).filter((x) => !/^(RM|COVID)-/i.test(x));
  return ids.length ? [...new Set(ids)].slice(0, 5) : undefined;
}

function payPeriod(text: string): string | undefined {
  const m = new RegExp(`\\b(${MONTHS_EN}|${MONTHS_MS})\\s+(20[2-3][0-9])\\b`, "i").exec(text);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : undefined;
}

function branch(text: string): string | undefined {
  const m = /(?:branch|cawangan|outlet)\s*(?:at|in|di|:)?\s*([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+){0,2})/.exec(text) ?? /\b([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+){0,2})\s+(?:branch|outlet)\b/.exec(text);
  return m?.[1];
}

/** Platform or company name the user wrote; never guessed. */
function counterparty(text: string): string | undefined {
  const company = /\b((?:[A-Z][A-Za-z0-9&'.-]*\s){1,5}(?:Sdn\.?\s?Bhd\.?|Bhd\.?|Enterprise|Trading|Resources|PLT|Studio|Ventures|Holdings))\b/.exec(text);
  if (company) return company[1].replace(/\s+/g, " ").trim();
  const platform = PLATFORMS.find((p) => new RegExp(`\\b${p.replace(/[.]/g, "\\.")}\\b`, "i").test(text));
  return platform;
}

export function extractFacts(rawText: string, caseType: AgentCaseType | null): AgentFacts {
  const f: AgentFacts = {};
  const collapsed = expandShorthandK(dropNegatives(rawText.replace(/\s+/g, " ")));
  const t = normalizeTypos(collapsed);

  f.referenceIds = referenceIds(collapsed);
  f.payPeriod = payPeriod(collapsed);
  f.counterpartyName = counterparty(collapsed);
  f.jurisdiction = detectJurisdiction(collapsed);

  if (caseType === "employee") {
    f.branch = branch(t);
    f.basicSalaryRm = first(
      money(t, "basic|gaji pokok|gaji asas|底薪|基本工资|அடிப்படை சம்பளம்"),
      salaryAmount(t),
      numAfter(t, "basic|gaji pokok|gaji asas|底薪|基本工资|அடிப்படை சம்பளம்|சம்பளம்"),
      // "gaji 1700", "salary 2000", "月薪2500" written without RM (too small = not a salary, e.g. "gaji 2 bulan")
      ((n) => (n !== undefined && n >= 500 && n <= 100000 ? n : undefined))(numAfter(t, "gaji|salary|salari|月薪|薪水|工资|人工", 6))
    );
    f.fixedAllowanceRm = money(t, "elaun|allowance|津贴|படி");
    f.unpaidSalaryMonths = extractUnpaidMonths(t);
    if (f.unpaidSalaryMonths === undefined && mentionsUnpaidSalary(t)) {
      const explicitRm = first(
        toNum(new RegExp(`(?:owes?\\s+me|tertunggak|belum dibayar|not paid|didn'?t pay(?:\\s+me)?|hasn'?t paid(?:\\s+me)?|haven'?t paid(?:\\s+me)?|欠我)\\s*(?:RM\\s?)${NUM}`, "i").exec(t)?.[1]),
        toNum(new RegExp(`(?<![A-Za-z])RM\\s?${NUM}[^0-9.]{0,16}(?:${UNPAID}|tertunggak)`, "i").exec(t)?.[1])
      );
      if (explicitRm !== undefined) {
        const explicitBasicMention = /\b(?:basic|gaji pokok|gaji asas)\b|底薪/i.test(t);
        if (!explicitBasicMention && explicitRm === f.basicSalaryRm) {
          delete f.basicSalaryRm;
        }
        if (explicitRm !== f.basicSalaryRm) {
          f.unpaidSalaryRm = explicitRm;
        }
      }
    }
    const otHrs =
      new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:(?:of|normal|regular|extra|tambahan)\\s+){0,2}(?:${OT})`, "i").exec(t)?.[1] ??
      new RegExp(
        `(?:${OT})(?:(?!rest day|hari rehat|public holiday|cuti umum|\\band\\b)[^0-9\\n.]){0,20}${NUM}\\s*(?:${HOURS})(?!\\s*(?:on\\s+|for\\s+|at\\s+)?(?:my\\s+)?(?:rest day|hari rehat|public holiday|cuti umum|\\bPH\\b))`,
        "i"
      ).exec(t)?.[1];
    f.otHours = toNum(otHrs);
    if (f.otHours === undefined && new RegExp(OT, "i").test(t) && new RegExp(UNPAID, "i").test(t)) {
      const loose = [...t.matchAll(new RegExp(`${NUM}\\s*(?:${HOURS})(?!\\s*(?:a|per|each|se|一)?\\s*(?:day|hari|天|week|minggu|周|星期))`, "gi"))];
      if (loose.length === 1 && f.restDayHours === undefined && f.publicHolidayHours === undefined) f.otHours = toNum(loose[0][1]);
    }
    const hasOtMention = new RegExp(OT, "i").test(t);
    const PAID_WORDS = "dapat|dibayar|paid|got|only|cuma|bayar|gave|bagi|只拿|只给|只有|பெற்ற";
    if (hasOtMention) {
      f.otPaidRm = first(
        money(t, "for (?:the )?(?:OT|overtime)|OT pay|bayaran OT|加班费", 8),
        toNum(new RegExp(`(?:${PAID_WORDS})${gapRe(14)}(?<![A-Za-z])RM\\s?${NUM}(?![0-9.,]|\\s*(?:\\/|per\\s+(?:hr|hour|jam)\\b|sejam))`, "i").exec(t)?.[1])
      );
      if (f.otPaidRm === undefined && f.otHours !== undefined && new RegExp(`(?:${OT})[^.]{0,40}(?:${UNPAID})|(?:${UNPAID})[^.]{0,30}(?:${OT})`, "i").test(t)) f.otPaidRm = 0;
    }
    if (/(?:fired|dismissed|terminated|sacked|diberhentikan|buang kerja|kena pecat|被炒|炒鱿鱼|被辞退|被解雇)[^.]{0,40}(?:no notice|without notice|tanpa notis|today|immediately|serta-merta|无通知|没给通知)/i.test(t) || /(?:without notice|no notice|tanpa notis|无通知|没给通知)/i.test(t)) {
      f.firedWithoutNotice = true;
      const yrM = /(\d+(?:\.\d+)?)\s*(?:years?|yrs?|tahun|年)/i.exec(t) ?? (/\b(?:one year|a year|setahun)\b/i.test(t) ? ["1", "1"] : null);
      if (yrM) f.yearsOfService = Number(yrM[1]);
    }
    if (f.otPaidRm === undefined && f.otHours !== undefined && new RegExp(`(?:${OT})[^.]{0,40}(?:${UNPAID})|(?:${UNPAID})[^.]{0,30}(?:${OT})`, "i").test(t)) f.otPaidRm = 0;
    const RD = "rest day|hari rehat|休息日";
    f.restDayHours = toNum(new RegExp(`${NUM}\\s*(?:${HOURS})[^.]{0,20}(?:${RD})`, "i").exec(t)?.[1] ?? new RegExp(`(?:${RD})[^0-9]{0,20}${NUM}\\s*(?:${HOURS})`, "i").exec(t)?.[1]);
    const PH = "public holiday|cuti umum|\\bPH\\b|公共假期|hari raya|deepavali|chinese new year|\\bCNY\\b|christmas|krismas|merdeka|national day|hari kebangsaan|malaysia day|hari malaysia|labour day|hari pekerja|开斋节|屠妖节|圣诞节|新年|国庆日";
    f.publicHolidayHours = toNum(new RegExp(`${NUM}\\s*(?:${HOURS})[^.]{0,20}(?:${PH})`, "i").exec(t)?.[1] ?? new RegExp(`(?:${PH})[^0-9]{0,20}${NUM}\\s*(?:${HOURS})`, "i").exec(t)?.[1]);
    f.restDayHoursByDay = readSpecialDayHours(t, RD, f.restDayHours);
    f.publicHolidayHoursByDay = readSpecialDayHours(t, PH, f.publicHolidayHours);
    if (f.restDayHoursByDay) f.restDayHours = f.restDayHoursByDay.reduce((sum, hours) => sum + hours, 0);
    if (f.publicHolidayHoursByDay) f.publicHolidayHours = f.publicHolidayHoursByDay.reduce((sum, hours) => sum + hours, 0);
    if (f.restDayHours || f.publicHolidayHours) {
      const normal = /(?:normal\s+(?:work(?:ing)?\s+)?hours|regular\s+workday|waktu kerja biasa|正常工时)(?:\s+are|\s+is|[:：])?\s*(\d+(?:\.\d{1,2})?)\s*(?:hours?|hrs?|jam|小时)/i.exec(t);
      const n = Number(normal?.[1]);
      if (Number.isFinite(n) && n > 0 && n <= 24) f.normalDayHours = n;
      const unpaid = String.raw`(?:${UNPAID}|none of (?:it|them) was paid)`;
      const both = /\b(?:both (?:unpaid|were unpaid|were not paid)|neither (?:was|were) paid)\b/i.test(t);
      const hasOtherUnpaidClaim = f.otHours !== undefined || f.unpaidSalaryMonths !== undefined || f.unpaidSalaryRm !== undefined;
      const near = (label: string) => new RegExp(String.raw`(?:${label})s?(?:(?!\b(?:overtime|ot|salary|gaji)\b)[^.;。；]){0,55}${unpaid}`, "i").test(t);
      if (f.restDayHours && (both || near(RD) || (!f.publicHolidayHours && !hasOtherUnpaidClaim && new RegExp(unpaid, "i").test(t)))) f.restDayUnpaid = true;
      if (f.publicHolidayHours && (both || near(PH) || (!f.restDayHours && !hasOtherUnpaidClaim && new RegExp(unpaid, "i").test(t)))) f.publicHolidayUnpaid = true;
    }
    // Fines / cuts from salary for lateness, mistakes or damage (EA s.24): "deducted RM200 for being late", "denda lewat RM30", "迟到扣了RM50"
    const FINE = "late(?:ness)?|lewat|lambat|迟到|遲到|mistakes?|silap|kesilapan|damage|rosak|kerosakan|弄坏|penalty|penalti|denda|fines?\\b|罚款|罚";
    // "Late penalty: RM50" (label first, as on payslips) beats "RM9.25 Late…" (an amount from the line before).
    const labelFirst = new RegExp(`(?:${FINE})(?:(?!salary|gaji|薪|底薪|basic)[^0-9\\n.]){0,25}?(?<![A-Za-z])RM\\s?${NUM}`, "i").exec(t);
    const amountFirst = new RegExp(`(?<![A-Za-z])RM\\s?${NUM}(?:(?!RM)[^.\\n:]){0,30}?(?:${FINE})`, "i").exec(t);
    const fineCands = (labelFirst && /[:：]/.test(labelFirst[0]) ? [labelFirst, amountFirst] : [amountFirst, labelFirst])
      .map((m) => toNum(m?.[1]))
      .filter((v): v is number => v !== undefined && v > 0 && v !== f.basicSalaryRm);
    if (fineCands.length && /(deduct|potong|dipotong|扣|penalty|penalti|denda|fine|罚|cut)/i.test(t)) f.penaltyDeductionRm = fineCands[0];
    // Payslip lines: "Overtime (12 hours): RM0.00", "Kerja lebih masa 12 jam: RM0.00"
    if (/(payslip|pay slip|slip gaji|net pay|gaji bersih|工资单|薪资单)/i.test(t)) {
      const otLine = new RegExp(`(?:${OT})[^\\n.:]{0,25}?\\(?${NUM}\\s*(?:${HOURS})\\)?\\s*[:：]?\\s*RM\\s?${NUM}`, "i").exec(t);
      if (otLine) {
        f.otHours = toNum(otLine[1]);
        f.otPaidRm = toNum(otLine[2]);
      }
    }
    if (/(driver|pemandu|lorry|lori|truck|manual|operator|kilang|factory|construction|binaan|labourer|buruh|司机|工厂)/i.test(t)) f.manualOrDriver = true;
    if (/(never|not|tak|tidak|no)\s+(?:\w+\s){0,2}(?:deduct|potong|caruman|contribut)[^.]{0,15}(?:epf|kwsp)|(?:epf|kwsp)[^.]{0,20}(?:not|never|tak|tidak|no)\s+(?:\w+\s)?(?:deduct|paid|potong|dibayar|dicarum)|(?:no|tiada|takde|without)\s+(?:epf|kwsp)/i.test(t)) f.epfNotDeducted = true;
    if (/(lindung|skbbk)/i.test(t)) {
      f.optedOutLindung = /(opt(?:ed|s)?[- ]?out|tarik diri|menarik diri|keluar daripada|退出|விலகி)/i.test(t);
      f.lindungDeductedRm = first(
        toNum(/(?:lindung(?:\s*24\s*jam)?|skbbk)[^.\n]{0,28}(?:deduct\w*|potong\w*|扣)[^0-9\n]{0,10}(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t)?.[1]),
        toNum(/(?:deduct\w*|potong\w*|扣)[^0-9\n]{0,10}(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)[^.\n]{0,24}(?:lindung|skbbk)/i.exec(t)?.[1]),
        money(t, "lindung(?: 24 jam)?|skbbk", 18)
      );
      if (f.lindungDeductedRm !== undefined && f.lindungDeductedRm === f.basicSalaryRm) {
        delete f.lindungDeductedRm;
      }
    }
  }

  if (caseType === "part_time") {
    Object.assign(f, readContributionStatuses(t));
    f.hourlyRateRm =
      toNum(new RegExp(`(?:(?<![A-Za-z])RM)?\\s?${NUM}\\s*(?:\\/\\s*(?:hr|hour|jam)|sejam|per hour|an hour|一小时|每小时)`, "i").exec(t)?.[1]) ??
      numAfter(t, "时薪|時薪|一小时|一小時|每小时|每小時|一个小时|hourly(?:\\s+rate)?|per hour|an hour|kadar sejam|sejam|ஒரு மணி நேரத்திற்கு", 8);
    const MONTH = "sebulan|a month|per month|this month|bulan ni|bulan ini|一个月|这个月|这个月份|本月|மாதம்";
    const WEEK = "a week|per week|seminggu|every week|each week|weekly|一周|每周|வாரம்";
    const DAY = "a day|per day|daily|sehari|每天|一天";
    const monthly = toNum(
      new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:${MONTH})`, "i").exec(t)?.[1] ??
        new RegExp(`(?:${MONTH})[^0-9]{0,8}${NUM}\\s*(?:${HOURS})`, "i").exec(t)?.[1]
    );
    const weekly = toNum(
      new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:${WEEK})`, "i").exec(t)?.[1] ??
        new RegExp(`(?:${WEEK})[^0-9]{0,8}${NUM}\\s*(?:${HOURS})`, "i").exec(t)?.[1]
    );
    f.hoursThisMonth = monthly ?? (weekly !== undefined ? Math.round(weekly * 4.33 * 100) / 100 : undefined);
    f.hoursPerDay = toNum(
      new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:\\/\\s*(?:day|hari|d)|${DAY})`, "i").exec(t)?.[1] ??
        new RegExp(`(?:${DAY})[^0-9]{0,8}${NUM}\\s*(?:${HOURS})`, "i").exec(t)?.[1]
    );
    f.daysWorked = toNum(
      new RegExp(`(?:for|selama|worked)?\\s*${NUM}\\s*(?:${DAYS})`, "i").exec(t)?.[1]
    );
    const ptOtHrs =
      new RegExp(`(?:${OT})[^0-9]{0,20}${NUM}\\s*(?:${HOURS})`, "i").exec(t)?.[1] ??
      new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:of\\s)?(?:${OT})`, "i").exec(t)?.[1];
    f.otHours = toNum(ptOtHrs);
    const hasPtOtMention = new RegExp(OT, "i").test(t);
    const PAID_WORDS = "dapat|dibayar|paid|got|only|cuma|bayar|gave|bagi|只拿|只给|只有|பெற்ற";
    if (hasPtOtMention) {
      f.otPaidRm = first(
        money(t, "for (?:the )?(?:OT|overtime)|OT pay|bayaran OT|加班费", 8),
        toNum(new RegExp(`(?:${PAID_WORDS})${gapRe(14)}(?<![A-Za-z])RM\\s?${NUM}(?![0-9.,]|\\s*(?:\\/|per\\s+(?:hr|hour|jam)\\b|sejam))`, "i").exec(t)?.[1])
      );
      const statesNoOt =
        /\b(?:no\s+pay\s+ot|no\s+ot|tiada\s+ot|tak\s*(?:de\s*|bayar\s*)?ot|without\s+ot|never\s+pay(?:ing)?\s+ot|never\s+paid\s+ot|didn'?t\s+pay\s+ot|not\s+pay(?:ing)?\s+ot)\b/i.test(t) ||
        new RegExp(`(?:${OT})[^.]{0,36}(?:${UNPAID})|(?:${UNPAID})[^.]{0,36}(?:${OT})`, "i").test(t);
      if (f.otPaidRm === undefined && statesNoOt) f.otPaidRm = 0;
    }
    if (
      f.otHours !== undefined &&
      f.daysWorked !== undefined &&
      f.hoursPerDay === undefined &&
      f.daysWorked >= 2 &&
      f.otHours <= 8
    ) {
      const multiDayOt =
        new RegExp(`(?:${OT})[^.]{0,30}${NUM}\\s*(?:${HOURS})[^.]{0,20}(?:(?:a|per)\\s+day\\s+)?(?:for|selama|x|×|\\*)\\s*${NUM}\\s*(?:${DAYS})`, "i").test(t) ||
        new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:of\\s+)?(?:${OT})[^.]{0,20}(?:(?:a|per)\\s+day\\s+)?(?:for|selama|x|×|\\*)\\s*${NUM}\\s*(?:${DAYS})`, "i").test(t);
      if (multiDayOt) {
        f.otHours = Math.round(f.otHours * f.daysWorked * 100) / 100;
      }
    }
    if (/\b(?:event|roadshow|booth|expo|exhibition|acara|festival|konsert|concert)\b|活动/i.test(t)) {
      f.partTimeScope = "event";
      f.bossSetsShifts = true;
    }
    derivePartTimeHours(f);
    if (f.hoursThisMonth === undefined && f.hoursPerDay === undefined) {
      const tNoOt = t
        .replace(new RegExp(`(?:${OT})[^0-9]{0,20}${NUM}\\s*(?:${HOURS})`, "gi"), " ")
        .replace(new RegExp(`${NUM}\\s*(?:${HOURS})\\s*(?:of\\s)?(?:${OT})`, "gi"), " ");
      const standalone = toNum(
        new RegExp(`${NUM}\\s*(?:${HOURS})(?!\\s*(?:\\/\\s*(?:day|hari|d|week|wk|minggu)|${DAY}|${WEEK}))`, "i").exec(tNoOt)?.[1]
      );
      if (standalone !== undefined) f.hoursThisMonth = standalone;
    }
    const shiftControl = readShiftControl(t);
    if (shiftControl !== undefined) {
      f.bossSetsShifts = shiftControl;
    } else if (/(bos|boss|老板|majikan|manager|முதலாளி)[^.]{0,30}(set|tetap|atur|arrange|编|排|shift|syif|roster|போடு|ஷிப்ட்)/i.test(t) || /(shift|syif|roster|排班|编更|ஷிப்ட்)/i.test(t)) {
      f.bossSetsShifts = true;
    }
    if (/freelanc/i.test(t)) f.calledFreelance = true;
    if (/(never|not|tak|tidak|no)\s+(?:\w+\s){0,2}(?:deduct|potong|caruman|contribut)[^.]{0,15}(?:epf|kwsp|socso|perkeso)|(?:no|tiada|takde)\s+(?:epf|kwsp|socso|perkeso)/i.test(t)) f.epfNotDeducted = true;
  }

  if (caseType === "gig_rider") {
    const penM =
      /(?:penalty|penalti|wrongful deduction|potongan salah|potong(?:an)?|deduct\w*|denda|fined|扣款|罚款)[^0-9]{0,16}(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t) ??
      /(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)[^0-9]{0,16}(?:wrongful\s+)?(?:penalty|penalti|deduction|potongan|denda|扣款|罚款)/i.exec(t);
    if (penM) f.penaltyDeductionRm = toNum(penM[1]);
    f.suspensionDays =
      toNum(new RegExp(`(?:gantung|suspend|deactivat|停|இடைநிறுத்த)[^0-9]{0,24}${NUM}\\s*(?:${DAYS})`, "i").exec(t)?.[1]) ??
      toNum(new RegExp(`${NUM}\\s*(?:${DAYS})[^.]{0,20}(?:gantung|suspend|停|இடைநிறுத்த)`, "i").exec(t)?.[1]);
    f.averageDailyEarningsRm =
      toNum(new RegExp(`(?<![A-Za-z])RM\\s?${NUM}\\s*(?:\\/\\s?(?:day|hari)|sehari|a day|per day|daily|每天|一天)`, "i").exec(t)?.[1]) ??
      money(t, "purata|average|daily|每天|一天|தினசரி", 16);
    const rawPending = first(
      money(t, "payout|bayaran|pendapatan|earnings|tertunggak|pending|stuck|sangkut|belum dapat|未付|还没给|没给|欠", 22),
      toNum(new RegExp(`(?<![A-Za-z])RM\\s?${NUM}[^0-9.]{0,20}(?:${UNPAID})`, "i").exec(t)?.[1]),
      toNum(new RegExp(`(?:hasn'?t paid|haven'?t paid|did not pay|didn'?t pay|owes? me|${UNPAID})[^0-9]{0,12}(?<![A-Za-z])RM\\s?${NUM}`, "i").exec(t)?.[1])
    );
    if (
      rawPending !== undefined &&
      (f.penaltyDeductionRm === undefined || rawPending !== f.penaltyDeductionRm) &&
      (f.averageDailyEarningsRm === undefined || rawPending !== f.averageDailyEarningsRm)
    ) {
      f.pendingPayoutRm = rawPending;
    }
    f.daysSinceWorkCompleted = toNum(
      new RegExp(`${NUM}\\s*(?:${DAYS})\\s*(?:lepas|ago|lalu|前)`, "i").exec(t)?.[1] ??
        new RegExp(`(?:stuck|sangkut|tertunggak|pending|overdue|lewat|unpaid|belum dibayar)\\s*(?:for\\s)?${NUM}\\s*(?:${DAYS})`, "i").exec(t)?.[1] ??
        new RegExp(`(?:payout|bayaran|earnings)[^.]{0,30}?${NUM}\\s*(?:${DAYS})`, "i").exec(t)?.[1]
    );
  }

  if (caseType === "gig_rider" || caseType === "freelancer") {
    Object.assign(f, readPaymentTerm(t));
    const ago = new RegExp(`${NUM}\\s*(?:${DAYS})\\s*(?:lepas|ago|lalu|前)`, "i").exec(t)?.[1];
    if (ago !== undefined) f.daysSinceWorkCompleted = toNum(ago);
  }

  if (caseType === "freelancer") {
    f.invoiceAmountRm = toNum(/(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t)?.[1]) ?? numAfter(t, "invoice|invois|发票|விலைப்பட்டியல்", 28);
    f.daysSinceWorkCompleted =
      toNum(new RegExp(`${NUM}\\s*(?:${DAYS})\\s*(?:lepas|ago|lalu|前)`, "i").exec(t)?.[1]) ?? numBefore(t, DAYS);
    if (/(gig platform|platform|fiverr|upwork|freelancer\.com|grab|lalamove|aplikasi|app)/i.test(t)) f.viaPlatform = true;
  }

  if (caseType === "sme") {
    if (/\b(?:lease|tenancy|sewa|rent)\b|租/i.test(t)) {
      f.stampInstrument = "tenancy_workspace";
      f.stampMonthlyRm = money(t, "rent|sewa|a month|per month|sebulan|monthly|租金|月租", 20);
      f.stampYears = toNum(/([0-9]{1,2})[- ]?(?:year|tahun|年)/i.exec(t)?.[1]);
    } else if (/(contract|kontrak|surat tawaran|offer letter|合约|合同)/i.test(t) && /(stamp|setem|印花)/i.test(t)) {
      f.stampInstrument = "employment_contract";
      f.stampMonthlyRm = money(t, "salary|gaji|wage|pay|sebulan|a month|per month|monthly", 20) ?? toNum(/(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t)?.[1]);
    } else if (/(epf|kwsp|socso|perkeso|eis|sip|payroll|staff|worker|pekerja|外劳|员工)/i.test(t)) {
      f.smeForeignWorker = /(foreign|pekerja asing|migrant|外劳|外籍)/i.test(t);
      f.smeWorkerSalaryRm = first(
        money(t, "basic|salary|gaji|wage|pay|worker|staff|pekerja|外劳|员工|底薪|月薪", 24),
        toNum(/(?<![A-Za-z])RM\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t)?.[1])
      );
    }
  }

  (Object.keys(f) as (keyof AgentFacts)[]).forEach((k) => f[k] === undefined && delete f[k]);
  return f;
}

/** Live-mode safety: drop any number the model "extracted" that the user never typed. */
function readShiftControl(text: string): boolean | undefined {
  const yes = /\b(?:bos|boss|employer|majikan|manager)\s+(?:sets?|assigns?|arranges?|controls?|atur|tetapkan)\b[^.;。；]{0,20}\b(?:shifts?|syif|roster)\b|老板(?:安排|决定)(?:我的)?班次/i.test(text);
  const no = /\b(?:bos|boss|employer|majikan|manager)\s+(?:does\s+not|doesn'?t|never|tak|tidak)\s+(?:set|assign|arrange|control|atur|tetapkan)\b[^.;。；]{0,20}\b(?:shifts?|syif|roster)\b|\b(?:set|choose) my own (?:hours|shifts)\b|老板不安排(?:我的)?班次|自己安排班次/i.test(text);
  return yes === no ? undefined : yes;
}

/** A model value must agree with evidence for that field in the selected case. */
export function guardFactsAgainstText(facts: AgentFacts, text: string, caseType = classifyCase(text)): AgentFacts {
  const evidence = extractFacts(text, caseType);
  const out: AgentFacts = {};
  for (const [key, value] of Object.entries(facts)) {
    if (!Object.hasOwn(evidence, key)) continue;
    const found = evidence[key as keyof AgentFacts];
    if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) continue;
    if (typeof found === "boolean") {
      // Some rule defaults help the calculator but don't establish a model claim.
      if (key === "bossSetsShifts" && readShiftControl(text) !== value) continue;
      if (key === "optedOutLindung" && value === false) continue;
    }
    if ((typeof value === "number" || typeof value === "boolean" || typeof value === "string") && found === value) {
      (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

export function missingFacts(caseType: AgentCaseType | null, facts: AgentFacts, hasPayrollFile = false, mentionsOt = false, text = ""): AgentFactKey[] {
  if (!caseType) return ["caseType"];
  const req: AgentFactKey[] = [];
  if (caseType === "employee") {
    const unpaidSal = mentionsUnpaidSalary(text) || facts.unpaidSalaryMonths !== undefined;
    if (!(facts.unpaidSalaryRm !== undefined && facts.unpaidSalaryMonths === undefined && facts.basicSalaryRm === undefined)) {
      req.push("basicSalaryRm");
    }
    if (unpaidSal && facts.unpaidSalaryRm === undefined) req.push("unpaidSalaryMonths");
    if (facts.firedWithoutNotice) req.push("yearsOfService");
    if (mentionsOt || facts.otHours !== undefined || facts.otPaidRm !== undefined) req.push("otHours", "otPaidRm");
    if ((facts.restDayHours ?? 0) > 0) req.push("restDayHoursByDay");
    if ((facts.publicHolidayHours ?? 0) > 0) req.push("publicHolidayHoursByDay");
  }
  if (caseType === "part_time") {
    const ptOt = mentionsOt || facts.otHours !== undefined || facts.otPaidRm !== undefined || (facts.hoursPerDay ?? 0) > 8;
    req.push("hourlyRateRm");
    if (facts.hoursPerDay !== undefined && facts.daysWorked === undefined && facts.hoursThisMonth === undefined) {
      req.push("daysWorked");
    }
    if (ptOt) {
      req.push("otHours", "otPaidRm");
      if (facts.hourlyRateRm !== undefined && facts.hourlyRateRm < MIN_HOURLY_WAGE_2026_RM && facts.hoursThisMonth === undefined && facts.hoursPerDay === undefined) {
        req.push("hoursThisMonth");
      }
    } else {
      req.push("hoursThisMonth", "bossSetsShifts");
    }
  }
  if (caseType === "gig_rider") {
    const suspended = facts.suspensionDays !== undefined || /(suspend|gantung|deactivat|停|இடைநிறுத்த|block|sekat)/i.test(text);
    const hasPenalty = facts.penaltyDeductionRm !== undefined || /(?:penalty|penalti|denda|potong(?:an)?|deduct\w*|fined|扣款|罚款)/i.test(text);
    const payout = !hasPenalty && (facts.pendingPayoutRm !== undefined || /(payout|bayaran|tertunggak|hasn'?t paid|tak bayar|belum bayar|unpaid|owes?\s+(?:me\s+)?RM|pending\s*(?:payout|earnings)|pendapatan\s*(?:tertunggak|belum)|没给|未付)/i.test(text));
    if (hasPenalty) req.push("penaltyDeductionRm");
    if (suspended || (!payout && !hasPenalty)) req.push("suspensionDays", "averageDailyEarningsRm");
    if (payout) req.push("pendingPayoutRm", "daysSinceWorkCompleted");
    if ((payout || (facts.pendingPayoutRm ?? 0) > 0) && facts.hasPaymentTerm) req.push("contractPaymentDays");
  }
  if (caseType === "freelancer") {
    req.push("invoiceAmountRm", "daysSinceWorkCompleted");
    if (facts.hasPaymentTerm) req.push("contractPaymentDays");
  }
  if (caseType === "sme") {
    if (facts.stampInstrument) {
      req.push("stampMonthlyRm");
      if (facts.stampInstrument === "tenancy_workspace") req.push("stampYears");
    } else if (facts.smeWorkerSalaryRm === undefined) {
      req.push("payrollFile");
    }
  }
  return [...new Set(req)].filter((k) => (k === "payrollFile" ? !hasPayrollFile : (facts as Record<string, unknown>)[k] === undefined));
}

type Q = Record<AgentLanguage, string>;
const QUESTIONS: Partial<Record<AgentFactKey, { kind: AgentQuestion["kind"]; text: Q }>> = {
  restDayHoursByDay: { kind: "text", text: { en: "How many hours did you work on each separate rest day? For example: 5, 5, 5, 5.", ms: "Berapa jam anda bekerja pada setiap hari rehat? Contohnya: 5, 5, 5, 5.", zh: "你在每个休息日各工作了几小时？例如：5、5、5、5。", ta: "ஒவ்வொரு ஓய்வு நாளிலும் எத்தனை மணி நேரம் பணிபுரிந்தீர்கள்? உதாரணம்: 5, 5, 5, 5." } },
  publicHolidayHoursByDay: { kind: "text", text: { en: "How many hours did you work on each public holiday? For example: 5, 8.", ms: "Berapa jam anda bekerja pada setiap hari cuti umum? Contohnya: 5, 8.", zh: "你在每个公共假期各工作了几小时？例如：5、8。", ta: "ஒவ்வொரு பொது விடுமுறை நாளிலும் எத்தனை மணி நேரம் பணிபுரிந்தீர்கள்? உதாரணம்: 5, 8." } },
  basicSalaryRm: { kind: "number", text: { en: "What is the basic salary on your payslip?", ms: "Berapakah gaji pokok dalam slip gaji anda?", zh: "你工资单上的底薪是多少？", ta: "உங்கள் சம்பளச் சீட்டில் அடிப்படை சம்பளம் எவ்வளவு?" } },
  unpaidSalaryMonths: { kind: "number", text: { en: "How many months of salary were not paid?", ms: "Berapa bulan gaji anda tidak dibayar?", zh: "你被拖欠了几个月的薪水？", ta: "எத்தனை மாத சம்பளம் கொடுக்கப்படவில்லை?" } },
  yearsOfService: { kind: "number", text: { en: "How many years have you worked with this employer?", ms: "Sudah berapa tahun anda bekerja dengan majikan ini?", zh: "你在这家公司工作了多少年？", ta: "இந்த நிறுவனத்தில் எத்தனை ஆண்டுகள் வேலை செய்தீர்கள்?" } },
  penaltyDeductionRm: { kind: "number", text: { en: "How much was deducted as a penalty (RM)?", ms: "Berapa jumlah penalti yang dipotong (RM)?", zh: "平台扣了你多少罚款（RM）？", ta: "அபராதமாக எவ்வளவு தொகை கழிக்கப்பட்டது (RM)?" } },
  otHours: { kind: "number", text: { en: "How many overtime hours did you work?", ms: "Berapa jam kerja lebih masa anda?", zh: "你加班了多少小时？", ta: "எத்தனை மணி நேரம் கூடுதல் வேலை செய்தீர்கள்?" } },
  otPaidRm: { kind: "number", text: { en: "How much overtime pay did you receive?", ms: "Berapa bayaran OT yang anda terima?", zh: "你收到多少加班费？", ta: "எவ்வளவு கூடுதல் நேர ஊதியம் பெற்றீர்கள்?" } },
  hourlyRateRm: { kind: "number", text: { en: "How much are you paid per hour?", ms: "Berapa gaji anda sejam?", zh: "你的时薪是多少？", ta: "ஒரு மணி நேரத்திற்கு எவ்வளவு சம்பளம்?" } },
  hoursThisMonth: { kind: "number", text: { en: "How many hours did you work this month?", ms: "Berapa jam anda bekerja bulan ini?", zh: "你这个月工作了多少小时？", ta: "இந்த மாதம் எத்தனை மணி நேரம் வேலை செய்தீர்கள்?" } },
  daysWorked: { kind: "number", text: { en: "How many days did you work?", ms: "Berapa hari anda bekerja?", zh: "你工作了几天？", ta: "எத்தனை நாட்கள் வேலை செய்தீர்கள்?" } },
  bossSetsShifts: { kind: "yes_no", text: { en: "Does your boss set your shifts and tell you how to work?", ms: "Adakah bos tetapkan syif dan cara anda bekerja?", zh: "老板会安排你的班次和工作方式吗？", ta: "உங்கள் ஷிப்ட்களையும் வேலை முறையையும் முதலாளி தீர்மானிக்கிறாரா?" } },
  suspensionDays: { kind: "number", text: { en: "How many days has your account been suspended?", ms: "Sudah berapa hari akaun anda digantung?", zh: "你的账号被停了多少天？", ta: "உங்கள் கணக்கு எத்தனை நாட்களாக இடைநிறுத்தப்பட்டுள்ளது?" } },
  averageDailyEarningsRm: { kind: "number", text: { en: "What were your average daily earnings before the suspension?", ms: "Berapa purata pendapatan sehari sebelum digantung?", zh: "被停号前你平均每天赚多少？", ta: "இடைநிறுத்தத்திற்கு முன் உங்கள் சராசரி தினசரி வருமானம் என்ன?" } },
  invoiceAmountRm: { kind: "number", text: { en: "How much is the unpaid invoice?", ms: "Berapa jumlah invois yang belum dibayar?", zh: "未付款的发票金额是多少？", ta: "செலுத்தப்படாத விலைப்பட்டியல் தொகை எவ்வளவு?" } },
  pendingPayoutRm: { kind: "number", text: { en: "How much is the unpaid payout (RM)?", ms: "Berapa jumlah bayaran yang belum diterima (RM)?", zh: "还没收到的收入是多少令吉？", ta: "செலுத்தப்படாத தொகை எவ்வளவு (RM)?" } },
  contractPaymentDays: { kind: "number", text: { en: "How many days after completion does the payment agreement allow? For Net 30, enter 30.", ms: "Berapa hari selepas kerja siap tempoh bayaran yang dipersetujui? Untuk Net 30, masukkan 30.", zh: "协议约定在完工后多少天内付款？如果是 Net 30，请输入 30。", ta: "வேலை முடிந்த பின் எத்தனை நாட்களுக்குள் பணம் வழங்க ஒப்பந்தம் கூறுகிறது? Net 30 என்றால் 30 என உள்ளிடுங்கள்." } },
  stampMonthlyRm: { kind: "number", text: { en: "What is the monthly rent or salary in the document (RM)?", ms: "Berapakah sewa atau gaji bulanan dalam dokumen itu (RM)?", zh: "文件里的月租或月薪是多少令吉？", ta: "ஆவணத்தில் உள்ள மாத வாடகை அல்லது சம்பளம் எவ்வளவு (RM)?" } },
  stampYears: { kind: "number", text: { en: "How many years is the lease?", ms: "Berapa tahun tempoh sewaan?", zh: "租约是几年？", ta: "குத்தகை எத்தனை ஆண்டுகள்?" } },
  daysSinceWorkCompleted: { kind: "number", text: { en: "How many days ago did you finish the work?", ms: "Berapa hari lalu kerja itu siap?", zh: "你完成工作多少天了？", ta: "வேலையை முடித்து எத்தனை நாட்கள் ஆகின்றன?" } },
  payrollFile: { kind: "upload", text: { en: "Please upload this month's payroll (spreadsheet or photo).", ms: "Sila muat naik senarai gaji bulan ini (hamparan atau gambar).", zh: "请上传本月的工资表（表格或照片）。", ta: "இந்த மாத ஊதியப் பட்டியலைப் பதிவேற்றவும் (விரிதாள் அல்லது புகைப்படம்)." } },
  caseType: { kind: "choice", text: { en: "So I check the right things: which one is you?", ms: "Supaya saya semak perkara yang betul, anda yang mana?", zh: "为了检查对的项目，请问你是哪一种？", ta: "சரியானதைச் சரிபார்க்க, நீங்கள் யார்?" } },
};

const CASE_LABELS: Record<AgentCaseType, Q> = {
  employee: { en: "Employee", ms: "Pekerja", zh: "员工", ta: "ஊழியர்" },
  part_time: { en: "Part-time", ms: "Kerja sambilan", zh: "兼职", ta: "பகுதி நேரம்" },
  gig_rider: { en: "Gig rider", ms: "Rider gig", zh: "骑手", ta: "கிக் ரைடர்" },
  freelancer: { en: "Freelancer", ms: "Freelancer", zh: "自由职业者", ta: "சுயதொழில் செய்பவர்" },
  sme: { en: "Business owner", ms: "Pemilik perniagaan", zh: "老板", ta: "தொழில் உரிமையாளர்" },
};

export function buildQuestions(keys: AgentFactKey[], lang: AgentLanguage): AgentQuestion[] {
  return keys.flatMap((key) => {
    const q = QUESTIONS[key];
    if (!q) return [];
    const question: AgentQuestion = { key, kind: q.kind, text: q.text[lang] };
    if (key === "caseType") {
      question.options = (Object.keys(CASE_LABELS) as AgentCaseType[]).map((v) => ({ value: v, label: CASE_LABELS[v][lang] }));
    }
    if (q.kind === "yes_no") {
      const yes = { en: "Yes", ms: "Ya", zh: "是", ta: "ஆம்" }[lang];
      const no = { en: "No", ms: "Tidak", zh: "不是", ta: "இல்லை" }[lang];
      question.options = [{ value: "true", label: yes }, { value: "false", label: no }];
    }
    return [question];
  });
}

/** Merge follow-up answers (strings from the UI) into facts. */
/** Answers that are negative numbers (e.g. "-500"): rejected, so the question is asked again. */
export function invalidAnswerKeys(answers: Record<string, unknown> | undefined): string[] {
  if (!answers) return [];
  return Object.entries(answers)
    .filter(([k, raw]) => !["caseType", "payrollFile", "counterpartyName", "bossSetsShifts", "optedOutLindung", "hasPaymentTerm"].includes(k) && /^\s*(?:RM\s?)?-\s?\d/i.test(String(raw ?? "")))
    .map(([k]) => k);
}

export function applyAnswers(facts: AgentFacts, answers: Record<string, unknown> | undefined): AgentFacts {
  if (!answers) return facts;
  const bad = new Set(invalidAnswerKeys(answers));
  const out: AgentFacts = { ...facts };
  for (const [k, raw] of Object.entries(answers)) {
    if (k === "caseType" || k === "payrollFile" || raw === undefined || raw === "" || bad.has(k)) continue;
    if (k === "restDayHoursByDay" || k === "publicHolidayHoursByDay") {
      const hours = readDayHoursList(raw);
      if (hours) {
        out[k] = hours;
        out[k === "restDayHoursByDay" ? "restDayHours" : "publicHolidayHours"] = hours.reduce((sum, day) => sum + day, 0);
      }
      continue;
    }
    if (k === "epfStatus" || k === "socsoStatus") {
      if (raw === "paid" || raw === "unpaid" || raw === "unknown") out[k] = raw;
      continue;
    }
    if (k === "bossSetsShifts" || k === "optedOutLindung" || k === "hasPaymentTerm") {
      (out as Record<string, unknown>)[k] = raw === true || raw === "true";
    } else if (k === "counterpartyName") {
      out.counterpartyName = String(raw).slice(0, 80);
    } else {
      const cleaned = String(raw).replace(/[^0-9.]/g, "");
      const n = Number(cleaned);
      if (k === "contractPaymentDays" && (!/^\d{1,3}$/.test(String(raw).trim()) || n < 1)) continue;
      if (cleaned !== "" && Number.isFinite(n)) (out as Record<string, unknown>)[k] = n;
    }
  }
  return derivePartTimeHours(out);
}
