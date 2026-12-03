import { STATUTORY_CONSTANTS_2026 } from "@/data/statutory-2026/rules";
import {
  auditEmployeePayroll,
  calculateEpfContributions,
  calculateSocsoAndEis,
} from "@/lib/engines/payrollEngine";
import { auditPartTimePay } from "@/lib/engines/partTimeEngine";
import { auditGigCase } from "@/lib/engines/gigEngine";
import { calculateStampDuty2026 } from "@/lib/engines/stampDutyEngine";
import { checkAmountsPreserved } from "@/lib/agent/report";
import { hasNegativeNumber } from "@/lib/agent/understand";
import type {
  StaffCaseFacts,
  StaffCategory,
  StaffGreetingResponse,
  StaffLang,
  StaffLocation,
  StaffNarration,
  StaffReportData,
  StaffReportLineItem,
  StaffSubIssue,
  StaffSummaryChip,
  StaffTurnRequest,
  StaffTurnResponse,
} from "./types";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtMoney = (n: number) =>
  n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rmText = (n: number) => `RM${fmtMoney(n)}`;

const DISCLAIMER: Record<StaffLang, string> = {
  en: "This virtual helper calculates estimates under Malaysian labour & statutory rules from the details you confirm — it is guidance, not formal legal representation. Always check details before sending.",
  ms: "Pembantu maya ini mengira anggaran mengikut undang-undang buruh & statutori Malaysia berdasarkan maklumat yang anda sahkan — ini ialah panduan, bukan nasihat guaman rasmi. Semak butiran sebelum menghantar.",
};

const NEGATIVE_WARNING: Record<StaffLang, string> = {
  en: "Amounts, hours, and days cannot be negative, so I ignored that negative number. Please enter 0 or more.",
  ms: "Jumlah, jam, dan hari tidak boleh negatif, jadi nombor negatif itu diabaikan. Sila masukkan 0 atau lebih.",
};

const CATEGORY_LABELS: Record<StaffCategory, Record<StaffLang, string>> = {
  worker: { en: "1. Worker / Employee", ms: "1. Pekerja / Staf" },
  gig_rider: { en: "2. Gig Rider (Act 872)", ms: "2. Rider Gig (Akta 872)" },
  freelancer: { en: "3. Freelancer", ms: "3. Pekerja Bebas (Freelancer)" },
  sme: { en: "4. SME / Business Owner", ms: "4. Majikan / Pemilik PKS" },
  unclassified: { en: "Identifying Category", ms: "Mengenal Pasti Kategori" },
};

export function getStaffGreeting(lang: StaffLang): StaffGreetingResponse {
  if (lang === "ms") {
    return {
      lang: "ms",
      greetingText:
        "Hai, saya Hakku — pembantu hak kerja anda. Saya bantu 4 kategori: (1) Pekerja, (2) Rider Gig, (3) Freelancer, dan (4) Majikan PKS. Pilih kategori anda atau taip masalah anda — saya akan tanya soalan terperinci sebelum membuat keputusan.",
      chips: [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "2. Rider Gig — bayaran lewat / gantung akaun",
        "3. Freelancer — invois klien tertunggak",
        "4. Majikan PKS — KWSP/PERKESO atau duti setem",
      ],
    };
  }
  return {
    lang: "en",
    greetingText:
      "Hi, I'm Hakku — your virtual workplace rights helper. I cover 4 categories: (1) Worker / Employee, (2) Gig Rider, (3) Freelancer, and (4) SME Owner. Pick your category or type your issue — I'll ask careful follow-up questions so we never misclassify your case.",
    chips: [
      "1. Worker — unpaid salary, OT, or part-time",
      "2. Gig Rider — late payout or suspension",
      "3. Freelancer — unpaid client invoice",
      "4. SME Owner — EPF/PERKESO or stamp duty",
    ],
  };
}

/** Scrub likely NRIC, bank account, and phone patterns before transmitting user text to cloud LLMs. */
export function scrubPiiText(text: string): string {
  return text
    .replace(/\b\d{6}-?\d{2}-?\d{4}\b/g, "[IC_REDACTED]")
    .replace(/\b(?:\+?60|0)1[0-9]-?\d{7,8}\b/g, "[PHONE_REDACTED]")
    .replace(/\b\d{10,16}\b/g, "[ACCOUNT_REDACTED]");
}

function dropNegatives(text: string): string {
  return text
    .replace(/((?<![A-Za-z])RM\s?)-\s?[0-9][0-9,]*(?:\.[0-9]+)?/gi, "$1 ? ")
    .replace(/(^|[\s(:=])-\s?[0-9][0-9,]*(?:\.[0-9]+)?/g, "$1 ? ");
}

function expandShorthandAmounts(text: string): string {
  const cjkUnitNums: Record<string, string> = {
    一: "1",
    二: "2",
    两: "2",
    三: "3",
    四: "4",
    五: "5",
    六: "6",
    七: "7",
    八: "8",
    九: "9",
    十: "10",
  };
  return text
    .replace(/马币\s*/g, "RM")
    .replace(/(一|二|两|三|四|五|六|七|八|九|十)\s*(?=(?:个月|年|天|个?小时|钟头|倍))/g, (_, ch) => cjkUnitNums[ch] ?? ch)
    .replace(
      /(?<![A-Za-z0-9-])(?:(rm\s*)|(?<![A-Za-z]))(\d+(?:\.\d{1,2})?)k\b/gi,
      (full, _rmPrefix, numStr) => {
        const n = Number(numStr);
        if (!Number.isFinite(n) || n < 0.5 || n > 500) return full;
        return `RM${Math.round(n * 1000)}`;
      }
    );
}

type UserTone = "distressed" | "frustrated" | "uncertain" | "neutral";

function detectUserTone(rawText: string): UserTone {
  const t = rawText.toLowerCase();
  if (
    /(panic|panicking|desperate|scared|worried|crying|stressed|rent to pay|bills|urgent|emergency|tolong saya|stres|risau|bimbang|terdesak|tak tahu nak buat apa|baru kena buang|kena pecat|救命|帮帮我|很焦虑|压力很大|房租|急用钱|突然被炒|walao|mati lah|takut|pening kepala)/i.test(
      t
    )
  ) {
    return "distressed";
  }
  if (
    /(\bwtf\b|stupid|ridiculous|unfair|scam|cheat(?:ing)?|nonsense|fed up|pissed|angry|furious|geram|bengang|melampau|kurang ajar|tipu|bodoh|sakit hati|gila|!!!|太过分|骗子|无良|欺负人|气死|垃圾|坑人|\bsial\b|geram gila|melampau gila)/i.test(
      t
    )
  ) {
    return "frustrated";
  }
  if (
    /(not sure|is this legal|is it legal|allowed to|can they|am i entitled|tak pasti|boleh ke|sah ke|betul ke|legal ke|patut ke|macam mana|合不合法|合法吗|这样对吗|可以吗|不确定|请问这样|legal anot|can or not|ok anot|valid anot|boleh tak)/i.test(
      t
    )
  ) {
    return "uncertain";
  }
  return "neutral";
}

function applyTonePrefix(lang: StaffLang, tone: UserTone, replyText: string, hasWarning: boolean): string {
  if (hasWarning || tone === "neutral") return replyText;
  if (/^(I'm sorry|That sounds|Good question|Maaf anda|Memang mengecewakan|Soalan yang bagus)/i.test(replyText)) {
    return replyText;
  }
  const prefixes: Record<Exclude<UserTone, "neutral">, Record<StaffLang, string>> = {
    distressed: {
      en: "I'm sorry you're going through this — take a breath, we'll sort out your exact rights step by step. ",
      ms: "Maaf anda terpaksa lalui perkara ini — jangan risau, kita semak hak anda satu per satu dengan tenang. ",
    },
    frustrated: {
      en: "That sounds really frustrating — let's pin down the exact numbers so you have solid grounds. ",
      ms: "Memang mengecewakan bila berlaku begini — mari kita kira jumlah tepat supaya tuntutan anda kukuh. ",
    },
    uncertain: {
      en: "Good question — let's check the exact Malaysian rule for your situation. ",
      ms: "Soalan yang bagus — mari kita semak peraturan rasmi Malaysia untuk kes anda. ",
    },
  };
  return `${prefixes[tone][lang]}${replyText}`;
}

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  sifar: 0,
  one: 1,
  satu: 1,
  two: 2,
  dua: 2,
  three: 3,
  tiga: 3,
  four: 4,
  empat: 4,
  five: 5,
  lima: 5,
  six: 6,
  enam: 6,
};

const PLATFORMS = [
  "Grab",
  "Foodpanda",
  "ShopeeFood",
  "Lalamove",
  "AirAsia Ride",
  "Maxim",
  "inDrive",
  "GoGet",
  "Fiverr",
  "Upwork",
];

function toNum(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

type HourlyRateParse = { value?: number; ambiguous: boolean; mentioned: boolean };

function parseHourlyRateCorrection(text: string): HourlyRateParse {
  const input = text.replace(/(?:below|under|bawah|di bawah|minimum(?:\s+rate)?(?:\s+of)?|<|<=)\s*rm\s?8\.72(?:\s*(?:\/\s*(?:hr|hour|jam)|per hour|an hour|sejam))?/gi, "");
  const rateContext = /hourly\s+rate|kadar\s+sejam|gaji\s+sejam|per\s+hour|an\s+hour|\/\s*(?:hr|hour)\b|sejam|时薪|每小时|小时工资/i.test(input);
  if (!rateContext) return { ambiguous: false, mentioned: false };
  if (/\b\d+(?:\.\d{1,2})?\s*(?:\bor\b|\batau\b|或者|或)\s*(?:rm\s*)?\d+(?:\.\d{1,2})?.{0,20}(?:per hour|an hour|\/\s*hr)\b/i.test(input) ||
      /(?:hourly\s+rate|kadar\s+sejam|gaji\s+sejam|时薪|每小时).{0,60}(?:rm\s*)?\d+(?:\.\d{1,2})?\s*(?:\bor\b|\batau\b|或者|或)\s*(?:rm\s*)?\d+(?:\.\d{1,2})?/i.test(input) ||
      /(?:hourly\s+rate|kadar\s+sejam|gaji\s+sejam|时薪|每小时).{0,45}(?:rm\s*)?\d+(?:\.\d{1,2})?.{0,16}(?:(?:not sure|unsure).{0,18}(?:which rate|if.{0,12}(?:correct|right|rate)|whether.{0,12}(?:correct|right|rate))|tak pasti.{0,12}(?:kadar|betul|benar)|(?:不确定|不知道).{0,10}(?:哪个|是不是|对不对|正确|时薪))/i.test(input)) {
    return { ambiguous: true, mentioned: true };
  }
  if (/\bwhat(?:'s| is) the minimum hourly rate\b/i.test(input) && !/my hourly rate|i (?:get|am paid|earn)|paid\s+rm/i.test(input)) {
    return { ambiguous: false, mentioned: false };
  }
  if (/\brm\s*(?:\d+(?:\.\d+){2,}|\.\d+|\d+(?:\.\d+)?[eE][+-]?\d+)\b/i.test(input)) return { ambiguous: true, mentioned: true };

  const numberRe = /(?:rm\s*)?(-?\d+(?:\.\d+)?)(?!\d|\.\d|[eE][+-]?\d)/gi;
  const candidates: Array<{ value: number; start: number; end: number; raw: string }> = [];
  for (const match of input.matchAll(numberRe)) {
    const raw = match[1];
    const value = Number(raw);
    const start = match.index ?? 0;
    const prefix = input.slice(Math.max(0, start - 55), start);
    const previous = candidates[candidates.length - 1];
    const betweenPrevious = previous ? input.slice(previous.end, start) : "";
    const linkedToPrevious = Boolean(previous && betweenPrevious.length <= 40 && /\b(?:and|or|to|not|now|sorry|instead|actually|it is)\b|不是|而是|而不是|现在|更正|说错|应该/i.test(betweenPrevious));
    const trailing = input.slice(start + match[0].length);
    if (/^\s*(?:hours?|hrs?|h\b|jam\b|个?小时|钟头|days?|hari|天)/i.test(trailing)) continue;
    if (/^\s*(?:worked|bekerja|工作)/i.test(trailing)) continue;
    const tiedToRate =
      linkedToPrevious ||
      /(?:hourly\s+rate|kadar\s+sejam|gaji\s+sejam|时薪|每小时|小时工资|rate\s+(?:is|was|changed|should)|bayar\s+me|pay\s+me|paid|it is|it's|sebenarnya|其实|sekarang|sorry|now|instead|should\s+be|应该|说错|更正|而不是|不是|其实是)\D{0,24}(?:rm\s*)?$/i.test(prefix) ||
      /^\s*(?:\/\s*(?:hr|hour)\b|per\s+hour|an\s+hour|sejam|每小时|一小时)/i.test(trailing);
    if (!tiedToRate) continue;
    if (!Number.isFinite(value) || value < 0 || value > 100_000 || !/^\d+(?:\.\d{1,2})?$/.test(raw)) {
      return { ambiguous: true, mentioned: true };
    }
    if (value > 200) return { ambiguous: true, mentioned: true };
    candidates.push({ value, start, end: start + match[0].length, raw });
  }
  if (candidates.length === 0) {
    return input !== text
      ? { ambiguous: false, mentioned: false }
      : { ambiguous: true, mentioned: true };
  }
  const textLower = input.toLowerCase();
  const notIdx = Math.max(textLower.lastIndexOf(" not "), textLower.lastIndexOf("不是"), textLower.lastIndexOf("而不是"));
  // Negated values are not corrections; resolve explicit "not old, it is new" to the affirmative value.
  if (notIdx >= 0) {
    const preceding = candidates.filter((c) => c.end <= notIdx);
    const following = candidates.filter((c) => c.start > notIdx);
    if (following.length && /(?:it is|it'?s|而是|其实是|应该是)/i.test(input.slice(notIdx))) {
      return { value: candidates[candidates.length - 1].value, ambiguous: false, mentioned: true };
    }
    if (preceding.length) return { value: preceding[preceding.length - 1].value, ambiguous: false, mentioned: true };
    return { ambiguous: true, mentioned: true };
  }
  if (candidates.length === 1) return { value: candidates[0].value, ambiguous: false, mentioned: true };
  const explicitNewValue = /(?:should\s+be|sebenarnya|sekarang|其实是|应该是|应该为|时薪应该是)\s*(?:rm\s*)?(\d+(?:\.\d{1,2})?)/i.exec(input);
  if (explicitNewValue) return { value: Number(explicitNewValue[1]), ambiguous: false, mentioned: true };
  if (/(?:now|instead|sorry|correction|actually|changed\s+from|from\s+.{1,20}\s+to|silap|maaf|说错|更正)/i.test(input)) {
    return { value: candidates[candidates.length - 1].value, ambiguous: false, mentioned: true };
  }
  return { ambiguous: true, mentioned: true };
}

function parseHourlyRate(text: string): number | undefined {
  return parseHourlyRateCorrection(text).value;
}

const UNPAID_WAGES_CUE_RE =
  /(stop coming|jangan datang|fired|terminated|diberhentikan|dibuang kerja|buang kerja|kena fired|kena sack|kena buang|kena pecat|kena terminate|without notice|tanpa notis|unpaid monthly|monthly salary|gaji tertunggak|ganti notis|拖欠工资|欠薪|没发工资|被炒|炒鱿鱼|被辞退|被解雇|没给通知|无通知|叫我不用来|months?\s+(?:of\s+)?(?:unpaid|not paid|never pay|owe[ds]?)|(?:一|二|两|三|四|\d+)\s*个月.{0,12}(?:没发|没给|拖欠)|(?:dua|two|tiga|three|empat|four|satu|one|\d+)\s+(?:bulan|months?).{0,30}(?:unpaid|not paid|never pay|haven'?t paid|hasn'?t paid|didn'?t pay|tak bayar|tak dibayar|tidak dibayar|belum bayar|belum dibayar)|(?:unpaid|not paid|never pay|haven'?t paid|hasn'?t paid|didn'?t pay|tak bayar|tak dibayar|tidak dibayar|belum bayar).{0,30}(?:dua|two|tiga|three|empat|four|satu|one|\d+)\s*(?:bulan|months?))/i;

/** Classify into the 4 Hakku categories + whether category was unambiguously confirmed. */
export function classifyStaffCategory(
  rawText: string,
  prevCategory?: StaffCategory | null,
  prevFacts?: StaffCaseFacts
): { category: StaffCategory; confirmed: boolean; subIssue?: StaffSubIssue } {
  const t = rawText.toLowerCase().trim();
  const wantsCategorySwitch =
    /(?:actually|sorry|sebenarnya|maaf)[\s,]*(?:i'?m|i am|saya)?\s*(?:a\s+|an\s+|the\s+)?(?:boss|employer|majikan|sme|freelancer|pekerja bebas|rider|gig|worker|pekerja)/i.test(
      t
    );

  // If already inside a confirmed category, keep it unless the user explicitly switches categories via numbered menu selection (1. / 2. / 3. / 4., NOT decimals like 4.5!) or explicit correction.
  if (
    prevCategory &&
    prevCategory !== "unclassified" &&
    prevFacts?.categoryConfirmed &&
    !/^[1-4]\.(?!\d)/.test(t) &&
    !wantsCategorySwitch
  ) {
    return { category: prevCategory, confirmed: true, subIssue: prevFacts.subIssue };
  }

  // Explicit category button selections or crystal-clear cues
  if (/^1\.(?!\d)|full[- ]?time worker|part[- ]?time.*worker|worker \/ employee|pekerja \/ staf|i(?:'?m| am) a worker|saya pekerja|worker\s*[—–-]|sebenarnya.*(?:worker|pekerja)/i.test(t)) {
    const isUmbrellaWorkerChip = /(?:or|atau)\s*(?:part[- ]?time|kerja sambilan)/i.test(t);
    const sub: StaffSubIssue | undefined = isUmbrellaWorkerChip
      ? prevFacts?.subIssue
      : /part[- ]?time|sambilan|兼职|临时工|钟点工|时薪/i.test(t)
        ? "part_time_hourly"
        : /ot|overtime|lebih masa|payslip|slip|加班/i.test(t)
          ? "unpaid_ot_minwage"
          : /salary|gaji|fired|notis|notice|欠薪|被炒|没发工资/i.test(t)
            ? "unpaid_wages_termination"
            : prevFacts?.subIssue;
    return { category: "worker", confirmed: true, subIssue: sub };
  }

  if (
    /^2\.(?!\d)|gig rider|rider gig|grab(?:food|car|express|mart)?|food ?panda|lala ?move|shopee ?food|airasia ride|maxim|p-hailing|penghantar|\brider\b|外卖|骑手|送餐|跑腿|外送/i.test(
      t
    ) ||
    (!/\b(?:invoice|invois)\b|发票|账单/i.test(t) &&
      (/\b(?:in ?drive|goget)\b/i.test(t) ||
        /(?:kena ban|banned|account blocked|account locked|akaun disekat|wallet frozen|cashout sangkut|duit sangkut|封号|停权|提现失败|没到账)/i.test(t) ||
        /(?:suspend\w*|gantung|digantung).{0,32}(?:day|hari|per day|sehari|average|purata)/i.test(t)))
  ) {
    return { category: "gig_rider", confirmed: true, subIssue: "gig_payout_suspension" };
  }

  if (
    /^3\.(?!\d)|freelancer|pekerja bebas|client invoice|invois klien|invois pelanggan|\binvoice\b|\binvois\b|\bklien\b|\bclient\b|client ghosted|client mia|klien senyap|klien lari|klien tak bayar|customer didn't pay|customer never pay|freelance job|buat projek|design job|video edit|website project|自由职业|自由工作者|接私活|接案|外包|设计费|尾款|发票|账单|甲方|客户拖欠|客户跑路|客户没付|客户不给钱/i.test(
      t
    )
  ) {
    return { category: "freelancer", confirmed: true, subIssue: "freelance_invoice" };
  }

  if (
    /^4\.(?!\d)|sme|business owner|pemilik pks|majikan|i'?m the boss|i am the boss|saya majikan|saya bos|my staff|staf saya|pekerja saya|hire staff|new staff|baru ambik staf|ambik pekerja|calculate epf|kira kwsp|kira perkeso|foreign worker|pekerja asing|stamp duty|duti setem|stamping fee|matikan setem|setem hasil|tenancy|sewa kedai|kedai sewa|shop lot|office rental|sewa ofis|employer|boss here|bos sini|我是老板|做老板|当老板|我开店|雇主|我的.*员工|我请的.*员工|给员工|员工公积金|发工资给|公司租约|店铺租金|店租|办公室租金|印花税|雇佣合同|雇佣合约|外劳|外籍员工/i.test(
      t
    )
  ) {
    const isUmbrellaSmeChip = /(?:or|atau)\s*(?:stamp duty|duti setem)/i.test(t);
    const hasPayrollChoicePrompt = /(?:local or foreign|tempatan atau asing)/i.test(t);
    const sub: StaffSubIssue | undefined = isUmbrellaSmeChip
      ? prevFacts?.subIssue
      : /(stamp|setem|lease|tenancy|sewa|contract|kontrak|租约|店租|租金|办公室|印花税|雇佣合同|雇佣合约)/i.test(t)
        ? "sme_stamp_duty"
        : /(both local & foreign|mixed|kedua-dua|tempatan & asing|本地和外劳|本地和外籍|都有)/i.test(t) && !hasPayrollChoicePrompt
          ? "sme_payroll_mixed"
          : /(foreign worker|pekerja asing|外劳|外籍)/i.test(t) && !hasPayrollChoicePrompt
            ? "sme_payroll_foreign"
            : /(malaysian citizen|local staff|warganegara|本地员工|本地人)/i.test(t) && !hasPayrollChoicePrompt
              ? "sme_payroll_local"
              : prevFacts?.subIssue;
    return { category: "sme", confirmed: true, subIssue: sub };
  }

  // If already inside a confirmed category, preserve it on follow-up replies!
  if (prevCategory && prevCategory !== "unclassified" && prevFacts?.categoryConfirmed) {
    return { category: prevCategory, confirmed: true, subIssue: prevFacts.subIssue };
  }

  // Ambiguous short complaints like "no pay ot", "ot tak bayar" -> do NOT lock role until user confirms worker vs employer!
  if (/^(no pay ot|unpaid ot|ot tak bayar|ot tidak dibayar|tak bayar ot|overtime|gaji tak bayar)$/i.test(t)) {
    return { category: "worker", confirmed: false, subIssue: "unpaid_ot_minwage" };
  }

  // Rich worker descriptions clearly written from a worker perspective (including Chinese "我老板..."/"加班费"/"欠薪"!)
  if (
    /(my boss|bos saya|i haven't been paid|i worked|i work at|kerja kat|my basic|saya (?:bekerja|kerja)|gaji saya|gaji pokok|gaji asas|slip gaji|part[- ]?time|sambilan|sejam|per hour|rm\s?\d+(?:\.\d{1,2})?\s*\/\s*(?:hr|hour|jam)|event crew|boss sets shifts|bos tetap syif|diberhentikan|dibuang kerja|buang kerja|kena fired|kena sack|kena buang|kena pecat|kena terminate|bos suruh berhenti|tak payah datang|tahan gaji|hold my salary|delay gaji|gaji lambat|belum masuk gaji|never pay ot|no ot pay|takde ot|underpaid|gaji bawah 1700|potong gaji|cut my pay|stop coming|jangan datang|tanpa notis|without notice|我老板|老板欠|老板没给|老板不给|老板炒|老板拖欠|被炒|炒鱿鱼|被辞退|被解雇|没给通知|加班费|加班|超时工作|拖欠工资|欠薪|没发工资|最低薪金|最低工资|兼职|临时工|钟点工|时薪|每小时|底薪|月薪|没交公积金)/i.test(
      t
    )
  ) {
    const sub: StaffSubIssue = /(part[- ]?time|sambilan|sejam|per hour|\/\s?(hr|hour|jam)|event crew|兼职|临时工|钟点工|时薪|每小时|一小时)/i.test(t)
      ? "part_time_hourly"
      : UNPAID_WAGES_CUE_RE.test(t)
        ? "unpaid_wages_termination"
        : "unpaid_ot_minwage";
    return { category: "worker", confirmed: true, subIssue: sub };
  }

  // Fallback partial signal ("ot", "salary", "gaji") without enough context -> ask before guessing!
  if (/(\bot\b|overtime|lebih masa|salary|gaji|min wage)/i.test(t)) {
    return { category: "worker", confirmed: false, subIssue: "unpaid_ot_minwage" };
  }

  return { category: prevCategory ?? "unclassified", confirmed: Boolean(prevFacts?.categoryConfirmed) };
}

type MissingFieldKey =
  | "categoryConfirmed"
  | "subIssue"
  | "location"
  | "hourlyRateRm"
  | "hoursThisMonth"
  | "daysWorked"
  | "bossSetsShifts"
  | "basicSalaryRm"
  | "unpaidMonths"
  | "terminatedWithoutNotice"
  | "yearsOfService"
  | "manualOrDriver"
  | "otType"
  | "otHours"
  | "otPaidRm"
  | "extraChecked"
  | "riderIssue"
  | "pendingPayoutRm"
  | "daysSinceWorkCompleted"
  | "suspensionDays"
  | "averageDailyEarningsRm"
  | "inquiryOutcome"
  | "suspensionAlreadyPaidRm"
  | "hiredVia"
  | "invoiceAmountRm"
  | "hasPaymentTerm"
  | "smeFocus"
  | "staffCitizenship"
  | "staffBasicSalaryRm"
  | "stampMonthlyRm"
  | "stampYears"
  | "signedDaysAgo";

function getMissingField(category: StaffCategory, f: StaffCaseFacts): MissingFieldKey | null {
  if (category === "unclassified" || !f.categoryConfirmed) {
    return "categoryConfirmed";
  }

  if (category === "worker") {
    if (!f.subIssue || f.subIssue === "unknown") return "subIssue";
    if (!f.location) return "location";

    if (f.subIssue === "part_time_hourly") {
      if (f.hourlyRateRm === undefined) return "hourlyRateRm";
      if (f.hoursPerDay !== undefined && f.hoursThisMonth === undefined) return "daysWorked";
      if (f.hoursThisMonth === undefined) return "hoursThisMonth";
      if (f.bossSetsShifts === undefined) return "bossSetsShifts";
      return null;
    }

    if (f.subIssue === "unpaid_wages_termination") {
      if (f.basicSalaryRm === undefined) return "basicSalaryRm";
      if (f.unpaidMonths === undefined) return "unpaidMonths";
      if (f.terminatedWithoutNotice === undefined) return "terminatedWithoutNotice";
      if (f.terminatedWithoutNotice === true && f.noticeWeeks === undefined) return "yearsOfService";
      return null;
    }

    // unpaid_ot_minwage
    if (f.basicSalaryRm === undefined) return "basicSalaryRm";
    if (f.basicSalaryRm > STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm && f.manualOrDriver === undefined) {
      return "manualOrDriver";
    }
    if (!f.otType) return "otType";
    if (f.otHours === undefined) return "otHours";
    if (f.manualOrDriver !== false) {
      if (f.otPaidRm === undefined) return "otPaidRm";
      if (!f.extraChecked) return "extraChecked";
    }
    return null;
  }

  if (category === "gig_rider") {
    if (!f.riderIssue) return "riderIssue";
    if (f.riderIssue === "payout" || f.riderIssue === "both") {
      if (f.pendingPayoutRm === undefined) return "pendingPayoutRm";
      if (f.daysSinceWorkCompleted === undefined) return "daysSinceWorkCompleted";
    }
    if (f.riderIssue === "suspension" || f.riderIssue === "both") {
      if (f.suspensionDays === undefined) return "suspensionDays";
      if (f.averageDailyEarningsRm === undefined) return "averageDailyEarningsRm";
      if (!f.inquiryOutcome) return "inquiryOutcome";
      if (f.suspensionAlreadyPaidRm === undefined) return "suspensionAlreadyPaidRm";
    }
    return null;
  }

  if (category === "freelancer") {
    if (!f.hiredVia) return "hiredVia";
    if (f.invoiceAmountRm === undefined) return "invoiceAmountRm";
    if (f.hasPaymentTerm === undefined) return "hasPaymentTerm";
    if (f.daysSinceWorkCompleted === undefined) return "daysSinceWorkCompleted";
    return null;
  }

  if (category === "sme") {
    if (!f.smeFocus) return "smeFocus";
    if (f.smeFocus === "payroll") {
      if (!f.staffCitizenship) return "staffCitizenship";
      if (f.staffBasicSalaryRm === undefined) return "staffBasicSalaryRm";
      return null;
    }
    if (f.smeFocus === "stamp_lease") {
      if (f.stampMonthlyRm === undefined) return "stampMonthlyRm";
      if (f.stampYears === undefined) return "stampYears";
      if (f.signedDaysAgo === undefined) return "signedDaysAgo";
      return null;
    }
    // stamp_contract
    if (f.stampMonthlyRm === undefined) return "stampMonthlyRm";
    if (f.signedDaysAgo === undefined) return "signedDaysAgo";
    return null;
  }

  return "categoryConfirmed";
}

function countRemainingFields(category: StaffCategory, f: StaffCaseFacts): number {
  if (category === "unclassified" || !f.categoryConfirmed) {
    return 5;
  }
  if (category === "worker") {
    if (!f.subIssue || f.subIssue === "unknown") return 5;
    let rem = f.location ? 0 : 1;
    if (f.subIssue === "part_time_hourly") {
      if (f.hourlyRateRm === undefined) rem += 1;
      if (f.hoursThisMonth === undefined) rem += 1;
      if (f.bossSetsShifts === undefined) rem += 1;
      return rem;
    }
    if (f.subIssue === "unpaid_wages_termination") {
      if (f.basicSalaryRm === undefined) rem += 1;
      if (f.unpaidMonths === undefined) rem += 1;
      if (f.terminatedWithoutNotice === undefined) rem += 1;
      if (f.terminatedWithoutNotice === true && f.noticeWeeks === undefined) rem += 1;
      return rem;
    }
    if (f.basicSalaryRm === undefined) rem += 1;
    if (f.basicSalaryRm !== undefined && f.basicSalaryRm > STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm && f.manualOrDriver === undefined) {
      rem += 1;
    }
    if (!f.otType) rem += 1;
    if (f.otHours === undefined) rem += 1;
    if (f.manualOrDriver !== false) {
      if (f.otPaidRm === undefined) rem += 1;
      if (!f.extraChecked) rem += 1;
    }
    return rem;
  }
  if (category === "gig_rider") {
    if (!f.riderIssue) return 4;
    let rem = 0;
    if (f.riderIssue === "payout" || f.riderIssue === "both") {
      if (f.pendingPayoutRm === undefined) rem += 1;
      if (f.daysSinceWorkCompleted === undefined) rem += 1;
    }
    if (f.riderIssue === "suspension" || f.riderIssue === "both") {
      if (f.suspensionDays === undefined) rem += 1;
      if (f.averageDailyEarningsRm === undefined) rem += 1;
      if (!f.inquiryOutcome) rem += 1;
      if (f.suspensionAlreadyPaidRm === undefined) rem += 1;
    }
    return rem;
  }
  if (category === "freelancer") {
    let rem = 0;
    if (!f.hiredVia) rem += 1;
    if (f.invoiceAmountRm === undefined) rem += 1;
    if (f.hasPaymentTerm === undefined) rem += 1;
    if (f.daysSinceWorkCompleted === undefined) rem += 1;
    return rem;
  }
  if (!f.smeFocus) return 3;
  if (f.smeFocus === "payroll") {
    return (f.staffCitizenship ? 0 : 1) + (f.staffBasicSalaryRm === undefined ? 1 : 0);
  }
  if (f.smeFocus === "stamp_lease") {
    return (f.stampMonthlyRm === undefined ? 1 : 0) + (f.stampYears === undefined ? 1 : 0) + (f.signedDaysAgo === undefined ? 1 : 0);
  }
  return (f.stampMonthlyRm === undefined ? 1 : 0) + (f.signedDaysAgo === undefined ? 1 : 0);
}

function computeProgress(
  category: StaffCategory,
  f: StaffCaseFacts,
  summaryCount: number
): { answered: number; total: number } {
  if (category === "unclassified" || !f.categoryConfirmed) {
    return { answered: summaryCount, total: Math.max(5, summaryCount + 3) };
  }
  const rem = countRemainingFields(category, f);
  return { answered: summaryCount, total: Math.max(summaryCount, summaryCount + rem) };
}

export function extractStaffFacts(
  rawText: string,
  category: StaffCategory,
  categoryConfirmed: boolean,
  subHint: StaffSubIssue | undefined,
  prevFacts: StaffCaseFacts = {}
): StaffCaseFacts {
  const f: StaffCaseFacts = { ...prevFacts };
  if (categoryConfirmed) f.categoryConfirmed = true;
  if (subHint && subHint !== "unknown") f.subIssue = subHint;

  const t = expandShorthandAmounts(dropNegatives(rawText.replace(/\s+/g, " ").trim()));
  const lower = t.toLowerCase();

  // Which field are we currently expecting if user gives a short reply?
  const currentlyMissing = getMissingField(category, f);

  // Location detection (all major Peninsular + East Malaysia cities & states, including Chinese city names)
  if (
    /\b(sabah|kota kinabalu|sandakan|tawau|lahad datu|labuan|kudat|semporna|keningau|beaufort|ranau|papar|\bkk\b)\b/i.test(lower) ||
    /(沙巴|亚庇|山打根|斗湖|纳闽)/.test(lower)
  ) {
    f.location = "sabah";
  } else if (
    /\b(sarawak|kuching|miri|sibu|bintulu|limbang|kapit|sarikei|sri aman|kota samarahan|serian|mukah)\b/i.test(lower) ||
    /(砂拉越|沙捞越|古晋|美里|诗巫|民都鲁)/.test(lower)
  ) {
    f.location = "sarawak";
  } else if (
    /\b(peninsular|semenanjung|west malaysia|kl|kuala lumpur|selangor|penang|pulau pinang|butterworth|georgetown|johor|johor bahru|\bjb\b|pasir gudang|batu pahat|muar|kluang|kulai|shah alam|subang|petaling jaya|\bpj\b|klang|rawang|kajang|puchong|cheras|ampang|damansara|bangi|nilai|ipoh|perak|taiping|teluk intan|melaka|seremban|negeri sembilan|port dickson|kuantan|pahang|temerloh|bentong|kedah|alor setar|sungai petani|kulim|langkawi|perlis|kangar|kelantan|kota bharu|terengganu|kuala terengganu|kemaman|putrajaya|cyberjaya|act 265|akta 265)\b/i.test(
      lower
    ) ||
    /(西马|半岛|吉隆坡|雪兰莪|雪州|槟城|柔佛|新山|马六甲|怡保|霹雳|芙蓉|森美兰|关丹|彭亨|吉打|亚罗士打|吉兰丹|登嘉楼|布城|巴生|八打灵|梳邦|蒲种|甲洞|蕉赖)/.test(lower)
  ) {
    f.location = "peninsular";
  }

  // Reference IDs
  const ids = [...t.matchAll(/\b([A-Z]{1,5}-[A-Z0-9]{2,}(?:-[A-Z0-9]+)*)\b/g)]
    .map((m) => m[1])
    .filter((x) => !/^(RM|COVID)-/i.test(x));
  if (ids.length) {
    f.referenceIds = [...new Set([...(f.referenceIds ?? []), ...ids])].slice(0, 5);
  }

  // Counterparty / Platform
  const compMatch = /\b((?:[A-Z][A-Za-z0-9&'.-]*\s){1,4}(?:Sdn\.?\s?Bhd\.?|Bhd\.?|Enterprise|Trading|Resources|PLT|Studio|Holdings))\b/.exec(t);
  if (compMatch) f.counterpartyName = compMatch[1].trim();
  const plat = PLATFORMS.find((p) => new RegExp(`\\b${p.replace(".", "\\.")}\\b`, "i").test(t));
  if (plat) {
    f.counterpartyName = plat;
  }

  // Sub-issue resolution on Category 1 ("worker")
  if (category === "worker") {
    const isUmbrellaWorkerChip = /(?:^1\.(?!\d)|worker|pekerja).*(?:or|atau)\s*(?:part[- ]?time|kerja sambilan)/i.test(lower);
    if (!isUmbrellaWorkerChip) {
      if (/(part[- ]?time|sambilan|hourly|sejam|\/\s?(?:hr|hour|jam)|event crew|兼职|临时工|钟点工|时薪|每小时|一小时)/i.test(lower)) {
        f.subIssue = "part_time_hourly";
        f.employmentType = "part_time";
      } else if (UNPAID_WAGES_CUE_RE.test(lower)) {
        f.subIssue = "unpaid_wages_termination";
        f.employmentType = "full_time";
      } else if (/(unpaid ot|payslip|slip gaji|full[- ]?time|kerj[ae] lebih masa|\bot\b|加班|超时|最低薪金|最低工资)/i.test(lower)) {
        f.subIssue = "unpaid_ot_minwage";
        f.employmentType = "full_time";
      }
    }

    // Termination without notice (supports custom yes/no replies & tenure years)
    const yesRe = /^(?:yes|ya|yep|yeah|betul|correct|true|fired|是|对|被炒|没通知)$/i;
    const noRe = /^(?:0|no|tidak|tak|nope|takde|tiada|xde|kosong|tak bagi apa|tak dapat apa|nihil|none|nothing|zero|that'?s all|done|ok|okay|没有|不是|还在做)$/i;
    const isUmbrellaUnpaidOrTerm =
      /(unpaid.*salary|monthly salary|gaji.*tertunggak|gaji belum dibayar).*(?:\/|\bor\b|\batau\b).*(?:fired|terminat\w*|diberhentikan|dibuang kerja|without notice|tanpa notis)/i.test(
        lower
      );

    if (f.subIssue === "unpaid_wages_termination") {
      if (/(?:under|less than|kurang|<)\s*2\s*(?:years?|yrs?|tahun)/i.test(lower) || /(?:不到|少于)\s*2\s*年/.test(lower)) {
        f.yearsOfService = 1;
        f.noticeWeeks = 4;
      } else if (/(?:2\s*(?:to|until|hingga|-|–)\s*(?:under\s*)?5|2\s*hingga\s*(?:bawah\s*)?5)/i.test(lower) || /2\s*(?:到|至)\s*5\s*年/.test(lower)) {
        f.yearsOfService = 2;
        f.noticeWeeks = 6;
      } else if (/(?:5\+|5\s*(?:years?|yrs?|tahun)\s*(?:or more|and above|\+|atau lebih)|>=\s*5)/i.test(lower) || /5\s*年(?:以上|或更多)/.test(lower)) {
        f.yearsOfService = 5;
        f.noticeWeeks = 8;
      } else {
        const yrSrvM = /(\d+(?:\.\d+)?)\s*(?:years?|yrs?|tahun|thn|年)/i.exec(lower);
        const moSrvM =
          currentlyMissing === "yearsOfService"
            ? /(\d+(?:\.\d+)?)\s*(?:months?|mos?|bulan|bln|个月)/i.exec(lower)
            : null;
        if (yrSrvM) {
          const yrs = Number(yrSrvM[1]);
          if (yrs >= 0 && yrs <= 60) {
            f.yearsOfService = yrs;
            f.noticeWeeks = yrs >= 5 ? 8 : yrs >= 2 ? 6 : 4;
          }
        } else if (moSrvM) {
          const mos = Number(moSrvM[1]);
          if (mos >= 0 && mos <= 600) {
            const yrs = round2(mos / 12);
            f.yearsOfService = yrs;
            f.noticeWeeks = yrs >= 5 ? 8 : yrs >= 2 ? 6 : 4;
          }
        } else if (/\b(?:setahun|one year|a year)\b/i.test(lower)) {
          f.yearsOfService = 1;
          f.noticeWeeks = 4;
        }
      }
    }

    if (
      /(still employed|still working|not fired|masih bekerja|belum diberhentikan|no, still|还在做|没被炒|还在上班|仍在职)/i.test(lower) ||
      (currentlyMissing === "terminatedWithoutNotice" && noRe.test(lower))
    ) {
      f.terminatedWithoutNotice = false;
    } else if (
      !isUmbrellaUnpaidOrTerm &&
      (/(stop coming|jangan datang|fired|terminated|diberhentikan|buang kerja|kena fired|kena sack|kena buang|kena pecat|kena terminate|suruh berhenti|tak payah datang|halau|tanpa notis|without notice|yes, fired|ya, diberhentikan|被炒|炒鱿鱼|被辞退|被解雇|叫我不用来|无通知|没给通知)/i.test(
        lower
      ) ||
        (currentlyMissing === "terminatedWithoutNotice" && yesRe.test(lower)))
    ) {
      f.terminatedWithoutNotice = true;
      if (currentlyMissing !== "terminatedWithoutNotice") {
        f.noticeWeeks = f.noticeWeeks ?? 4;
      }
    }

    // Manual / driver vs office role (>RM4,000 gate — only for full-time OT, never part-time /hr rate!)
    if (f.subIssue !== "part_time_hourly") {
      if (/(driver|pemandu|lorry|lori|truck|manual|operator|kilang|factory|warehouse|gudang|cleaner|security guard|technician|mechanic|mekanik|chef|cook|courier|packer|construction|司机|罗里|工厂|技工|保安|厨师|搬运|仓管|电工|维修|送货)/i.test(lower)) {
        f.manualOrDriver = true;
      } else if (
        /(office|pejabat|executive|eksekutif|manager|pengurus|admin|pentadbir|pembantu tadbir|accountant|akauntan|akaun|auditor|juruaudit|finance|kewangan|engineer|jurutera|designer|pereka|clerk|kerani|sales|jualan|marketing|pemasaran|teacher|guru|cikgu|pensyarah|lecturer|pegawai|officer|supervisor|penyelia|coordinator|penyelaras|analyst|penganalisis|consultant|perunding|secretary|setiausaha|programmer|developer|cashier|juruwang|(?<!\/)\bhr\b|\bit\b|non-manual|bukan manual|会计|文员|行政|经理|主管|工程师|设计|销售|老师|人事|办公室|白领)/i.test(
          lower
        )
      ) {
        f.manualOrDriver = false;
      }

      // OT Type (supports free-text like "weekday", "sunday", "cuti", etc.)
      if (/(public holiday|cuti umum|\bph\b|\bholiday\b|\bcuti\b|3\.0x|3x|公共假期|公假|红日子|3\.?0?倍)/i.test(lower)) {
        f.otType = "ph";
      } else if (/(rest day|hari rehat|off day|sunday|ahad|\brest\b|2\.0x|2x|休息日|周日|礼拜天|2\.?0?倍)/i.test(lower)) {
        f.otType = "rest";
      } else if (/(normal\s*(?:work)?day|hari biasa|weekday|\bnormal\b|\bbiasa\b|1\.5x|平时|工作日|正常加班|1\.5倍)/i.test(lower)) {
        f.otType = "normal";
      }
    }

    // Boss sets shifts (part-time)
    if (/(boss sets shifts|bos tetap syif|bos atur syif|yes, boss sets|ya, bos|老板排班|老板安排|固定班|规定时间)/i.test(lower) || (currentlyMissing === "bossSetsShifts" && yesRe.test(lower))) {
      f.bossSetsShifts = true;
    } else if (/(choose my own|pilih masa sendiri|no, i choose|tidak, sendiri|自己选时间|自由排班)/i.test(lower) || (currentlyMissing === "bossSetsShifts" && noRe.test(lower))) {
      f.bossSetsShifts = false;
    }

    // Extra payslip checks (LINDUNG 24 Jam opt-out, missing EPF, & unpaid allowance)
    if (/(no,\s*just (?:the )?ot|just (?:the )?ot check|tiada,\s*ot sahaja|none|tiada isu lain|takde isu lain|没有其他|只有加班|没别的)/i.test(lower) || (currentlyMissing === "extraChecked" && noRe.test(lower))) {
      f.extraChecked = true;
    }
    if (/(lindung|opt-?out|tarik diri)/i.test(lower)) {
      f.lindungOptedOut = true;
      f.extraChecked = true;
      const lm = /rm\s?(\d+(?:\.\d{1,2})?)/i.exec(lower);
      f.lindungDeductedRm = lm ? Number(lm[1]) : 15.4;
    }
    if (/(epf|kwsp|missing epf|tiada kwsp|caruman|公积金没交|没交公积金)/i.test(lower)) {
      f.epfNotDeducted = true;
      f.extraChecked = true;
    }
    const allowM =
      /(?:unpaid\s+allowance|allowance\s+(?:unpaid|not paid|owed)|elaun(?:\s+tetap)?\s+(?:tak|tidak|belum)\s+dibayar)[^0-9]{0,14}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ??
      /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:unpaid\s+)?(?:fixed\s+)?allowance\b/i.exec(lower);
    if (allowM) {
      const a = toNum(allowM[1]);
      if (a !== undefined) {
        f.unpaidAllowanceRm = a;
        f.extraChecked = true;
      }
    }

    // Part-time explicit numbers (strip statutory RM8.72 benchmark mentions so option labels never pre-fill 8.72!)
    const tNoMinWageRef = t.replace(
      /(?:below|under|bawah|di bawah|minimum(?:\s+rate)?(?:\s+of)?|<|<=)\s*rm\s?8\.72(?:\s*(?:\/\s*(?:hr|hour|jam)|per hour|an hour|sejam))?/gi,
      ""
    );
    const rateM = parseHourlyRate(tNoMinWageRef);
    if (rateM !== undefined) f.hourlyRateRm = rateM;

    if (
      f.subIssue === "part_time_hourly" &&
      /(event|majlis|konsert|booth|promoter|crew|banquet|roadshow|expo|fair|1 day|one day|seharian|sehari|weekend|hujung minggu|single shift|one[- ]?off|ad[- ]?hoc|活动|展会|兼职活动|一天)/i.test(
        lower
      )
    ) {
      f.partTimeScope = "event";
    }

    // Strip "LINDUNG 24 Jam" before matching OT hours so "24 Jam" never overwrites user's OT hours!
    const tWithoutLindung = t.replace(/lindung\s*24\s*jam/gi, "");
    const perDayHrRe =
      /(?:每天\s*(\d+(?:\.\d+)?)\s*(?:个?小时|钟头)|(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b|jam\b|个?小时|钟头)\s*(?:\/\s*(?:day|d|hari|天)|(?:per|a)\s*day|sehari|daily|每天))/i;
    const perDayHrM = perDayHrRe.exec(tWithoutLindung);
    const tWithoutPerDay = tWithoutLindung.replace(new RegExp(perDayHrRe.source, "gi"), "");

    if (f.subIssue === "part_time_hourly") {
      const daysM = /(\d+(?:\.\d+)?)\s*(?:days?|hari|天)/i.exec(tWithoutPerDay);
      if (perDayHrM) {
        const hpd = Number(perDayHrM[1] ?? perDayHrM[2]);
        if (hpd > 0 && hpd <= 24) {
          f.hoursPerDay = hpd;
          if (daysM) {
            const days = Number(daysM[1]);
            if (days > 0 && days <= 31) {
              f.daysWorked = days;
              f.hoursThisMonth = round2(hpd * days);
            }
          }
        }
      } else if (currentlyMissing === "daysWorked" && daysM) {
        const days = Number(daysM[1]);
        if (days > 0 && days <= 31) {
          f.daysWorked = days;
          f.hoursThisMonth = round2((f.hoursPerDay ?? 8) * days);
        }
      }
    }

    if (!perDayHrM) {
      const hrMatch = /(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b|jam\b|个?小时|钟头)/i.exec(tWithoutLindung);
      if (hrMatch) {
        const hrs = Number(hrMatch[1]);
        if (hrs > 0 && hrs <= 400) {
          if (f.subIssue === "part_time_hourly") f.hoursThisMonth = hrs;
          else f.otHours = hrs;
        }
      }
    }

    // Explicit OT already paid ("paid RM140", "received RM0", "nothing paid", "none", "no")
    const otPaidM = /(?:paid|received|dapat|dibayar|terima|给了)\s*(?:rm\s?)?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
    if (otPaidM && !/last paid/i.test(lower)) {
      f.otPaidRm = toNum(otPaidM[1]);
    } else if (
      /(一分没给|完全没给|没有给|bayar\s*rm\s?0\b|paid\s*rm\s?0\b|rm\s?0\s*paid|bayar kosong|never pay anything)/i.test(lower) ||
      (currentlyMissing === "otPaidRm" &&
        /(nothing paid|rm0|tiada bayaran|belum dibayar|没给|没发|0元|none|nothing|zero|nope|takde|tiada|xde|kosong|tak bagi apa|tak dapat apa|nihil|^no$|^tidak$)/i.test(lower))
    ) {
      f.otPaidRm = 0;
    }

    // Unpaid months
    const moDigits = /(\d+)\s*(?:months?|bulan|个月)/i.exec(lower);
    if (moDigits) {
      const m = Number(moDigits[1]);
      if (m >= 1 && m <= 24) f.unpaidMonths = m;
    } else if (currentlyMissing === "unpaidMonths" && /\bsebulan\b/i.test(lower)) {
      f.unpaidMonths = 1;
    } else {
      const wordRe = new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join("|")})\\s+(?:months?|bulan)\\b`, "i").exec(lower);
      if (wordRe) f.unpaidMonths = WORD_NUMBERS[wordRe[1].toLowerCase()];
    }
    if (f.unpaidMonths === undefined && /last paid in (september|oktober|october)/i.test(lower)) {
      f.unpaidMonths = 2;
    }

    // Basic salary (never parse hourly rates or sub-RM400 figures as monthly basic salary)
    const lowerNoMinWageRef = tNoMinWageRef.toLowerCase();
    const salExplicit =
      /(?:basic|gaji pokok|gaji asas|salary|gaji|wage|a month|per month|sebulan|底薪|月薪|基本工资|工资|薪水)[^0-9\n]{0,18}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lowerNoMinWageRef) ??
      /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/\s*(?:mo|month|bulan|月)|a month|per month|sebulan|basic|salary|gaji|底薪|月薪|工资|薪水)/i.exec(lowerNoMinWageRef);
    if (salExplicit && f.subIssue !== "part_time_hourly") {
      const salAmt = toNum(salExplicit[1]);
      if (salAmt !== undefined && salAmt >= 400) {
        f.basicSalaryRm = salAmt;
      }
    }
  }

  // Category 2: Gig Rider
  if (category === "gig_rider") {
    const isUmbrellaRiderChip = /(?:^2\.(?!\d)|gig rider|rider gig).*(?:or|\/|atau)/i.test(lower);
    if (!isUmbrellaRiderChip && (!f.riderIssue || currentlyMissing === "riderIssue")) {
      const hasPayoutCue = /(payout|earnings|owes?|stuck|sangkut|cashout|duit sangkut|missing|hilang|overdue|terhutang|bayaran lewat|belum (?:di)?bayar|tak (?:di)?bayar|tidak (?:di)?bayar|bayaran\s*rm|没打钱|没到账|提现|收入没给|账没结|钱卡住)/i.test(lower);
      const hasSuspCue = /(suspend\w*|gantung|digantung|deactivat|kena ban|banned|account blocked|account locked|akaun disekat|封号|停权|冻结|被封|禁号|暂停账号|kena suspend)/i.test(lower);
      if (/both|kedua-dua|两个都有|都有/i.test(lower) || (hasPayoutCue && hasSuspCue)) {
        f.riderIssue = "both";
      } else if (hasSuspCue) {
        f.riderIssue = "suspension";
      } else if (/late|missing payout|bayaran lewat/i.test(lower) || hasPayoutCue) {
        f.riderIssue = "payout";
      }
    }
    const penM =
      /(?:penalty|penalti|wrongful deduction|potongan salah|denda|扣款|罚款)[^0-9]{0,16}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ??
      /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:wrongful\s+)?(?:penalty|penalti|deduction|potongan|denda|扣款|罚款)/i.exec(lower);
    if (penM) f.wrongfulDeductionRm = toNum(penM[1]);

    const suspM =
      /(?:suspend\w*|gantung|digantung|banned|kena ban|blocked|locked|disekat|封号|被封|停权|冻结|kena suspend)[^0-9]{0,18}(\d+)\s*(?:days?|hari|天)/i.exec(lower) ??
      /(\d+)\s*(?:days?|hari|天)[^.。]{0,18}(?:suspend\w*|gantung|banned|kena ban|blocked|locked|disekat|封号|被封|停权|冻结)/i.exec(lower);
    if (suspM) f.suspensionDays = Number(suspM[1]);

    const avgM =
      /rm\s?(\d+(?:\.\d{1,2})?)\s*(?:\/\s*(?:day|hari|天)|a day|per day|sehari|daily|每天|一天)/i.exec(lower) ??
      /(?:average|purata|平均|日均|每天|avg)[^0-9]{0,12}rm\s?(\d+(?:\.\d{1,2})?)/i.exec(lower);
    if (avgM) f.averageDailyEarningsRm = Number(avgM[1]);

    if (
      currentlyMissing !== "suspensionAlreadyPaidRm" &&
      !/^(?:tiada bayaran|nothing paid|dibayar rm\s?\d|paid rm\s?\d)/i.test(lower) &&
      (f.pendingPayoutRm === undefined || currentlyMissing === "pendingPayoutRm")
    ) {
      const payM =
        /(?:payout|bayaran|earnings|pending|stuck|sangkut|cashout|duit sangkut|unpaid|owes?|没到账|收入|提现|欠)[^0-9]{0,20}rm\s?(\d[\d,]*(?:\.\d{1,2})?)(?!\s*(?:\/\s*(?:day|hari|天)|a day|per day|sehari|daily|每天|一天))/i.exec(lower) ??
        /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:payout|bayaran|stuck|sangkut|missing|unpaid|overdue|没到账|没给|卡住)/i.exec(lower);
      if (payM) f.pendingPayoutRm = toNum(payM[1]);
    }

    const daysM =
      /(?:stuck|sangkut|overdue|pending|tertunggak|late|delivered|finished|siap|卡了|拖了|过了)\s*(?:for\s*)?(\d+)\s*(?:days?|hari|天)/i.exec(lower) ??
      /(\d+)\s*(?:days?|hari|天)\s*(?:ago|lepas|lalu|liao|already|了|前|stuck|overdue|pending|tertunggak|lewat)/i.exec(lower);
    if (daysM && f.daysSinceWorkCompleted === undefined) {
      f.daysSinceWorkCompleted = Number(daysM[1]);
    }

    if (/(no fault|found no fault|tiada salah|tiada kesalahan|cleared|pulih|没问题|清白|没违规|无错|解封)/i.test(lower)) {
      f.inquiryOutcome = "no_fault";
    } else if (/(ongoing|masih berjalan|under review|masih menyiasat|还在调查|审核中|处理中)/i.test(lower)) {
      f.inquiryOutcome = "ongoing";
    } else if (
      /(no\s+(?:written\s+)?reason(?:\s+given)?|belum ada sebab(?:\s+bertulis)?|tiada sebab(?:\s+bertulis)?|没给原因|没有理由|无理由|没书面通知)/i.test(lower) ||
      (currentlyMissing === "inquiryOutcome" && /\b(no|tidak|tiada|none|haven't|belum|没有)\b/i.test(lower))
    ) {
      f.inquiryOutcome = "no_reason";
    }

    const inSuspCtx = f.riderIssue === "suspension" || f.riderIssue === "both" || f.suspensionDays !== undefined;
    if (
      currentlyMissing === "suspensionAlreadyPaidRm" &&
      /(nothing paid|rm0|tiada bayaran|no, nothing|none|nothing|zero|nope|takde|tiada|xde|kosong|tak bagi apa|tak dapat apa|nihil|没有|没给|0元|^no$|^tidak$)/i.test(lower)
    ) {
      f.suspensionAlreadyPaidRm = 0;
    } else if (
      inSuspCtx &&
      f.suspensionAlreadyPaidRm === undefined &&
      /(nothing paid|no suspension (?:allowance|pay)|tiada bayaran(?:\s+gantung)?|paid rm\s?0\b|rm\s?0 paid|bayar kosong|一分没给|没给钱)/i.test(lower)
    ) {
      f.suspensionAlreadyPaidRm = 0;
    } else if (inSuspCtx && f.suspensionAlreadyPaidRm === undefined) {
      const suspPaidM =
        /(?:allowance|elaun|津贴)[^0-9]{0,16}(?:paid|dibayar|给了)[^0-9]{0,8}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ??
        /(?:paid|dibayar|给了)\s*rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
      if (suspPaidM) f.suspensionAlreadyPaidRm = toNum(suspPaidM[1]);
    }
  }

  // Category 3: Freelancer
  if (category === "freelancer") {
    if (/(direct client|directly by|terus oleh klien|terus dengan klien|klien terus|klien langsung|secara langsung|invois langsung|直接客户|私人客户|甲方|直接找我|私下接)/i.test(lower)) {
      f.hiredVia = "direct_client";
    } else if (/(through a.*platform|melalui platform|gig platform|fiverr|upwork|grab|lalamove|通过平台|平台)/i.test(lower)) {
      f.hiredVia = "platform";
    }
    const invM = /(?:invoice|invois|amount|jumlah|发票|账单|尾款|费用|金额|欠我|设计费)?\s*rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
    if (invM) f.invoiceAmountRm = toNum(invM[1]);

    if (
      /(no written|7-day|tiada bertulis|7 hari|none|没有书面|没写期限|口头|没有期限)/i.test(lower) ||
      (currentlyMissing === "hasPaymentTerm" && /^(?:no|tidak|takde|tiada|none|nothing|没有)$/i.test(lower))
    ) {
      f.hasPaymentTerm = false;
    } else if (
      /\bnet\s?(\d{1,3})\b/i.test(lower) ||
      /(?:within|dalam tempoh|账期|期限)\s*(\d{1,3})\s*(?:days?|hari|天)/i.test(lower) ||
      /(\d{1,3})\s*天(?:内|账期)/i.test(lower) ||
      (currentlyMissing === "hasPaymentTerm" && /^(\d{1,3})\s*(?:days?|hari|天)?$/i.test(lower))
    ) {
      const tm =
        /\bnet\s?(\d{1,3})\b/i.exec(lower) ??
        /(?:within|dalam tempoh|账期|期限)\s*(\d{1,3})\s*(?:days?|hari|天)/i.exec(lower) ??
        /(\d{1,3})\s*天(?:内|账期)/i.exec(lower) ??
        /^(\d{1,3})\s*(?:days?|hari|天)?$/i.exec(lower);
      f.hasPaymentTerm = true;
      if (tm) f.contractPaymentDays = Number(tm[1]);
    }
    const agoM =
      /(\d+)\s*(?:days?|hari|天)\s*(?:ago|lepas|lalu|liao|already|overdue|lewat|前|了)/i.exec(lower) ??
      /(?:交稿|完工|完成|交货|过了)\s*(\d+)\s*天/i.exec(lower) ??
      /\bday\s*(\d{1,3})\b/i.exec(lower);
    if (agoM) f.daysSinceWorkCompleted = Number(agoM[1]);
  }

  // Category 4: SME / Business Owner
  const lowerNoThresholds = lower.replace(/(?:>|<=|>=)\s*rm\s?[\d,]+(?:\.\d{1,2})?/gi, " ");
  if (category === "sme") {
    const isUmbrellaSmeChip = /(?:or|atau)\s*(?:stamp duty|duti setem)/i.test(lower);
    const isSmePayrollFocusChip = currentlyMissing === "smeFocus" && /(?:staff payroll\s*[—–-]|gaji staf\s*[—–-])/i.test(lower);
    if (!isUmbrellaSmeChip) {
      if (/(shop|office|lease|tenancy|sewa|租约|店租|租金|办公室|商铺)/i.test(lower)) {
        f.smeFocus = "stamp_lease";
        f.subIssue = "sme_stamp_duty";
      } else if (/(employment contract|kontrak kerja|kontrak pekerjaan|contract stamp|雇佣合同|雇佣合约|劳工合同|劳动合同)/i.test(lower)) {
        f.smeFocus = "stamp_contract";
        f.subIssue = "sme_stamp_duty";
      } else if (/(payroll|epf|kwsp|perkeso|socso|foreign worker|pekerja asing|staf|staff|外劳|外籍|员工|公积金|社险)/i.test(lower)) {
        f.smeFocus = f.smeFocus ?? "payroll";
        if (f.staffCitizenship === "mixed") f.subIssue = "sme_payroll_mixed";
        else if (f.staffCitizenship === "local") f.subIssue = "sme_payroll_local";
        else if (f.staffCitizenship === "foreign") f.subIssue = "sme_payroll_foreign";
      }
    }

    if (!isSmePayrollFocusChip) {
      if (/(both local & foreign|mixed|kedua-dua|tempatan & asing|local or foreign|tempatan atau asing|本地和外劳|本地和外籍|都有)/i.test(lower)) {
        if (!/(?:local or foreign|tempatan atau asing)/i.test(lower)) {
          f.staffCitizenship = "mixed";
          if (f.smeFocus === "payroll") f.subIssue = "sme_payroll_mixed";
        }
      } else if (/(foreign|asing|bukan warganegara|外劳|外籍)/i.test(lower)) {
        f.staffCitizenship = "foreign";
        if (f.smeFocus === "payroll") f.subIssue = "sme_payroll_foreign";
      } else if (/(local|citizen|malaysian|warganegara|本地)/i.test(lower)) {
        f.staffCitizenship = "local";
        if (f.smeFocus === "payroll") f.subIssue = "sme_payroll_local";
      }
    }

    const rmVal = /rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lowerNoThresholds);
    if (rmVal) {
      const amt = toNum(rmVal[1]);
      if (amt !== undefined) {
        if (f.smeFocus === "payroll") f.staffBasicSalaryRm = amt;
        else f.stampMonthlyRm = amt;
      }
    }
    const yrM = /(\d+)\s*(?:years?|yrs?|tahun|年)/i.exec(lowerNoThresholds);
    if (yrM) f.stampYears = Number(yrM[1]);

    const sgM =
      /(?:签了|签署|签约)\s*(\d+)\s*天/i.exec(lowerNoThresholds) ??
      /(\d+)\s*(?:days?|hari|天)\s*(?:ago|lepas|lalu|liao|already|late|overdue|within|前|了)?/i.exec(lowerNoThresholds);
    if (sgM) f.signedDaysAgo = Number(sgM[1]);
  }

  // Smart Contextual Single-Value Extraction based on which exact question is currently waiting!
  // Never let an RM-prefixed amount (e.g. "RM10 sejam") leak into a duration/count slot like hours/days/years/months!
  const numericOnly = /^\s*(?:rm\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:hours?|hrs?|jam|个?小时|钟头|days?|hari|天|years?|yrs?|tahun|年|months?|bulan|个月|元)?\s*$/i.exec(lowerNoThresholds);
  const ctxVal = numericOnly ? toNum(numericOnly[1]) : undefined;
  const rmFallbackM = /rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lowerNoThresholds);
  const rmValOnly = rmFallbackM ? toNum(rmFallbackM[1]) : undefined;
  const moneyFallback = ctxVal ?? rmValOnly;
  const countFallback = /\brm\s?\d/i.test(lowerNoThresholds) ? undefined : ctxVal;

  if (moneyFallback !== undefined) {
    if (currentlyMissing === "basicSalaryRm" && f.basicSalaryRm === undefined && moneyFallback >= 400) {
      f.basicSalaryRm = moneyFallback;
    } else if (currentlyMissing === "hourlyRateRm" && f.hourlyRateRm === undefined && moneyFallback > 0 && moneyFallback <= 200) {
      f.hourlyRateRm = moneyFallback;
    } else if (currentlyMissing === "otPaidRm" && f.otPaidRm === undefined && moneyFallback >= 0) {
      f.otPaidRm = moneyFallback;
    } else if (currentlyMissing === "pendingPayoutRm" && f.pendingPayoutRm === undefined && moneyFallback >= 0) {
      f.pendingPayoutRm = moneyFallback;
    } else if (currentlyMissing === "averageDailyEarningsRm" && f.averageDailyEarningsRm === undefined && moneyFallback > 0) {
      f.averageDailyEarningsRm = moneyFallback;
    } else if (currentlyMissing === "suspensionAlreadyPaidRm" && f.suspensionAlreadyPaidRm === undefined && moneyFallback >= 0) {
      f.suspensionAlreadyPaidRm = moneyFallback;
    } else if (currentlyMissing === "invoiceAmountRm" && f.invoiceAmountRm === undefined && moneyFallback > 0) {
      f.invoiceAmountRm = moneyFallback;
    } else if (currentlyMissing === "staffBasicSalaryRm" && f.staffBasicSalaryRm === undefined && moneyFallback >= 400) {
      f.staffBasicSalaryRm = moneyFallback;
    } else if (currentlyMissing === "stampMonthlyRm" && f.stampMonthlyRm === undefined && moneyFallback > 0) {
      f.stampMonthlyRm = moneyFallback;
    }
  }
  if (countFallback !== undefined) {
    if (currentlyMissing === "hoursThisMonth" && f.hoursThisMonth === undefined && countFallback > 0 && countFallback <= 400) {
      f.hoursThisMonth = countFallback;
    } else if (
      currentlyMissing === "daysWorked" &&
      f.subIssue === "part_time_hourly" &&
      f.daysWorked === undefined &&
      countFallback > 0 &&
      countFallback <= 31
    ) {
      f.daysWorked = countFallback;
      f.hoursThisMonth = round2((f.hoursPerDay ?? 8) * countFallback);
    } else if (currentlyMissing === "unpaidMonths" && f.unpaidMonths === undefined && countFallback >= 1 && countFallback <= 24) {
      f.unpaidMonths = countFallback;
    } else if (currentlyMissing === "otHours" && f.otHours === undefined && countFallback > 0 && countFallback <= 400) {
      f.otHours = countFallback;
    } else if (currentlyMissing === "daysSinceWorkCompleted" && f.daysSinceWorkCompleted === undefined && countFallback >= 0) {
      f.daysSinceWorkCompleted = countFallback;
    } else if (currentlyMissing === "suspensionDays" && f.suspensionDays === undefined && countFallback >= 1) {
      f.suspensionDays = countFallback;
    } else if (currentlyMissing === "stampYears" && f.stampYears === undefined && countFallback >= 1 && countFallback <= 30) {
      f.stampYears = countFallback;
    } else if (currentlyMissing === "signedDaysAgo" && f.signedDaysAgo === undefined && countFallback >= 0) {
      f.signedDaysAgo = countFallback;
    } else if (
      currentlyMissing === "yearsOfService" &&
      f.subIssue === "unpaid_wages_termination" &&
      f.yearsOfService === undefined &&
      countFallback >= 0 &&
      countFallback <= 60
    ) {
      f.yearsOfService = countFallback;
      f.noticeWeeks = countFallback >= 5 ? 8 : countFallback >= 2 ? 6 : 4;
    }
  }

  return f;
}

/** Strips hallucinated numbers from LLM-extracted facts unless literally present in user conversation text. */
export function guardStaffFactsAgainstText(
  candidate: Partial<StaffCaseFacts>,
  conversationText: string
): Partial<StaffCaseFacts> {
  const numsInText = new Set(
    (conversationText.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((s) => Number(s.replace(/,/g, "")))
  );
  const wordNumsInText = new Set(
    Object.entries(WORD_NUMBERS)
      .filter(([word]) => new RegExp(`\\b${word}\\b`, "i").test(conversationText))
      .map(([, val]) => val)
  );
  const kNums = new Set(
    [...conversationText.matchAll(/(?<![A-Za-z0-9-])(?:rm\s*)?(\d+(?:\.\d{1,2})?)k\b/gi)]
      .map((m) => Number(m[1]))
      .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 500)
      .map((n) => Math.round(n * 1000))
  );
  const cjkUnitNums = new Set<number>();
  const cjkNumMap: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  for (const m of conversationText.matchAll(/(一|二|两|三|四|五|六|七|八|九|十)\s*(?:个月|年|天|个?小时|钟头)/g)) {
    const val = cjkNumMap[m[1]];
    if (val !== undefined) cjkUnitNums.add(val);
  }
  const allowed = (n: number) => numsInText.has(n) || wordNumsInText.has(n) || kNums.has(n) || cjkUnitNums.has(n);
  const amountMatches = (pattern: RegExp, value: number) => {
    for (const match of conversationText.matchAll(new RegExp(pattern.source, "gi"))) {
      const capturedAmount = match.slice(1).find(Boolean) ?? "";
      const amount = Number(capturedAmount.replace(/,/g, ""));
      if (Number.isFinite(amount) && amount === value) return true;
    }
    return false;
  };
  const fieldAssociated = (key: keyof StaffCaseFacts, value: number) => {
    const exactPatterns: Partial<Record<keyof StaffCaseFacts, RegExp>> = {
      basicSalaryRm: /basic\s+(?:monthly\s+)?salary\s*(?:is|of|:)?\s*(?:rm\s*)?([\d,]+(?:\.\d{1,2})?)|(?:gaji\s+(?:asas|pokok)|底薪|基本工资)\s*(?:is| ialah|为)?\s*(?:rm\s*)?([\d,]+(?:\.\d{1,2})?)/i,
      otHours: /(?:\b(?:ot|overtime)\b.{0,16}(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|jam)?|\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|jam).{0,20}\b(?:ot|overtime)\b)/i,
      otPaidRm: /(?:paid|received)\s*(?:rm\s*)?([\d,]+(?:\.\d{1,2})?).{0,18}\b(?:ot|overtime)\b|\b(?:ot|overtime)\b.{0,18}(?:paid|received)\s*(?:rm\s*)?([\d,]+(?:\.\d{1,2})?)/i,
      hourlyRateRm: /(?:hourly\s+rate|kadar\s+sejam|gaji\s+sejam|时薪(?:其实)?(?:是)?|每小时工资)\s*(?:is|was|:| ialah|其实是|应该是)?\s*(?:rm\s*)?([\d,]+(?:\.\d{1,2})?)|(?:paid|pay me)\s*(?:rm\s*)?([\d,]+(?:\.\d{1,2})?)\s*(?:\/\s*hr|per hour|an hour)/i,
      hoursThisMonth: /(?:total\s+hours|hours\s+(?:worked|this\s+month)|worked)\s*(?:are|is|:)?\s*(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|jam)?|总共\s*(\d+(?:\.\d+)?)\s*小时/i,
    };
    const pattern = exactPatterns[key];
    if (pattern) return amountMatches(pattern, value);
    const context = fieldContext[key];
    if (!context) return false;
    const indexes = [...conversationText.matchAll(new RegExp(String.raw`(?:RM\s*)?(${String(value).replace(".", "\\.")})(?![\d.])`, "gi"))];
    return indexes.some((match) => {
      const start = match.index ?? 0;
      return context.test(conversationText.slice(Math.max(0, start - 24), start + match[0].length + 16));
    });
  };

  const numericKeys = new Set<keyof StaffCaseFacts>([
    "basicSalaryRm",
    "fixedAllowanceRm",
    "unpaidAllowanceRm",
    "unpaidMonths",
    "yearsOfService",
    "noticeWeeks",
    "otHours",
    "otPaidRm",
    "lindungDeductedRm",
    "hourlyRateRm",
    "hoursThisMonth",
    "hoursPerDay",
    "daysWorked",
    "pendingPayoutRm",
    "daysSinceWorkCompleted",
    "contractPaymentDays",
    "suspensionDays",
    "averageDailyEarningsRm",
    "suspensionAlreadyPaidRm",
    "wrongfulDeductionRm",
    "invoiceAmountRm",
    "staffBasicSalaryRm",
    "stampMonthlyRm",
    "stampYears",
    "signedDaysAgo",
    "duplicateCopies",
  ]);

  const fieldContext: Partial<Record<keyof StaffCaseFacts, RegExp>> = {
    basicSalaryRm: /basic\s+(?:monthly\s+)?salary|gaji\s+(?:asas|pokok)|底薪|基本工资/i,
    fixedAllowanceRm: /fixed\s+allowance|elaun\s+tetap/i,
    unpaidAllowanceRm: /unpaid\s+allowance|allowance\s+(?:unpaid|owed)|elaun.*(?:tak|tidak|belum)\s+dibayar/i,
    unpaidMonths: /(?:unpaid|overdue|tunggak|tertunggak|未付).{0,35}(?:months?|bulan|个月)|(?:months?|bulan|个月).{0,35}(?:unpaid|overdue|tunggak|tertunggak|未付)/i,
    yearsOfService: /years?\s+(?:of\s+)?service|years?\s+(?:worked|employed)|dah\s+kerja|tempoh\s+bekerja|工作.{0,15}(?:年|years?)/i,
    noticeWeeks: /notice|notis|weeks?\s+notice|minggu\s+notis/i,
    otHours: /overtime|\bot\b|加班/i,
    otPaidRm: /(?:paid|received|dapat|dibayar|terima|给了).{0,24}(?:ot|overtime|rm|\d)/i,
    lindungDeductedRm: /lindung|opt-?out|tarik diri/i,
    hourlyRateRm: /hourly\s+rate|kadar\s+sejam|gaji\s+sejam|per\s+hour|an\s+hour|sejam|时薪|每小时|小时工资/i,
    hoursThisMonth: /total\s+hours|hours\s+(?:worked|this\s+month)|worked\s+\d|jam\s+(?:kerja|bekerja)|总共.*小时/i,
    hoursPerDay: /hours?\s*(?:per|a|\/)\s*day|jam\s+sehari|每天.*小时/i,
    daysWorked: /days?\s+(?:worked|this\s+month)|worked\s+\d+\s+days?|hari\s+bekerja|工作.*天/i,
    pendingPayoutRm: /payout|cashout|bayaran|收入款/i,
    daysSinceWorkCompleted: /(?:days?|hari|天).{0,24}(?:completed|delivered|submitted|siap|hantar|交付|完成)|(?:completed|delivered|submitted|siap|hantar|交付|完成).{0,24}(?:days?|hari|天)/i,
    contractPaymentDays: /payment\s+term|net\s*\d+|contract.{0,20}(?:days?|term)|tempoh\s+bayaran|账期/i,
    suspensionDays: /suspend|suspension|digantung|封号/i,
    averageDailyEarningsRm: /average|avg\.?|purata|daily\s+(?:earning|income)|sehari|日均/i,
    suspensionAlreadyPaidRm: /(?:paid|received|dibayar|terima|给了).{0,24}(?:suspension|suspend|during|while|tempoh|期间)/i,
    wrongfulDeductionRm: /wrongful|penalty|deduction|potongan|denda|罚款/i,
    invoiceAmountRm: /invoice|invois|发票/i,
    stampMonthlyRm: /rent|monthly|sewa|月租/i,
    staffBasicSalaryRm: /staff.{0,20}salary|salary.{0,20}staff|gaji.{0,20}staf|员工工资/i,
    stampYears: /lease|tenancy|sewa|rent.{0,30}years?|years?.{0,30}rent|租约|年租/i,
    signedDaysAgo: /signed|signing|ditandatangani|签了|签署/i,
    duplicateCopies: /duplicate\s+copies|salinan\s+pendua|份副本/i,
  };

  const enumValues: Partial<Record<keyof StaffCaseFacts, readonly string[]>> = {
    subIssue: ["unpaid_ot_minwage", "unpaid_wages_termination", "part_time_hourly", "gig_payout_suspension", "freelance_invoice", "sme_payroll_foreign", "sme_payroll_local", "sme_payroll_mixed", "sme_stamp_duty", "unknown"],
    location: ["peninsular", "sabah", "sarawak"], employmentType: ["full_time", "part_time"],
    otType: ["normal", "rest", "ph"], partTimeScope: ["event", "monthly"],
    riderIssue: ["payout", "suspension", "both"], inquiryOutcome: ["no_reason", "ongoing", "no_fault"],
    hiredVia: ["direct_client", "platform"], smeFocus: ["payroll", "stamp_lease", "stamp_contract"],
    staffCitizenship: ["local", "foreign", "mixed"],
  };
  const booleanKeys = new Set<keyof StaffCaseFacts>([
    "categoryConfirmed", "terminatedWithoutNotice", "manualOrDriver", "lindungOptedOut", "epfNotDeducted",
    "extraChecked", "bossSetsShifts", "hasAgreedPayoutTerm", "hasPaymentTerm", "alreadyStamped",
  ]);
  const allowedKeys = new Set<keyof StaffCaseFacts>([
    ...numericKeys, ...booleanKeys, ...Object.keys(enumValues) as (keyof StaffCaseFacts)[],
    "counterpartyName", "referenceIds",
  ]);

  const out: Partial<StaffCaseFacts> = {};
  const numericMax: Partial<Record<keyof StaffCaseFacts, number>> = {
    unpaidMonths: 120,
    yearsOfService: 80,
    noticeWeeks: 520,
    otHours: 10_000,
    hourlyRateRm: 200,
    hoursThisMonth: 10_000,
    hoursPerDay: 24,
    daysWorked: 366,
    daysSinceWorkCompleted: 10_000,
    contractPaymentDays: 10_000,
    suspensionDays: 10_000,
    averageDailyEarningsRm: 100_000,
    stampYears: 100,
    signedDaysAgo: 10_000,
    duplicateCopies: 1_000,
  };
  for (const [k, v] of Object.entries(candidate)) {
    const key = k as keyof StaffCaseFacts;
    if (!allowedKeys.has(key)) continue;
    if (numericKeys.has(key)) {
      const context = fieldContext[key];
      const max = numericMax[key] ?? 10_000_000;
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max && allowed(v) && context?.test(conversationText) && fieldAssociated(key, v)) {
        (out as Record<string, unknown>)[k] = v;
      }
    } else if (booleanKeys.has(key)) {
      const evidence: Partial<Record<keyof StaffCaseFacts, { true: RegExp; false: RegExp }>> = {
        terminatedWithoutNotice: {
          true: /(?:fired|terminated|dismissed|sacked|dibuang kerja|diberhentikan|被炒|被辞退).{0,30}(?:without notice|no notice|tanpa notis|没给通知|无通知)|(?:without notice|no notice|tanpa notis|没给通知|无通知).{0,30}(?:fired|terminated|dismissed|sacked|被炒|被辞退)/i,
          false: /(?:fired|terminated|dismissed|sacked).{0,30}(?:with notice|notice was given)|(?:with notice|notice was given).{0,30}(?:fired|terminated|dismissed|sacked)/i,
        },
        manualOrDriver: {
          true: /(?:manual worker|manual labour|driver|rider|pemandu|pekerja manual|手动工|司机|骑手)/i,
          false: /(?:office|admin(?:istrative)?|desk) worker|non-manual|pekerja pejabat|kerja pentadbiran|办公室职员|非体力劳动/i,
        },
        lindungOptedOut: {
          true: /(?:opt(?:ed)? out|opt-?out|tarik diri|keluar daripada).{0,30}(?:lindung)|(?:lindung).{0,30}(?:opt(?:ed)? out|opt-?out|tarik diri|keluar)/i,
          false: /(?:opt(?:ed)? in|stayed in|remain(?:ed)? enrolled|kekal menyertai|不退出|继续参加).{0,30}lindung|lindung.{0,30}(?:opt(?:ed)? in|stayed in|remain(?:ed)? enrolled|kekal menyertai|不退出|继续参加)/i,
        },
        epfNotDeducted: {
          true: /(?:no|not|never|missing|unpaid).{0,20}(?:epf|kwsp)|(?:epf|kwsp).{0,20}(?:not paid|missing|tak bayar|tidak dibayar|没交)/i,
          false: /(?:epf|kwsp).{0,25}(?:paid|remitted|contributed|dibayar|dicarum|已缴|有缴)|(?:paid|remitted|contributed|dibayar|dicarum).{0,25}(?:epf|kwsp)/i,
        },
        bossSetsShifts: {
          true: /(?:boss|employer|majikan).{0,25}(?:sets?|controls?|arranges?|assigns?|atur|tetapkan).{0,15}(?:shift|syif)|老板.{0,10}排班/i,
          false: /(?:boss|employer|majikan).{0,20}(?:does not|doesn't|do not|don't|never|tak|tidak).{0,20}(?:set|control|arrange|assign|atur|tetapkan).{0,15}(?:shift|syif)|(?:own hours|choose my shifts|pilih waktu sendiri|自己安排时间|老板不排班)/i,
        },
        extraChecked: {
          true: /(?:extra|additional) deductions?.{0,25}(?:yes|there is|i have|rm\s*\d+)|(?:yes|there is|i have).{0,25}(?:extra|additional) deductions?/i,
          false: /(?:no|none|tiada|tak ada|没有).{0,15}(?:extra|additional) deductions?|(?:extra|additional) deductions?.{0,15}(?:none|no|tiada|tak ada|没有)/i,
        },
        hasAgreedPayoutTerm: {
          true: /(?:agreed|agreed-upon|setuju|dipersetujui|同意).{0,30}(?:payout|payment|bayaran|付款)|(payout|payment|bayaran|付款).{0,30}(?:agreed|agreed-upon|setuju|dipersetujui|同意)/i,
          false: /(?:no|not|never|tiada|belum|没有).{0,20}(?:agreed|agreement|setuju|persetujuan).{0,20}(?:payout|payment|bayaran|付款)?|(?:no|not|never|tiada|belum|没有).{0,15}(?:payout|payment|bayaran|付款) term/i,
        },
        hasPaymentTerm: {
          true: /(?:payment term|net\s*\d+|tempoh bayaran|账期|付款期限)/i,
          false: /(?:no|without|none|tiada|tanpa|没有).{0,15}(?:payment|payout|bayaran|付款).{0,15}(?:term|terms|agreement|期限|条款)?/i,
        },
        alreadyStamped: {
          true: /(?:already stamped|has been stamped|sudah dimeterai|telah dimeterai|已盖印|已印花)/i,
          false: /(?:not yet stamped|not stamped|belum dimeterai|belum setem|尚未盖印|还没印花)/i,
        },
      };
      if (key === "categoryConfirmed" && typeof v === "boolean") {
        const hasConfirmedCategory = classifyStaffCategory(conversationText).confirmed && classifyStaffCategory(conversationText).category !== "unclassified";
        if (v === hasConfirmedCategory) (out as Record<string, unknown>)[k] = v;
      } else if (typeof v === "boolean" && evidence[key]) {
        const cues = evidence[key]!;
        const supportedFalse = cues.false.test(conversationText);
        const supportedTrue = cues.true.test(conversationText) && !supportedFalse;
        if (supportedTrue !== supportedFalse && v === supportedTrue) (out as Record<string, unknown>)[k] = v;
      }
    } else if (enumValues[key]) {
      if (typeof v === "string" && enumValues[key]!.includes(v) && new RegExp(`\\b${v.replace(/_/g, "[ _-]")}\\b`, "i").test(conversationText)) (out as Record<string, unknown>)[k] = v;
    } else if (key === "counterpartyName") {
      if (typeof v === "string" && v.trim().length <= 160) (out as Record<string, unknown>)[k] = v;
    } else if (key === "referenceIds") {
      if (Array.isArray(v) && v.length <= 20 && v.every((item) => typeof item === "string" && item.length <= 100)) {
        (out as Record<string, unknown>)[k] = v;
      }
    }
  }
  return out;
}

function buildQuestionForMissing(
  lang: StaffLang,
  category: StaffCategory,
  f: StaffCaseFacts,
  missing: MissingFieldKey
): { replyText: string; quickChips: string[] } {
  const isEn = lang === "en";

  switch (missing) {
    case "categoryConfirmed":
      if (f.subIssue === "unpaid_ot_minwage") {
        return {
          replyText: isEn
            ? "Got it — overtime / pay check. Before I calculate anything, which category fits you so I don't misclassify your case?"
            : "Faham — isu OT / gaji. Sebelum saya kira apa-apa, kategori mana yang betul supaya saya tidak silap klasifikasi kes anda?",
          quickChips: isEn
            ? [
                "1. Full-time Worker — unpaid OT / payslip",
                "1. Part-time / hourly Worker",
                "4. SME Employer — checking OT rules for staff",
              ]
            : [
                "1. Pekerja Sepenuh Masa — OT tak dibayar / slip gaji",
                "1. Pekerja Sambilan ikut jam",
                "4. Majikan PKS — menyemak peraturan OT staf",
              ],
        };
      }
      return {
        replyText: isEn
          ? "To make sure I check the exact law and give you the right calculation, which of the 4 Hakku categories are you?"
          : "Untuk pastikan saya guna undang-undang dan kiraan yang tepat, anda berada di bawah kategori Hakku yang mana?",
        quickChips: getStaffGreeting(lang).chips,
      };

    case "subIssue":
      return {
        replyText: isEn
          ? "Which type of worker issue would you like me to check carefully?"
          : "Isu pekerja yang mana ingin anda semak dengan terperinci?",
        quickChips: isEn
          ? [
              "Unpaid OT / Minimum Wage / Payslip deductions",
              "Unpaid monthly salary / Fired without notice",
              "Part-time hourly rate below RM8.72/hr",
            ]
          : [
              "OT tak dibayar / Gaji Minimum / Potongan slip gaji",
              "Gaji bulanan tertunggak / Diberhentikan tanpa notis",
              "Kadar gaji sambilan bawah RM8.72 sejam",
            ],
      };

    case "location":
      return {
        replyText: isEn
          ? "Where do you work? (Labour laws differ in Sabah & Sarawak vs Peninsular Malaysia.)"
          : "Di manakah tempat anda bekerja? (Undang-undang buruh berbeza di Sabah & Sarawak berbanding Semenanjung.)",
        quickChips: isEn
          ? [
              "Peninsular Malaysia (Act 265)",
              "Sabah / Kota Kinabalu (Cap. 67)",
              "Sarawak / Kuching (Cap. 76)",
            ]
          : [
              "Semenanjung Malaysia (Akta 265)",
              "Sabah / Kota Kinabalu (Cap. 67)",
              "Sarawak / Kuching (Cap. 76)",
            ],
      };

    case "hourlyRateRm":
      return {
        replyText: isEn
          ? "How much are you paid per hour (RM), before any deductions?"
          : "Berapakah kadar bayaran anda sejam (RM)?",
        quickChips: isEn
          ? ["RM6.50/hr", "RM7.50/hr", "RM8.00/hr", "RM9.00/hr"]
          : ["RM6.50 sejam", "RM7.50 sejam", "RM8.00 sejam", "RM9.00 sejam"],
      };

    case "hoursThisMonth":
      return {
        replyText:
          f.partTimeScope === "event"
            ? isEn
              ? "Got it — even for a one-off event or single shift, Malaysia's RM8.72/hr minimum rate still applies. How many total hours did you work for that event?"
              : "Faham — walaupun hanya satu acara (event) atau syif singkat, kadar minimum RM8.72 sejam tetap terpakai. Berapa jumlah jam anda bekerja untuk acara tersebut?"
            : isEn
              ? "How many total hours did you work (for that event, shift, or month)?"
              : "Berapa jumlah jam anda bekerja (untuk acara, syif, atau bulan ini)?",
        quickChips:
          f.partTimeScope === "event"
            ? isEn
              ? ["6 hours", "8 hours", "12 hours", "24 hours"]
              : ["6 jam", "8 jam", "12 jam", "24 jam"]
            : isEn
              ? ["8 hours", "16 hours", "40 hours", "80 hours"]
              : ["8 jam", "16 jam", "40 jam", "80 jam"],
      };

    case "daysWorked":
      return {
        replyText: isEn
          ? `Got it — ${f.hoursPerDay} hours per day. How many days did you work in total? (I'll multiply ${f.hoursPerDay}h × days for your exact total hours.)`
          : `Faham — ${f.hoursPerDay} jam sehari. Berapa hari kesemuanya anda bekerja? (Saya akan darabkan ${f.hoursPerDay} jam × hari untuk jumlah jam tepat.)`,
        quickChips: isEn
          ? ["1 day", "2 days", "3 days", "5 days", "20 days"]
          : ["1 hari", "2 hari", "3 hari", "5 hari", "20 hari"],
      };

    case "bossSetsShifts":
      return {
        replyText: isEn
          ? "Does your boss or organizer set your shifts and tell you how to do the job (even if they call it 'freelance' or 'event crew')?"
          : "Adakah majikan atau penganjur menetapkan jadual syif dan cara kerja anda (walaupun dipanggil 'freelance' atau 'kru acara')?",
        quickChips: isEn
          ? ["Yes, boss sets shifts", "No, I choose my own hours"]
          : ["Ya, bos tetap syif", "Tidak, saya pilih masa sendiri"],
      };

    case "basicSalaryRm":
      return {
        replyText: isEn
          ? "What is your monthly basic salary (RM), NOT counting fixed allowances or OT?"
          : "Berapakah gaji pokok bulanan anda (RM), tidak termasuk elaun atau OT?",
        quickChips: isEn
          ? ["Basic RM1,500", "Basic RM1,650", "Basic RM1,700", "Basic RM2,100", "Basic RM4,500"]
          : ["Gaji pokok RM1,500", "Gaji pokok RM1,650", "Gaji pokok RM1,700", "Gaji pokok RM2,100", "Gaji pokok RM4,500"],
      };

    case "unpaidMonths":
      return {
        replyText: isEn
          ? "How many months of salary have NOT been paid yet?"
          : "Sudah berapa bulan gaji anda tidak dibayar?",
        quickChips: isEn
          ? ["1 month", "2 months", "3 months"]
          : ["1 bulan", "2 bulan", "3 bulan"],
      };

    case "terminatedWithoutNotice":
      return {
        replyText: isEn
          ? "Were you told to stop working / fired immediately without written notice?"
          : "Adakah anda diberhentikan / disuruh berhenti kerja serta-merta tanpa notis bertulis?",
        quickChips: isEn
          ? ["Yes, fired without notice", "No, still employed"]
          : ["Ya, diberhentikan tanpa notis", "Tidak, masih bekerja"],
      };

    case "yearsOfService":
      return {
        replyText: isEn
          ? "How long had you worked for this employer? (Statutory notice pay is 4 weeks for <2 yrs, 6 weeks for 2 to <5 yrs, and 8 weeks for 5+ yrs.)"
          : "Berapa lama anda telah bekerja dengan majikan tersebut? (Notis statutori: 4 minggu bagi <2 tahun, 6 minggu bagi 2 hingga <5 tahun, 8 minggu bagi ≥5 tahun.)",
        quickChips: isEn
          ? ["Under 2 years (4w notice)", "2 to under 5 years (6w notice)", "5 years or more (8w notice)"]
          : ["Kurang 2 tahun (notis 4 minggu)", "2 hingga bawah 5 tahun (notis 6 minggu)", "5 tahun atau lebih (notis 8 minggu)"],
      };

    case "manualOrDriver":
      return {
        replyText: isEn
          ? `Because your basic pay is ${rmText(f.basicSalaryRm ?? 0)} (above RM4,000), statutory OT applies only to manual workers/drivers under First Schedule para 2. What is your role?`
          : `Memandangkan gaji pokok anda ${rmText(f.basicSalaryRm ?? 0)} (melebihi RM4,000), OT statutori terpakai bagi pekerja manual/pemandu di bawah Jadual Pertama perenggan 2. Apakah tugas anda?`,
        quickChips: isEn
          ? ["Manual worker / Lorry driver / Factory", "Office / Executive work"]
          : ["Pekerja manual / Pemandu lori / Kilang", "Kerja pejabat / Eksekutif"],
      };

    case "otType":
      return {
        replyText:
          f.manualOrDriver === true
            ? isEn
              ? "Noted — manual/driver roles qualify for statutory OT even above RM4,000. Which kind of overtime hours were unpaid?"
              : "Dicatat — pekerja manual/pemandu layak OT statutori walaupun gaji melebihi RM4,000. Jenis OT yang manakah tidak dibayar?"
            : isEn
              ? "Which kind of overtime hours were unpaid?"
              : "Jenis kerja lebih masa (OT) yang manakah tidak dibayar penuh?",
        quickChips: isEn
          ? ["Normal Workday OT (1.5x)", "Rest Day Work (2.0x)", "Public Holiday Work (3.0x)"]
          : ["OT Hari Kerja Biasa (1.5x)", "Kerja Hari Rehat (2.0x)", "Kerja Cuti Umum (3.0x)"],
      };

    case "otHours":
      return {
        replyText: isEn
          ? "How many overtime hours did you work for that period?"
          : "Berapa jam kerja lebih masa (OT) yang telah anda kerjakan?",
        quickChips: isEn
          ? ["8 hours", "12 hours", "16 hours", "24 hours"]
          : ["8 jam", "12 jam", "16 jam", "24 jam"],
      };

    case "otPaidRm":
      return {
        replyText: isEn
          ? `How much OT pay did your boss actually pay you for those ${f.otHours} hours? (Type an exact amount or pick RM0 if nothing was paid.)`
          : `Berapa bayaran OT yang sebenarnya diterima untuk ${f.otHours} jam itu? (Taip jumlah tepat atau pilih RM0 jika tiada bayaran.)`,
        quickChips: isEn
          ? ["Nothing paid (RM0)", "Paid RM100", "Paid RM140", "Paid RM200"]
          : ["Tiada bayaran (RM0)", "Dibayar RM100", "Dibayar RM140", "Dibayar RM200"],
      };

    case "extraChecked":
      return {
        replyText: isEn
          ? "Quick check before I finalize: were there any other payslip issues like LINDUNG 24 Jam deducted after opting out, or missing EPF/KWSP?"
          : "Semakan terakhir sebelum saya kira: ada sebarang potongan salah lain seperti LINDUNG 24 Jam selepas tarik diri, atau tiada caruman KWSP?",
        quickChips: isEn
          ? [
              "No, just the OT check",
              "LINDUNG 24 Jam deducted RM15.40 after opt-out",
              "EPF / KWSP not deducted",
              "Both LINDUNG opt-out RM15.40 & missing EPF",
            ]
          : [
              "Tiada, OT sahaja",
              "Potongan LINDUNG 24 Jam RM15.40 walaupun tarik diri",
              "KWSP tidak dicarum majikan",
              "Kedua-dua LINDUNG RM15.40 & tiada KWSP",
            ],
      };

    case "riderIssue":
      return {
        replyText: isEn
          ? "What happened with your delivery platform account?"
          : "Apakah masalah yang berlaku pada akaun platform penghantaran anda?",
        quickChips: isEn
          ? ["Late / missing payout", "Account suspended", "Both late payout & account suspended"]
          : ["Bayaran pendapatan lewat / hilang", "Akaun digantung", "Kedua-dua bayaran lewat & akaun digantung"],
      };

    case "pendingPayoutRm":
      return {
        replyText: isEn
          ? "How much completed delivery payout (RM) is still unpaid?"
          : "Berapakah jumlah bayaran penghantaran selesai (RM) yang belum diterima?",
        quickChips: isEn
          ? ["Payout RM225 unpaid", "Payout RM480 unpaid", "Payout RM640 unpaid"]
          : ["Bayaran RM225 belum dibayar", "Bayaran RM480 belum dibayar", "Bayaran RM640 belum dibayar"],
      };

    case "daysSinceWorkCompleted":
      return {
        replyText: isEn
          ? "How many days ago did you finish / deliver the work?"
          : "Sudah berapa hari lalu kerja tersebut siap diserahkan?",
        quickChips: isEn
          ? ["5 days ago", "11 days ago", "15 days ago", "30 days ago"]
          : ["5 hari lalu", "11 hari lalu", "15 hari lalu", "30 hari lalu"],
      };

    case "suspensionDays":
      return {
        replyText: isEn
          ? "How many days has your rider account been suspended?"
          : "Sudah berapa hari akaun rider anda digantung?",
        quickChips: isEn
          ? ["Suspended 5 days", "Suspended 14 days", "Suspended 19 days"]
          : ["Digantung 5 hari", "Digantung 14 hari", "Digantung 19 hari"],
      };

    case "averageDailyEarningsRm":
      return {
        replyText: isEn
          ? "What were your average daily earnings (RM/day) over the 30 days before suspension?"
          : "Berapakah purata pendapatan harian anda (RM/sehari) bagi 30 hari sebelum digantung?",
        quickChips: isEn
          ? ["RM80/day average", "RM100/day average", "RM110/day average"]
          : ["Purata RM80 sehari", "Purata RM100 sehari", "Purata RM110 sehari"],
      };

    case "inquiryOutcome":
      return {
        replyText: isEn
          ? "Has the platform given a written reason or finished its inquiry yet? (Act 872 requires inquiry completion within 14 days.)"
          : "Adakah platform sudah beri sebab bertulis atau selesaikan siasatan? (Akta 872 memberi had 14 hari.)",
        quickChips: isEn
          ? ["No reason given yet", "Inquiry still ongoing", "Platform found no fault"]
          : ["Belum ada sebab bertulis", "Siasatan masih berjalan", "Tiada kesalahan ditemui"],
      };

    case "suspensionAlreadyPaidRm":
      return {
        replyText: isEn
          ? "Did the platform pay you any suspension allowance so far?"
          : "Adakah platform membayar apa-apa elaun semasa tempoh penggantungan setakat ini?",
        quickChips: isEn
          ? ["Nothing paid (RM0)", "Paid RM200"]
          : ["Tiada bayaran (RM0)", "Dibayar RM200"],
      };

    case "hiredVia":
      return {
        replyText: isEn
          ? "Were you hired directly by the client, or through a gig platform?"
          : "Adakah anda diambil terus oleh klien, atau melalui platform gig?",
        quickChips: isEn
          ? ["Directly by the client", "Through a gig platform (Grab/Fiverr/Upwork)"]
          : ["Terus oleh klien", "Melalui platform gig"],
      };

    case "invoiceAmountRm":
      return {
        replyText: isEn
          ? "What is the unpaid invoice amount (RM)?"
          : "Berapakah jumlah invois yang belum dibayar (RM)?",
        quickChips: isEn
          ? ["Invoice RM1,200", "Invoice RM1,500", "Invoice RM2,400", "Invoice RM6,000"]
          : ["Invois RM1,200", "Invois RM1,500", "Invois RM2,400", "Invois RM6,000"],
      };

    case "hasPaymentTerm":
      return {
        replyText: isEn
          ? "Did your agreement set a specific payment deadline (like Net 14 or Net 30), or was nothing written?"
          : "Adakah perjanjian menetapkan tempoh bayaran tertentu (seperti Net 14 atau Net 30), atau tiada tarikh bertulis?",
        quickChips: isEn
          ? [
              f.hiredVia === "direct_client" ? "No written due date" : "No written term (7-day default)",
              "Net 14 agreement",
              "Net 30 agreement",
            ]
          : [
              f.hiredVia === "direct_client" ? "Tiada tarikh bertulis" : "Tiada tarikh bertulis (had 7 hari)",
              "Perjanjian Net 14",
              "Perjanjian Net 30",
            ],
      };

    case "smeFocus":
      return {
        replyText: isEn
          ? "As an SME / business owner, what would you like me to calculate?"
          : "Sebagai pemilik perniagaan PKS, apakah yang ingin anda semak?",
        quickChips: isEn
          ? [
              "Staff Payroll — EPF, PERKESO & EIS (local or foreign)",
              "Shop / Office Lease Stamp Duty",
              "Employment Contract Stamp Duty (>RM3,000 check)",
            ]
          : [
              "Gaji Staf — KWSP, PERKESO & SIP (tempatan atau asing)",
              "Duti Setem Perjanjian Sewa Kedai / Pejabat",
              "Duti Setem Kontrak Kerja (>RM3,000)",
            ],
      };

    case "staffCitizenship":
      return {
        replyText: isEn
          ? "Is the employee a Malaysian citizen (<60), a documented foreign worker (2% EPF rule since Oct 2025), or both?"
          : "Adakah pekerja ini warganegara Malaysia (<60), pekerja asing sah (KWSP 2% wajib mulai Okt 2025), atau kedua-duanya?",
        quickChips: isEn
          ? ["Foreign worker (2% EPF + Cat 1 PERKESO)", "Malaysian citizen (<60)", "Both local & foreign"]
          : ["Pekerja asing (KWSP 2% + PERKESO Kat 1)", "Warganegara Malaysia (<60)", "Tempatan & asing"],
      };

    case "staffBasicSalaryRm":
      return {
        replyText: isEn
          ? "What is the employee's monthly basic wage (RM)?"
          : "Berapakah gaji pokok bulanan pekerja tersebut (RM)?",
        quickChips: isEn
          ? ["Salary RM1,700", "Salary RM1,751", "Salary RM2,100", "Salary RM3,800"]
          : ["Gaji RM1,700", "Gaji RM1,751", "Gaji RM2,100", "Gaji RM3,800"],
      };

    case "stampMonthlyRm":
      return {
        replyText: isEn
          ? (category === "sme" && f.smeFocus === "stamp_contract"
              ? "What is the total monthly salary (basic + fixed allowance) in the employment contract?"
              : "What is the monthly shop / office rent (RM) in the lease?")
          : (category === "sme" && f.smeFocus === "stamp_contract"
              ? "Berapakah jumlah gaji bulanan (gaji asas + elaun tetap) dalam kontrak kerja?"
              : "Berapakah sewa bulanan kedai / pejabat (RM)?"),
        quickChips: f.smeFocus === "stamp_contract"
          ? ["RM2,500", "RM3,800", "RM5,000"]
          : isEn
            ? ["Rent RM1,800", "Rent RM3,000", "Rent RM4,500"]
            : ["Sewa RM1,800", "Sewa RM3,000", "Sewa RM4,500"],
      };

    case "stampYears":
      return {
        replyText: isEn
          ? "How many years is the tenancy / shop lease?"
          : "Berapa tahun tempoh perjanjian sewa kedai tersebut?",
        quickChips: isEn
          ? ["1 year lease", "2 years lease", "3 years lease"]
          : ["Sewa 1 tahun", "Sewa 2 tahun", "Sewa 3 tahun"],
      };

    case "signedDaysAgo":
      return {
        replyText: isEn
          ? "How many days ago was the document signed? (LHDN allows 30 days on MyTax e-Duti Setem before s.47A late penalties apply.)"
          : "Berapa hari lalu dokumen itu ditandatangani? (LHDN beri 30 hari di MyTax e-Duti Setem sebelum penalti lewat s.47A.)",
        quickChips: isEn
          ? ["10 days ago (on time)", "45 days ago (late penalty)", "120 days ago (late penalty)"]
          : ["10 hari lalu (dalam tempoh)", "45 hari lalu (penalti lewat)", "120 hari lalu (penalti lewat)"],
      };
  }
}

function buildPlaceholderForMissing(lang: StaffLang, missing: MissingFieldKey): string {
  const isEn = lang === "en";
  switch (missing) {
    case "location":
      return isEn ? "Type your city/state (e.g. Subang, JB, Kota Kinabalu)..." : "Taip bandar/negeri anda (cth: Subang, JB, Kuching)...";
    case "basicSalaryRm":
    case "staffBasicSalaryRm":
      return isEn ? "Type exact monthly basic RM (e.g. 1850)..." : "Taip gaji pokok RM tepat (cth: 1850)...";
    case "hourlyRateRm":
      return isEn ? "Type hourly rate RM (e.g. 7.20)..." : "Taip kadar sejam RM (cth: 7.20)...";
    case "hoursThisMonth":
    case "otHours":
      return isEn ? "Type exact hours (e.g. 14 hours)..." : "Taip bilangan jam tepat (cth: 14 jam)...";
    case "daysWorked":
      return isEn ? "Type number of days worked (e.g. 3 days)..." : "Taip bilangan hari bekerja (cth: 3 hari)...";
    case "otPaidRm":
    case "suspensionAlreadyPaidRm":
      return isEn ? "Type exact RM received (e.g. 0 or 125)..." : "Taip jumlah RM diterima (cth: 0 atau 125)...";
    case "otType":
      return isEn ? "Type normal, rest day, or public holiday..." : "Taip hari biasa, hari rehat, atau cuti umum...";
    case "extraChecked":
      return isEn ? "Type any other deduction issue, or type 'none'..." : "Taip isu potongan lain, atau taip 'tiada'...";
    case "terminatedWithoutNotice":
    case "bossSetsShifts":
      return isEn ? "Type yes or no (or explain in your own words)..." : "Taip ya atau tidak (atau jelaskan sendiri)...";
    case "unpaidMonths":
      return isEn ? "Type number of months (e.g. 2 months)..." : "Taip bilangan bulan (cth: 2 bulan)...";
    case "pendingPayoutRm":
    case "invoiceAmountRm":
    case "stampMonthlyRm":
      return isEn ? "Type exact RM amount (e.g. 2400)..." : "Taip jumlah RM tepat (cth: 2400)...";
    case "daysSinceWorkCompleted":
    case "suspensionDays":
    case "signedDaysAgo":
      return isEn ? "Type number of days (e.g. 14 days)..." : "Taip bilangan hari (cth: 14 hari)...";
    case "averageDailyEarningsRm":
      return isEn ? "Type daily earnings RM (e.g. 95)..." : "Taip purata harian RM (cth: 95)...";
    case "hasPaymentTerm":
      return isEn ? "Type Net 30, 14 days, or 'none'..." : "Taip Net 30, 14 hari, atau 'tiada'...";
    case "stampYears":
      return isEn ? "Type lease length in years (e.g. 2 years)..." : "Taip tempoh sewa dalam tahun (cth: 2 tahun)...";
    case "yearsOfService":
      return isEn ? "Type years worked (e.g. 2 years)..." : "Taip bilangan tahun bekerja (cth: 2 tahun)...";
    case "manualOrDriver":
      return isEn ? "Type your job title (e.g. technician, lorry driver, clerk)..." : "Taip jawatan anda (cth: juruteknik, pemandu, kerani)...";
    default:
      return isEn ? "Or type your own reply in detail here..." : "Atau taip jawapan anda sendiri di sini...";
  }
}

function buildInvalidInputWarning(lang: StaffLang, missing: MissingFieldKey): string {
  const isEn = lang === "en";
  switch (missing) {
    case "hourlyRateRm":
      return isEn
        ? "I need an hourly RM rate (like 7.20 or 8.50) for that question. Please enter a number or tap an option."
        : "Saya perlukan kadar RM sejam (contoh: 7.20 atau 8.50) untuk soalan itu. Sila masukkan angka atau pilih butang.";
    case "averageDailyEarningsRm":
      return isEn
        ? "I need your average daily RM earnings (like 85 or 100) for that question. Please enter a number or tap an option."
        : "Saya perlukan purata pendapatan harian RM (contoh: 85 atau 100) untuk soalan itu. Sila masukkan angka atau pilih butang.";
    case "basicSalaryRm":
    case "staffBasicSalaryRm":
    case "pendingPayoutRm":
    case "invoiceAmountRm":
    case "stampMonthlyRm":
    case "otPaidRm":
    case "suspensionAlreadyPaidRm":
      return isEn
        ? "I need an RM number (like 1850 or 0) for that question. Please enter a number or tap an option."
        : "Saya perlukan nombor RM (contoh: 1850 atau 0) untuk soalan itu. Sila masukkan angka atau pilih butang.";
    case "hoursThisMonth":
      return isEn
        ? "Please enter the total hours worked as a number (for example: 8, 12, or 40 hours) — even for a single event or shift."
        : "Sila masukkan jumlah jam bekerja dalam bentuk nombor (contoh: 8, 12, atau 40 jam) — termasuk untuk satu acara atau syif sahaja.";
    case "daysWorked":
      return isEn
        ? "Please enter how many days you worked (for example: 1, 3, or 20 days)."
        : "Sila masukkan bilangan hari anda bekerja (contoh: 1, 3, atau 20 hari).";
    case "otHours":
      return isEn
        ? "Please enter the exact number of OT hours (for example: 8 or 16 hours)."
        : "Sila masukkan bilangan jam OT yang tepat (contoh: 8 atau 16 jam).";
    case "daysSinceWorkCompleted":
    case "suspensionDays":
    case "signedDaysAgo":
      return isEn
        ? "Please enter the number of days (for example: 14)."
        : "Sila masukkan bilangan hari (contoh: 14).";
    case "unpaidMonths":
      return isEn
        ? "Please enter how many months (for example: 2)."
        : "Sila masukkan bilangan bulan (contoh: 2).";
    case "stampYears":
      return isEn
        ? "Please enter how many lease years (for example: 2)."
        : "Sila masukkan bilangan tahun sewa (contoh: 2).";
    case "yearsOfService":
      return isEn
        ? "Please enter how many years you worked there (for example: 1, 2, or 5 years)."
        : "Sila masukkan berapa tahun anda bekerja di sana (contoh: 1, 2, atau 5 tahun).";
    case "extraChecked":
      return isEn
        ? "Please mention any deduction issue (like LINDUNG or missing EPF), or type 'none' / '0'."
        : "Sila nyatakan isu potongan lain (seperti LINDUNG atau tiada KWSP), atau taip 'tiada' / '0'.";
    default:
      return isEn
        ? "I couldn't match that reply to this step — please tap one of the choices or type your answer more clearly."
        : "Jawapan tadi kurang jelas untuk langkah ini — sila pilih satu butang di bawah atau taip dengan lebih jelas.";
  }
}

export function buildCollectedSummary(
  lang: StaffLang,
  category: StaffCategory,
  f: StaffCaseFacts
): StaffSummaryChip[] {
  const isEn = lang === "en";
  const hrUnit = isEn ? "h" : " jam";
  const dayUnit = isEn ? "d" : " hari";
  const out: StaffSummaryChip[] = [];

  if (f.categoryConfirmed) {
    out.push({ label: isEn ? "Category" : "Kategori", value: CATEGORY_LABELS[category][lang] });
  }
  if (f.location) {
    const locTxt =
      f.location === "sabah"
        ? "Sabah (Cap. 67)"
        : f.location === "sarawak"
          ? "Sarawak (Cap. 76)"
          : isEn
            ? "Peninsular (Act 265)"
            : "Semenanjung (Akta 265)";
    out.push({ label: isEn ? "Location" : "Lokasi", value: locTxt });
  }
  if (f.basicSalaryRm !== undefined) out.push({ label: isEn ? "Basic Pay" : "Gaji Pokok", value: rmText(f.basicSalaryRm) });
  if (f.manualOrDriver !== undefined) {
    out.push({
      label: isEn ? "Role" : "Tugas",
      value: f.manualOrDriver
        ? isEn
          ? "Manual / Driver"
          : "Manual / Pemandu"
        : isEn
          ? "Office / Executive"
          : "Pejabat / Eksekutif",
    });
  }
  if (f.hourlyRateRm !== undefined) out.push({ label: isEn ? "Hourly Rate" : "Kadar Sejam", value: `${rmText(f.hourlyRateRm)}/${isEn ? "hr" : "jam"}` });
  if (f.hoursThisMonth !== undefined) {
    out.push({
      label: isEn ? "Hours" : "Jam",
      value:
        f.hoursPerDay !== undefined && f.daysWorked !== undefined
          ? `${f.hoursThisMonth}${hrUnit} (${f.hoursPerDay}${hrUnit}×${f.daysWorked}${dayUnit})`
          : `${f.hoursThisMonth}${hrUnit}`,
    });
  }
  if (f.bossSetsShifts !== undefined) {
    out.push({
      label: isEn ? "Shifts" : "Jadual Syif",
      value: f.bossSetsShifts ? (isEn ? "Boss sets shifts" : "Bos tetapkan") : isEn ? "Own hours" : "Pilih sendiri",
    });
  }
  if (f.unpaidMonths !== undefined) out.push({ label: isEn ? "Unpaid Months" : "Bulan Tertunggak", value: `${f.unpaidMonths}` });
  if (f.terminatedWithoutNotice !== undefined) {
    out.push({
      label: isEn ? "Termination" : "Penamatan",
      value: f.terminatedWithoutNotice
        ? isEn
          ? `No notice (${f.noticeWeeks ?? 4}w)`
          : `Tanpa notis (${f.noticeWeeks ?? 4} mgg)`
        : isEn
          ? "Still employed"
          : "Masih bekerja",
    });
  }
  if (f.terminatedWithoutNotice === true && f.yearsOfService !== undefined) {
    out.push({
      label: isEn ? "Tenure" : "Tempoh Khidmat",
      value: `${f.yearsOfService} ${isEn ? (f.yearsOfService === 1 ? "yr" : "yrs") : "tahun"}`,
    });
  }
  if (f.otType) {
    out.push({
      label: isEn ? "OT Type" : "Jenis OT",
      value:
        f.otType === "ph"
          ? isEn
            ? "Public Holiday (3.0x)"
            : "Cuti Umum (3.0x)"
          : f.otType === "rest"
            ? isEn
              ? "Rest Day (2.0x)"
              : "Hari Rehat (2.0x)"
            : isEn
              ? "Normal Day (1.5x)"
              : "Hari Biasa (1.5x)",
    });
  }
  if (f.otHours !== undefined) out.push({ label: isEn ? "OT Hours" : "Jam OT", value: `${f.otHours}${hrUnit}` });
  if (f.otPaidRm !== undefined) out.push({ label: isEn ? "OT Paid" : "OT Dibayar", value: rmText(f.otPaidRm) });
  if (f.extraChecked) {
    const parts: string[] = [];
    if (f.lindungOptedOut) parts.push(`LINDUNG ${rmText(f.lindungDeductedRm ?? 15.4)}`);
    if (f.epfNotDeducted) parts.push(isEn ? "Missing EPF" : "Tiada KWSP");
    if (f.unpaidAllowanceRm) parts.push(`${isEn ? "Allowance" : "Elaun"} ${rmText(f.unpaidAllowanceRm)}`);
    out.push({
      label: isEn ? "Other Issues" : "Isu Lain",
      value: parts.length ? parts.join(", ") : isEn ? "None" : "Tiada",
    });
  }
  if (f.riderIssue) {
    out.push({
      label: isEn ? "Gig Issue" : "Isu Gig",
      value:
        f.riderIssue === "both"
          ? isEn
            ? "Payout & Suspension"
            : "Bayaran & Gantung"
          : f.riderIssue === "suspension"
            ? isEn
              ? "Suspension"
              : "Digantung"
            : isEn
              ? "Late Payout"
              : "Bayaran Lewat",
    });
  }
  if (f.pendingPayoutRm !== undefined) out.push({ label: isEn ? "Unpaid Payout" : "Bayaran Sangkut", value: rmText(f.pendingPayoutRm) });
  if (f.hiredVia) {
    out.push({
      label: isEn ? "Hired Via" : "Cara Lantikan",
      value: f.hiredVia === "platform" ? (isEn ? "Gig Platform" : "Platform Gig") : isEn ? "Direct Client" : "Klien Terus",
    });
  }
  if (f.invoiceAmountRm !== undefined) out.push({ label: isEn ? "Invoice" : "Invois", value: rmText(f.invoiceAmountRm) });
  if (f.hasPaymentTerm !== undefined) {
    out.push({
      label: isEn ? "Payment Term" : "Tempoh Bayaran",
      value: f.hasPaymentTerm ? `Net ${f.contractPaymentDays ?? 30}` : isEn ? "None (7d default)" : "Tiada (had 7 hari)",
    });
  }
  if (f.daysSinceWorkCompleted !== undefined) {
    out.push({ label: isEn ? "Days Elapsed" : "Hari Berlalu", value: `${f.daysSinceWorkCompleted}${dayUnit}` });
  }
  if (f.suspensionDays !== undefined) out.push({ label: isEn ? "Suspended" : "Digantung", value: `${f.suspensionDays}${dayUnit}` });
  if (f.averageDailyEarningsRm !== undefined) {
    out.push({ label: isEn ? "Daily Avg" : "Purata Sehari", value: `${rmText(f.averageDailyEarningsRm)}/${isEn ? "day" : "hari"}` });
  }
  if (f.inquiryOutcome) {
    out.push({
      label: isEn ? "Inquiry" : "Siasatan",
      value:
        f.inquiryOutcome === "no_fault"
          ? isEn
            ? "No fault found"
            : "Tiada salah"
          : f.inquiryOutcome === "ongoing"
            ? isEn
              ? "Ongoing"
              : "Sedang berjalan"
            : isEn
              ? "No reason given"
              : "Tiada sebab",
    });
  }
  if (f.suspensionAlreadyPaidRm !== undefined) {
    out.push({ label: isEn ? "Allowance Paid" : "Elaun Gantung", value: rmText(f.suspensionAlreadyPaidRm) });
  }
  if (f.wrongfulDeductionRm !== undefined) {
    out.push({ label: isEn ? "Wrongful Penalty" : "Penalti Salah", value: rmText(f.wrongfulDeductionRm) });
  }
  if (f.smeFocus) {
    out.push({
      label: isEn ? "SME Topic" : "Topik PKS",
      value:
        f.smeFocus === "payroll"
          ? isEn
            ? "Staff Payroll"
            : "Gaji & Caruman Staf"
          : f.smeFocus === "stamp_lease"
            ? isEn
              ? "Shop Lease Duty"
              : "Duti Setem Sewa"
            : isEn
              ? "Contract Duty"
              : "Duti Setem Kontrak",
    });
  }
  if (f.staffCitizenship) {
    out.push({
      label: isEn ? "Staff Type" : "Jenis Staf",
      value:
        f.staffCitizenship === "foreign"
          ? isEn
            ? "Foreign Worker"
            : "Pekerja Asing"
          : f.staffCitizenship === "mixed"
            ? isEn
              ? "Local & Foreign"
              : "Tempatan & Asing"
            : isEn
              ? "Malaysian Citizen"
              : "Warganegara",
    });
  }
  if (f.staffBasicSalaryRm !== undefined) out.push({ label: isEn ? "Staff Salary" : "Gaji Staf", value: rmText(f.staffBasicSalaryRm) });
  if (f.stampMonthlyRm !== undefined) out.push({ label: isEn ? "Rent/Salary" : "Sewa/Gaji", value: rmText(f.stampMonthlyRm) });
  if (f.stampYears !== undefined) {
    out.push({ label: isEn ? "Lease Period" : "Tempoh Sewa", value: `${f.stampYears} ${isEn ? "yr" : "tahun"}` });
  }
  if (f.signedDaysAgo !== undefined) out.push({ label: isEn ? "Signed" : "Ditandatangan", value: `${f.signedDaysAgo}${dayUnit}` });
  return out;
}

function getJurisdictionMeta(lang: StaffLang, category: StaffCategory, f: StaffCaseFacts) {
  const isEn = lang === "en";
  if (category === "gig_rider" || (category === "freelancer" && f.hiredVia === "platform")) {
    return {
      agency: isEn ? "Department of Labour (JTKSM) · e-Aduan Pekerja Gig" : "JTKSM · e-Aduan Pekerja Gig",
      officialUrl: "https://eaduan-gig.mohr.gov.my/",
      mirrorPath: "/portals/kesuma",
      emailTo: "jtksm@mohr.gov.my",
      lawBookLabel: isEn ? "Gig Workers Act 2025 (Act 872)" : "Akta Pekerja Gig 2025 (Akta 872)",
    };
  }
  if (category === "freelancer") {
    const overSmallClaims = (f.invoiceAmountRm ?? 0) > 5000;
    if (overSmallClaims) {
      return {
        agency: isEn
          ? "Magistrate's / Sessions Civil Court · Letter of Demand (>RM5,000)"
          : "Mahkamah Sivil / Surat Tuntutan Rasmi (>RM5,000)",
        officialUrl: "https://www.kehakiman.gov.my/",
        mirrorPath: "/lapor",
        emailTo: "",
        lawBookLabel: isEn ? "Civil Contract Demand (>RM5,000)" : "Tuntutan Sivil (>RM5,000)",
      };
    }
    return {
      agency: isEn
        ? "Magistrate's Court · Small Claims (Order 93, Form 198)"
        : "Mahkamah Majistret · Tuntutan Kecil (Aturan 93, Borang 198)",
      officialUrl: "https://www.kehakiman.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "",
      lawBookLabel: isEn ? "Order 93 Form 198" : "Aturan 93 Borang 198",
    };
  }
  if (category === "sme") {
    if (f.smeFocus === "payroll") {
      return {
        agency: isEn ? "EPF (i-Akaun) & PERKESO (ASSIST Portal)" : "KWSP (i-Akaun) & PERKESO (Portal ASSIST)",
        officialUrl: "https://www.kwsp.gov.my/",
        mirrorPath: "/portals/kwsp",
        emailTo: "",
        lawBookLabel: isEn ? "EPF & PERKESO 2026" : "KWSP & PERKESO 2026",
      };
    }
    return {
      agency: "LHDN · MyTax e-Duti Setem",
      officialUrl: "https://mytax.hasil.gov.my/",
      mirrorPath: "/portals/mytax",
      emailTo: "",
      lawBookLabel: isEn ? "Stamp Act 1949" : "Akta Setem 1949",
    };
  }
  if (f.location === "sabah") {
    return {
      agency: isEn ? "Department of Labour (JTK) Sabah" : "Jabatan Tenaga Kerja (JTK) Sabah",
      officialUrl: "https://jtksbh.mohr.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "jtksbh@mohr.gov.my",
      lawBookLabel: isEn ? "Sabah Labour Ordinance (Cap. 67)" : "Ordinan Buruh Sabah",
    };
  }
  if (f.location === "sarawak") {
    return {
      agency: isEn ? "Department of Labour (JTK) Sarawak" : "Jabatan Tenaga Kerja (JTK) Sarawak",
      officialUrl: "https://jtkswk.mohr.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "jtkswk@mohr.gov.my",
      lawBookLabel: isEn ? "Sarawak Labour Ordinance (Cap. 76)" : "Ordinan Buruh Sarawak",
    };
  }
  return {
    agency: isEn ? "Department of Labour Peninsular Malaysia (JTKSM)" : "Jabatan Tenaga Kerja Semenanjung Malaysia (JTKSM)",
    officialUrl: "https://www.workforworkers.com.my/",
    mirrorPath: "/portals/kesuma",
    emailTo: "jtksm@mohr.gov.my",
    lawBookLabel: isEn ? "Employment Act 1955" : "Akta Kerja 1955",
  };
}

function buildReportData(
  lang: StaffLang,
  category: StaffCategory,
  f: StaffCaseFacts,
  now: Date
): {
  report: StaffReportData;
  narration: StaffNarration;
  replyText: string;
} {
  const isEn = lang === "en";
  const loc = f.location ?? "peninsular";
  const meta = getJurisdictionMeta(lang, category, f);
  const complainantLabel = category === "sme" ? (isEn ? "Owner / Manager" : "Pemilik / Pengurus") : isEn ? "Complainant" : "Pengadu";
  const counterpartyLabel =
    category === "gig_rider" || (category === "freelancer" && f.hiredVia === "platform")
      ? isEn ? "Platform" : "Nama Platform"
      : category === "freelancer"
        ? isEn ? "Client" : "Nama Klien"
        : category === "sme"
          ? isEn ? "Company" : "Nama Syarikat"
          : isEn ? "Employer" : "Nama Majikan";

  const party =
    f.counterpartyName?.trim() ||
    (category === "gig_rider" || (category === "freelancer" && f.hiredVia === "platform")
      ? isEn ? "[Platform Name]" : "[nama platform]"
      : category === "freelancer"
        ? isEn ? "[Client Name]" : "[nama klien]"
        : category === "sme"
          ? isEn ? "[Your Company Name]" : "[Nama Syarikat Anda]"
          : isEn ? "[Employer Name]" : "[nama majikan]");

  const complainantPlaceholder =
    category === "sme"
      ? isEn ? "[Owner / Manager Name]" : "[Nama Pemilik / Pengurus]"
      : isEn ? "[Full Name as per MyKad]" : "[Nama Penuh seperti dalam MyKad]";

  const dateStr = now.toLocaleDateString(isEn ? "en-MY" : "ms-MY", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const refLine = f.referenceIds?.length
    ? isEn ? ` (Ref. No.: ${f.referenceIds.join(", ")})` : ` (No. Rujukan: ${f.referenceIds.join(", ")})`
    : "";

  const lineItems: StaffReportLineItem[] = [];
  let confirmedTotalRm = 0;
  let conditionalTotalRm = 0;
  const detailsParagraphs: string[] = [];
  const provisions: string[] = [];
  let subject = "";
  let lawText = "";
  let calcText = "";
  let politeStep1Message = "";
  let evidenceChecklist: string[] = [];
  let isFormalComplaint = category !== "sme";
  let hidePortalButton = false;

  if (category === "worker" && f.subIssue === "part_time_hourly") {
    const rate = f.hourlyRateRm ?? 6.5;
    const hrs = f.hoursThisMonth ?? 80;
    const pt = auditPartTimePay({
      hourlyRateRm: rate,
      hoursThisMonth: hrs,
      bossSetsShifts: f.bossSetsShifts ?? true,
    });
    confirmedTotalRm = pt.shortfallRm;
    const epfWageBase = round2(Math.max(pt.paidRm, pt.minimumDueRm));
    const epfFloor13 = calculateEpfContributions(epfWageBase, "citizen", "under_60").employerRm;
    const regionalActLabel =
      loc === "sabah"
        ? isEn ? "Sabah Labour Ordinance (Cap. 67)" : "Ordinan Buruh Sabah (Cap. 67)"
        : loc === "sarawak"
          ? isEn ? "Sarawak Labour Ordinance (Cap. 76)" : "Ordinan Buruh Sarawak (Cap. 76)"
          : isEn ? "Employment Act 1955 (Act 265)" : "Akta Kerja 1955 (Akta 265)";
    lineItems.push({
      label:
        pt.shortfallRm === 0
          ? isEn
            ? `Hourly pay verification (${rmText(rate)}/hr vs ${rmText(pt.minimumHourlyRm)}/hr min × ${hrs} hrs)`
            : `Semakan kadar sejam (${rmText(rate)}/jam berbanding minimum ${rmText(pt.minimumHourlyRm)}/jam × ${hrs} jam)`
          : isEn
            ? `Hourly wage shortfall (${rmText(pt.minimumHourlyRm)} − ${rmText(rate)}) × ${hrs} hrs`
            : `Kekurangan gaji sejam (${rmText(pt.minimumHourlyRm)} − ${rmText(rate)}) × ${hrs} jam`,
      amountRm: pt.shortfallRm,
    });
    if (pt.likelyEmployee) {
      lineItems.push({
        label: isEn
          ? `Illustrative employer EPF estimate (assumes Malaysian citizen under 60; verify eligibility and prior payment; 13% on ${rmText(epfWageBase)})`
          : `Anggaran ilustrasi KWSP majikan (andaian warganegara Malaysia bawah 60 tahun; sahkan kelayakan dan bayaran sedia ada; 13% atas ${rmText(epfWageBase)})`,
        amountRm: epfFloor13,
        conditional: true,
      });
      conditionalTotalRm = epfFloor13;
    }
    subject = pt.shortfallRm === 0
      ? isEn
        ? "Part-Time Hourly Pay Verification (Meets RM8.72/hr Minimum)"
        : "Semakan Kadar Gaji Sejam Sambilan (Menepati Minimum RM8.72/jam)"
      : isEn
        ? "Complaint Regarding Hourly Pay Below Statutory Minimum Rate (Minimum Wages Order 2024)"
        : "Aduan Kadar Gaji Sejam di Bawah Kadar Minimum (Perintah Gaji Minimum 2024)";
    if (pt.shortfallRm === 0) {
      isFormalComplaint = false;
      hidePortalButton = !pt.likelyEmployee;
    }
    const hrsSpecEn =
      f.hoursPerDay !== undefined && f.daysWorked !== undefined
        ? `${hrs} hours (${f.hoursPerDay}h/day × ${f.daysWorked} ${f.daysWorked === 1 ? "day" : "days"})`
        : `${hrs} hours`;
    const hrsSpecBm =
      f.hoursPerDay !== undefined && f.daysWorked !== undefined
        ? `${hrs} jam (${f.hoursPerDay} jam/hari × ${f.daysWorked} hari)`
        : `${hrs} jam`;
    detailsParagraphs.push(
      pt.shortfallRm === 0
        ? isEn
          ? `1. I work for ${party} and was paid ${rmText(rate)}/hour for ${hrsSpecEn} (${rmText(pt.paidRm)}), which meets Malaysia's statutory minimum hourly rate of ${rmText(pt.minimumHourlyRm)}/hour.`
          : `1. Saya bekerja dengan ${party} dan dibayar ${rmText(rate)} sejam bagi ${hrsSpecBm} (${rmText(pt.paidRm)}), yang menepati kadar minimum ${rmText(pt.minimumHourlyRm)} sejam.`
        : isEn
          ? `1. I work for ${party} and was paid ${rmText(rate)}/hour for ${hrsSpecEn} (${rmText(pt.paidRm)}), below Malaysia's statutory minimum hourly rate of ${rmText(pt.minimumHourlyRm)}/hour (${rmText(pt.minimumDueRm)} minimum due)${refLine}.`
          : `1. Saya bekerja dengan ${party} dan dibayar ${rmText(rate)} sejam bagi ${hrsSpecBm} (${rmText(pt.paidRm)}), sedangkan kadar minimum ialah ${rmText(pt.minimumHourlyRm)} sejam (${rmText(pt.minimumDueRm)} patut dibayar)${refLine}.`,
      pt.shortfallRm === 0
        ? isEn
          ? "2. Confirmed hourly wage shortfall owed today is RM0.00."
          : "2. Kekurangan kadar gaji sejam yang terhutang hari ini ialah RM0.00."
        : isEn
          ? `2. The confirmed wage shortfall owed to my account is ${rmText(confirmedTotalRm)}.`
          : `2. Jumlah kekurangan yang disahkan terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`,
      ...(pt.likelyEmployee
        ? [
            isEn
              ? `3. If you meet the applicable eligibility rules and these contributions have not already been paid, employer EPF and PERKESO may also apply. The ${rmText(epfFloor13)} employer EPF estimate assumes a Malaysian citizen under 60; verify your age category, citizenship and EPF statement before treating it as arrears.`
              : `3. Jika anda memenuhi syarat kelayakan dan caruman ini belum dibayar, KWSP majikan dan PERKESO mungkin turut terpakai. Anggaran KWSP majikan ${rmText(epfFloor13)} mengandaikan warganegara Malaysia bawah 60 tahun; sahkan kategori umur, kewarganegaraan dan penyata KWSP sebelum menganggapnya sebagai tunggakan.`,
          ]
        : []),
      ...(f.hoursPerDay !== undefined && f.hoursPerDay > 8
        ? [
            isEn
              ? `Note: Because you worked ${f.hoursPerDay} hours per day, any net working time beyond 8 hours/day (excluding unpaid meal breaks) may also qualify for 1.5× daily overtime under Malaysian labour law.`
              : `Nota: Memandangkan anda bekerja ${f.hoursPerDay} jam sehari, masa kerja bersih melebihi 8 jam sehari (tidak termasuk rehat makan tanpa gaji) mungkin turut layak tuntutan OT harian 1.5× di bawah undang-undang buruh Malaysia.`,
          ]
        : [])
    );
    provisions.push(
      isEn
        ? "Minimum Wages Order 2024 [P.U.(A) 376/2024]: minimum hourly rate of RM8.72/hour"
        : "Perintah Gaji Minimum 2024 [P.U.(A) 376/2024]: kadar minimum RM8.72 sejam",
      ...(pt.likelyEmployee
        ? [
            isEn
              ? `${regionalActLabel} & EPF Act 1991: workers under employer shift control may qualify for contributions; verify eligibility and payment records`
              : `${regionalActLabel} & Akta KWSP 1991: pekerja di bawah arahan syif mungkin layak menerima caruman; sahkan kelayakan dan rekod bayaran`,
          ]
        : [])
    );
    evidenceChecklist = isEn
      ? [
          "Bank-in / DuitNow receipts",
          ...(pt.likelyEmployee ? ["WhatsApp shift schedules from manager"] : ["Hours worked / booking records"]),
          "Offer message showing hourly rate",
        ]
      : [
          "Resit bank masuk / DuitNow",
          ...(pt.likelyEmployee ? ["Mesej WhatsApp jadual syif kerja"] : ["Rekod jam bekerja"]),
          "Mesej tawaran kerja kadar sejam",
        ];
    lawText = isEn
      ? "Under Minimum Wages Order 2024, hourly workers must be paid at least RM8.72/hr. Employer EPF/SOCSO eligibility depends on worker status and payment records; the separate EPF estimate assumes a Malaysian citizen under 60."
      : "Di bawah Perintah Gaji Minimum 2024, kadar minimum ialah RM8.72 sejam. Kelayakan KWSP/PERKESO bergantung pada status pekerja dan rekod bayaran; anggaran KWSP berasingan mengandaikan warganegara Malaysia bawah 60 tahun.";
    calcText = isEn
      ? `Shortfall ${rmText(pt.hourlyShortfallRm)}/hr × ${hrs} hours = ${rmText(confirmedTotalRm)} owed now.`
      : `Kekurangan ${rmText(pt.hourlyShortfallRm)}/jam × ${hrs} jam = ${rmText(confirmedTotalRm)} terhutang sekarang.`;
    politeStep1Message = pt.shortfallRm === 0
      ? isEn
        ? `Hi Boss, I checked my hours (${hrs}h at ${rmText(rate)}/hr) — hourly rate meets RM8.72/hr${pt.likelyEmployee ? ", though since shifts are fixed, could we also confirm EPF/PERKESO registration?" : "."} Thank you.`
        : `Hai Bos, saya semak rekod ${hrs} jam (${rmText(rate)}/jam) — kadar sejam menepati RM8.72/jam${pt.likelyEmployee ? ", cuma memandangkan jadual syif ditetapkan, boleh semak pendaftaran KWSP/PERKESO?" : "."} Terima kasih.`
      : isEn
        ? `Hi Boss, I noticed my pay for ${hrs} hours was calculated at ${rmText(rate)}/hr, below Malaysia's RM8.72/hr minimum rate (difference ${rmText(confirmedTotalRm)}). Could we adjust this in the next payout? Thank you.`
        : `Hai Bos, saya perasan bayaran bagi ${hrs} jam dikira pada ${rmText(rate)}/jam, di bawah kadar minimum RM8.72/jam (beza ${rmText(confirmedTotalRm)}). Boleh laraskan dalam bayaran seterusnya? Terima kasih.`;
  } else if (category === "worker" && f.subIssue === "unpaid_wages_termination") {
    const wage = f.basicSalaryRm ?? 2100;
    const months = f.unpaidMonths ?? 1;
    const unpaidRm = round2(wage * months);
    const noticeWeeks = f.noticeWeeks ?? 4;
    const noticeRm = f.terminatedWithoutNotice ? round2(wage * (noticeWeeks / 4)) : 0;
    confirmedTotalRm = round2(unpaidRm + noticeRm);
    const actName =
      loc === "sabah"
        ? isEn ? "Sabah Labour Ordinance (Cap. 67)" : "Ordinan Buruh Sabah (Cap. 67)"
        : loc === "sarawak"
          ? isEn ? "Sarawak Labour Ordinance (Cap. 76)" : "Ordinan Buruh Sarawak (Cap. 76)"
          : isEn ? "Employment Act 1955 (Act 265)" : "Akta Kerja 1955 (Akta 265)";
    const sWage =
      loc === "peninsular"
        ? isEn ? "Section 19" : "Seksyen 19"
        : loc === "sabah"
          ? isEn ? "Section 110" : "Seksyen 110"
          : isEn ? "Section 111" : "Seksyen 111";
    const sNotice = isEn ? "Sections 12 & 13" : "Seksyen 12 & 13";
    const monthsEn = months === 1 ? "1 month" : `${months} months`;

    lineItems.push({
      label: isEn ? `Unpaid salary (${monthsEn} × ${rmText(wage)})` : `Gaji tertunggak (${months} bulan × ${rmText(wage)})`,
      amountRm: unpaidRm,
    });
    if (noticeRm > 0) {
      lineItems.push({
        label: isEn ? `Pay in lieu of notice (${noticeWeeks} weeks)` : `Bayaran ganti notis (${noticeWeeks} minggu)`,
        amountRm: noticeRm,
      });
    }

    subject = f.terminatedWithoutNotice
      ? isEn ? "Unpaid Wages and Summary Termination Without Written Notice" : "Gaji tidak dibayar dan penamatan kerja tanpa notis"
      : isEn ? "Complaint Regarding Unpaid Monthly Wages" : "Aduan Tunggakan Gaji Belum Dibayar oleh Majikan";
    detailsParagraphs.push(
      isEn
        ? `1. I wish to report unpaid salary against ${party} for ${monthsEn} at a basic salary of ${rmText(wage)}/month (${rmText(unpaidRm)} total) still owed to my account${refLine}.`
        : `1. Saya ingin membuat aduan terhadap ${party} mengenai gaji pokok ${rmText(wage)} sebulan selama ${months} bulan (${rmText(unpaidRm)}) yang belum dibayar ke akaun saya${refLine}.`
    );
    if (f.terminatedWithoutNotice) {
      detailsParagraphs.push(
        isEn
          ? `2. My employer also instructed me to stop coming to work with immediate effect without written notice or indemnity in lieu (${rmText(noticeRm)}, calculated at ${noticeWeeks} weeks — statutory minimum is 4 weeks for <2 yrs, 6 weeks for 2 to <5 yrs, 8 weeks for 5+ yrs). Important: send a polite message asking the employer to confirm the termination in writing to prevent any false AWOL allegation, and note the strict 60-day deadline to file an unfair dismissal representation at JPP under Section 20 IRA 1967.`
          : `2. Majikan juga mengarahkan saya berhenti kerja serta-merta tanpa notis bertulis atau bayaran ganti notis (${rmText(noticeRm)} untuk ${noticeWeeks} minggu — kadar statutori: 4 minggu <2 tahun, 6 minggu 2 hingga <5 tahun, 8 minggu ≥5 tahun). Penting: hantar mesej sopan meminta pengesahan bertulis penamatan kerja bagi mengelakkan dakwaan ponteng kerja (AWOL), dan ambil maklum had 60 hari untuk aduan pemecatan tidak adil di JPP di bawah Seksyen 20 Akta Perhubungan Perusahaan 1967.`
      );
      provisions.push(
        isEn ? `${actName} (${sWage}): wages must be paid within 7 days after the wage period ends` : `${actName} (${sWage}): gaji wajib dibayar dalam 7 hari selepas tamat tempoh gaji`,
        isEn ? `${actName} (${sNotice}): immediate termination without notice requires indemnity in lieu (4/6/8 weeks by tenure)` : `${actName} (${sNotice}): penamatan tanpa notis memerlukan bayaran ganti notis (4/6/8 minggu mengikut tempoh khidmat)`,
        isEn ? "Industrial Relations Act 1967, Section 20: 60-day time limit from dismissal date to file unfair dismissal at JPP" : "Akta Perhubungan Perusahaan 1967, Seksyen 20: tempoh 60 hari dari tarikh pemecatan untuk representasi pemecatan tidak adil di JPP"
      );
    } else {
      provisions.push(
        isEn ? `${actName} (${sWage}): earned wages must be paid within 7 days after the wage period ends without delay` : `${actName} (${sWage}): upah kerja wajib dibayar dalam tempoh 7 hari selepas tamat tempoh gaji tanpa kelewatan`
      );
    }
    detailsParagraphs.push(
      isEn ? `${f.terminatedWithoutNotice ? "3" : "2"}. Total confirmed amount still owed to my account is ${rmText(confirmedTotalRm)}.` : `${f.terminatedWithoutNotice ? "3" : "2"}. Jumlah keseluruhan yang masih terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`
    );

    evidenceChecklist = isEn
      ? [
          ...(f.terminatedWithoutNotice ? ["WhatsApp/SMS termination instructions (and written confirmation message)"] : ["Payslips / employment letter confirming monthly basic salary"]),
          "Bank transfer history showing missing salary months",
          "Shift roster or attendance proof",
        ]
      : [
          ...(f.terminatedWithoutNotice ? ["Mesej WhatsApp/SMS arahan berhenti kerja (dan mesej pengesahan bertulis)"] : ["Slip gaji / surat lantikan yang menunjukkan gaji pokok bulanan"]),
          "Penyata bank masuk gaji yang menunjukkan bulan tertunggak",
          "Rekod kehadiran / jadual syif",
        ];
    lawText = f.terminatedWithoutNotice
      ? isEn
        ? `Checked ${actName}: unpaid salaries beyond 7 days and termination without notice both give you a clear statutory claim.`
        : `Semakan ${actName}: tunggakan gaji melebihi 7 hari dan penamatan tanpa notis kedua-duanya memberi hak tuntutan yang jelas.`
      : isEn
        ? `Checked ${actName} (${sWage}): earned monthly wages must be paid within 7 days after the wage period ends.`
        : `Semakan ${actName} (${sWage}): gaji bulanan wajib dibayar dalam tempoh 7 hari selepas tamat tempoh gaji.`;
    calcText = isEn
      ? `Unpaid salary (${rmText(unpaidRm)})${noticeRm > 0 ? ` + notice pay (${rmText(noticeRm)})` : ""} = ${rmText(confirmedTotalRm)} total.`
      : `Gaji tertunggak (${rmText(unpaidRm)})${noticeRm > 0 ? ` + ganti notis (${rmText(noticeRm)})` : ""} = ${rmText(confirmedTotalRm)} jumlah.`;
    politeStep1Message = f.terminatedWithoutNotice
      ? isEn
        ? `Hi Boss / HR, following your recent instruction asking me not to report to work, could you confirm my employment status in writing and let me know when my ${monthsEn} unpaid salary (${rmText(unpaidRm)})${noticeRm > 0 ? ` plus notice pay (${rmText(noticeRm)})` : ""} will be credited? Total ${rmText(confirmedTotalRm)}. Thank you.`
        : `Hai Bos / HR, susulan arahan baru-baru ini supaya saya tidak datang kerja, mohon pengesahan bertulis status kerja saya serta tarikh bayaran tunggakan gaji ${months} bulan (${rmText(unpaidRm)})${noticeRm > 0 ? ` dan ganti notis (${rmText(noticeRm)})` : ""} berjumlah ${rmText(confirmedTotalRm)}. Terima kasih.`
      : isEn
        ? `Hi Boss / HR, friendly check-in regarding my ${monthsEn} of unpaid salary (${rmText(unpaidRm)} total). Could you let me know when it will be credited? Thank you.`
        : `Hai Bos / HR, pertanyaan mesra mengenai gaji saya yang tertunggak selama ${months} bulan berjumlah ${rmText(unpaidRm)}. Boleh maklumkan bila bayaran akan dikreditkan? Terima kasih.`;
  } else if (category === "worker") {
    const basic = f.basicSalaryRm ?? 1700;
    const hrs = f.otHours ?? 0;
    const otType = f.otType ?? "normal";
    const mult = otType === "ph" ? 3.0 : otType === "rest" ? 2.0 : 1.5;
    const paidOt = f.otPaidRm ?? 0;
    const floor = Math.max(basic, STATUTORY_CONSTANTS_2026.minimumWageRm);
    const coveredByEa = basic <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm || f.manualOrDriver === true;
    const actName =
      loc === "sabah"
        ? isEn ? "Sabah Labour Ordinance (Cap. 67)" : "Ordinan Buruh Sabah (Cap. 67)"
        : loc === "sarawak"
          ? isEn ? "Sarawak Labour Ordinance (Cap. 76)" : "Ordinan Buruh Sarawak (Cap. 76)"
          : isEn ? "Employment Act 1955 (Act 265)" : "Akta Kerja 1955 (Akta 265)";

    const otSectionCitation =
      loc === "sabah"
        ? isEn
          ? `${actName}, Sections 104A / 104C: OT rate 1.5× (normal day), 2.0× (rest day), 3.0× (public holiday)`
          : `${actName}, Seksyen 104A / 104C: kadar OT 1.5× (hari biasa), 2.0× (hari rehat), 3.0× (cuti umum)`
        : loc === "sarawak"
          ? isEn
            ? `${actName}, Sections 105A / 105C: OT rate 1.5× (normal day), 2.0× (rest day), 3.0× (public holiday)`
            : `${actName}, Seksyen 105A / 105C: kadar OT 1.5× (hari biasa), 2.0× (hari rehat), 3.0× (cuti umum)`
          : isEn
            ? `${actName}, Sections 60A / 60I: OT rate 1.5× (normal day), 2.0× (rest day), 3.0× (public holiday)`
            : `${actName}, Seksyen 60A / 60I: kadar OT 1.5× (hari biasa), 2.0× (hari rehat), 3.0× (cuti umum)`;

    const audit = auditEmployeePayroll({
      id: "staff-detail",
      name: isEn ? "Complainant" : "Pengadu",
      citizenship: "citizen",
      ageGroup: "under_60",
      basicSalaryRm: basic,
      fixedAllowanceRm: f.fixedAllowanceRm ?? 0,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: otType === "normal" ? hrs : 0,
      restDayHours: 0,
      publicHolidayHours: 0,
      lindung24JamOptOut: f.lindungOptedOut ?? false,
      declaredPayslip: {
        basicPaidRm: basic,
        allowancePaidRm: f.fixedAllowanceRm ?? 0,
        otPaidRm: paidOt,
        epfEmployeeDeductedRm: 0,
        epfEmployerContributedRm: 0,
        socsoEmployeeDeductedRm: 0,
        socsoEmployerContributedRm: 0,
        eisEmployeeDeductedRm: 0,
        eisEmployerContributedRm: 0,
        lindung24JamDeductedRm: f.lindungOptedOut ? (f.lindungDeductedRm ?? 15.4) : 0,
        netPaidRm: basic + paidOt,
      },
    });

    const hrp = floor / 26 / 8;
    const expectedOt = round2(hrp * mult * hrs);
    const otShortfall = round2(Math.max(0, expectedOt - paidOt));
    const minWageShortfall = basic < 1700 ? round2(1700 - basic) : 0;
    const lindungRefund = f.lindungOptedOut ? round2(f.lindungDeductedRm ?? 15.4) : 0;
    const allowanceShortfall = f.unpaidAllowanceRm ? round2(f.unpaidAllowanceRm) : 0;

    if (coveredByEa) {
      if (minWageShortfall > 0) {
        lineItems.push({
          label: isEn ? `Minimum wage shortfall (${rmText(1700)} − ${rmText(basic)})` : `Kekurangan gaji minimum (${rmText(1700)} − ${rmText(basic)})`,
          amountRm: minWageShortfall,
        });
      }
      if (otShortfall > 0) {
        lineItems.push({
          label: isEn
            ? `OT shortfall ${hrs} hrs (${mult}× = ${rmText(expectedOt)}, paid ${rmText(paidOt)})`
            : `Kekurangan OT ${hrs} jam (${mult}× = ${rmText(expectedOt)}, dibayar ${rmText(paidOt)})`,
          amountRm: otShortfall,
        });
      }
      if (allowanceShortfall > 0) {
        lineItems.push({
          label: isEn ? "Unpaid fixed / agreed allowance" : "Elaun tetap / dipersetujui tidak dibayar",
          amountRm: allowanceShortfall,
        });
      }
      if (lindungRefund > 0) {
        lineItems.push({
          label: isEn ? "LINDUNG 24 Jam deduction after opt-out" : "Potongan LINDUNG 24 Jam selepas tarik diri",
          amountRm: lindungRefund,
        });
      }
      confirmedTotalRm = round2(minWageShortfall + otShortfall + allowanceShortfall + lindungRefund);
      if (confirmedTotalRm === 0 && !f.epfNotDeducted) {
        isFormalComplaint = false;
        hidePortalButton = true;
        lineItems.push({
          label: isEn
            ? `OT verification (${hrs} hrs × ${mult}× = ${rmText(expectedOt)}, paid ${rmText(paidOt)} → RM0.00 shortfall)`
            : `Semakan OT (${hrs} jam × ${mult}× = ${rmText(expectedOt)}, dibayar ${rmText(paidOt)} → kekurangan RM0.00)`,
          amountRm: 0,
        });
      }
    } else {
      isFormalComplaint = false;
      hidePortalButton = true;
      confirmedTotalRm = 0;
      conditionalTotalRm = otShortfall;
      lineItems.push({
        label: isEn ? `Contract reference OT (${hrs} hrs × ${mult}× − paid ${rmText(paidOt)})` : `Rujukan kontrak OT (${hrs} jam × ${mult}× − dibayar ${rmText(paidOt)})`,
        amountRm: otShortfall,
        conditional: true,
      });
    }

    const extraSubTagsEn: string[] = [];
    const extraSubTagsBm: string[] = [];
    if (minWageShortfall > 0) {
      extraSubTagsEn.push("Minimum Wage");
      extraSubTagsBm.push("Gaji Minimum");
    }
    extraSubTagsEn.push("Overtime (OT)");
    extraSubTagsBm.push("Kerja Lebih Masa (OT)");
    if (allowanceShortfall > 0) {
      extraSubTagsEn.push("Unpaid Allowance");
      extraSubTagsBm.push("Elaun Tertunggak");
    }
    if (lindungRefund > 0) {
      extraSubTagsEn.push("LINDUNG Opt-Out Deduction");
      extraSubTagsBm.push("Potongan LINDUNG 24 Jam");
    }
    if (f.epfNotDeducted) {
      extraSubTagsEn.push("Missing EPF");
      extraSubTagsBm.push("Tiada Caruman KWSP");
    }

    subject = !coveredByEa
      ? isEn
        ? "Internal HR / Contract Review Request for Extra Hours Worked (>RM4,000 Role)"
        : "Permohonan Semakan Polisi Syarikat Bagi Bayaran Kerja Lebih Masa"
      : !isFormalComplaint
        ? isEn
          ? "Overtime (OT) Payslip Verification Summary (No Statutory Shortfall)"
          : "Semakan Bayaran Kerja Lebih Masa (OT) — Tiada Kekurangan"
        : isEn
          ? `Complaint Regarding Unpaid ${extraSubTagsEn.join(", ")}`
          : `Aduan Tunggakan ${extraSubTagsBm.join(", ")}`;

    if (coveredByEa) {
      const paidPhraseEn = paidOt === 0 ? "received no OT pay (RM0.00)" : `received ${isFormalComplaint ? "only " : ""}${rmText(paidOt)} for OT pay`;
      const paidPhraseBm = paidOt === 0 ? "tiada bayaran OT diterima (RM0.00)" : `menerima ${rmText(paidOt)} bagi bayaran OT`;
      detailsParagraphs.push(
        isEn
          ? `1. I am employed by ${party} with a basic pay of ${rmText(basic)}/month, worked ${hrs} hours of ${otType === "rest" ? "rest day " : otType === "ph" ? "public holiday " : ""}OT (${mult}×), and ${paidPhraseEn}${refLine}.`
          : `1. Saya bekerja dengan ${party} dengan gaji pokok ${rmText(basic)} sebulan, melaksanakan ${hrs} jam OT ${otType === "rest" ? "hari rehat " : otType === "ph" ? "cuti umum " : ""}(${mult}×), dan ${paidPhraseBm}${refLine}.`,
        isEn
          ? `2. Based on the statutory hourly rate of ${rmText(round2(hrp))}/hour (from RM${fmtMoney(floor)} ÷ 26 ÷ 8), OT pay due is ${rmText(expectedOt)} (shortfall ${rmText(otShortfall)})${minWageShortfall > 0 ? `, plus basic pay minimum wage shortfall ${rmText(minWageShortfall)}` : ""}${allowanceShortfall > 0 ? `, plus unpaid allowance ${rmText(allowanceShortfall)}` : ""}${lindungRefund > 0 ? `, plus LINDUNG 24 Jam opt-out refund ${rmText(lindungRefund)}` : ""}.${otType === "rest" && basic > 4000 ? " Note: Monthly-rated rest day work also follows statutory First Schedule / s.60(3)(b) tiers." : ""}`
          : `2. Mengikut kadar asas ${rmText(round2(hrp))}/jam (RM${fmtMoney(floor)} ÷ 26 ÷ 8), bayaran OT sepatutnya ialah ${rmText(expectedOt)} (kekurangan ${rmText(otShortfall)})${minWageShortfall > 0 ? `, ditambah kekurangan gaji pokok minimum ${rmText(minWageShortfall)}` : ""}${allowanceShortfall > 0 ? `, ditambah elaun tertunggak ${rmText(allowanceShortfall)}` : ""}${lindungRefund > 0 ? `, serta pemulangan potongan LINDUNG 24 Jam ${rmText(lindungRefund)}` : ""}.${otType === "rest" && basic > 4000 ? " Nota: Kerja hari rehat bergaji bulanan tertakluk kepada jadual gaji harian/sejam akta." : ""}`,
        ...(f.epfNotDeducted
          ? [
              isEn
                ? "3. In addition, the employer failed to deduct and remit mandatory EPF/KWSP contributions; file a missing-contribution report via KWSP i-Akaun / e-Caruman or visit the nearest KWSP counter alongside this labour report."
                : "3. Selain itu, majikan didapati tidak mencarum caruman wajib KWSP; laporan caruman tertunggak boleh dibuat melalui KWSP i-Akaun atau kaunter KWSP berdekatan di samping aduan buruh ini.",
            ]
          : []),
        isEn
          ? `${f.epfNotDeducted ? "4" : "3"}. Total confirmed amount still owed to my account is ${rmText(confirmedTotalRm)}.`
          : `${f.epfNotDeducted ? "4" : "3"}. Jumlah keseluruhan yang dianggarkan masih terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`
      );
      if (basic > 4000 && f.manualOrDriver) {
        const tierSecEn = otType === "rest" ? ", Sections 60(3)(b) & 60I" : otType === "ph" ? ", Sections 60D & 60I" : ", Sections 60A & 60I";
        const tierSecBm = otType === "rest" ? ", Seksyen 60(3)(b) & 60I" : otType === "ph" ? ", Seksyen 60D & 60I" : ", Seksyen 60A & 60I";
        provisions.push(
          isEn
            ? `${actName}, First Schedule paragraph 2${tierSecEn}: manual workers and drivers qualify for statutory OT even above RM4,000`
            : `${actName}, Jadual Pertama perenggan 2${tierSecBm}: pekerja manual atau pemandu layak OT walaupun gaji >RM4,000`
        );
      } else {
        provisions.push(otSectionCitation);
      }
      if (minWageShortfall > 0 || audit.findings.some((x) => x.code === "MIN_WAGE_BELOW_1700")) {
        provisions.push(
          isEn
            ? "Minimum Wages Order 2024 [P.U.(A) 376/2024]: minimum monthly basic salary RM1,700.00"
            : "Perintah Gaji Minimum 2024 [P.U.(A) 376/2024]: gaji pokok minimum RM1,700.00 sebulan"
        );
      }
      if (allowanceShortfall > 0) {
        provisions.push(
          isEn
            ? `${actName}, Sections 2 & 19: agreed fixed allowances form part of wages and must be paid within 7 days`
            : `${actName}, Seksyen 2 & 19: elaun tetap yang dipersetujui adalah sebahagian upah dan wajib dibayar`
        );
      }
      if (lindungRefund > 0) {
        provisions.push(
          isEn ? "PERKESO LINDUNG 24 Jam (SKBBK): no deduction permitted after signed opt-out" : "PERKESO LINDUNG 24 Jam (SKBBK): tiada potongan selepas perakuan tarik diri"
        );
      }
      if (f.epfNotDeducted) {
        provisions.push(
          isEn ? "EPF Act 1991 (Act 452): mandatory monthly employee & employer EPF contributions (report via KWSP i-Akaun)" : "Akta KWSP 1991 (Akta 452): caruman wajib bulanan majikan & pekerja (lapor di KWSP i-Akaun)"
        );
      }
    } else {
      detailsParagraphs.push(
        isEn ? `1. My basic salary with ${party} (${rmText(basic)}) exceeds RM4,000/month in a non-manual / executive role.` : `1. Gaji pokok saya bersama ${party} melebihi RM4,000 (${rmText(basic)}) bagi peranan pejabat bukan manual.`,
        isEn
          ? "2. Under Employment Act 1955 First Schedule, statutory OT does not apply automatically — review your employment contract or HR policy for contractual OT or Time-Off-In-Lieu (TOIL) instead of filing a statutory JTKSM claim."
          : "2. Kelayakan OT statutori Akta Kerja 1955 tidak terpakai secara automatik; sila rujuk kontrak kerja atau polisi HR untuk bayaran OT syarikat atau cuti ganti (TOIL) sebelum membuat sebarang aduan."
      );
      provisions.push(
        isEn ? `${actName}, First Schedule: check employment contract terms for non-manual roles above RM4,000` : `${actName}, Jadual Pertama: semak terma OT dalam kontrak pekerjaan bagi peranan melebihi RM4,000`
      );
    }

    evidenceChecklist = isEn
      ? [
          "Payslip screenshot showing basic pay, OT paid, and deductions",
          "WhatsApp roster or supervisor OT approval",
          ...(f.lindungOptedOut ? ["Signed LINDUNG 24 Jam opt-out confirmation"] : []),
          ...(f.epfNotDeducted ? ["KWSP i-Akaun statement showing missing monthly contributions"] : []),
        ]
      : [
          "Tangkap layar slip gaji (gaji pokok, bayaran OT & potongan)",
          "Mesej WhatsApp jadual kerja / kelulusan OT",
          ...(f.lindungOptedOut ? ["Salinan pengesahan tarik diri LINDUNG 24 Jam"] : []),
          ...(f.epfNotDeducted ? ["Penyata KWSP i-Akaun yang menunjukkan tiada caruman bulanan"] : []),
        ];

    lawText = !coveredByEa
      ? isEn
        ? "Above RM4,000 in an office role, statutory Act 265 OT doesn't apply automatically — I drafted a contract review check instead."
        : "Melebihi RM4,000 bagi kerja pejabat, OT statutori Akta 265 tidak terpakai automatik — saya sediakan draf semakan kontrak."
      : isEn
        ? `Checked ${meta.lawBookLabel}: using RM${fmtMoney(floor)} base (${rmText(round2(hrp))}/hr), subtracted the ${rmText(paidOt)} you already received.`
        : `Semakan ${meta.lawBookLabel}: guna asas RM${fmtMoney(floor)} (${rmText(round2(hrp))}/jam), ditolak ${rmText(paidOt)} yang sudah dibayar.`;
    calcText = !coveredByEa
      ? isEn ? `Contract reference shortfall: ${rmText(otShortfall)}.` : `Nilai rujukan kontrak: ${rmText(otShortfall)}.`
      : isEn
        ? `OT shortfall ${rmText(otShortfall)}${minWageShortfall > 0 ? ` + min wage ${rmText(minWageShortfall)}` : ""}${allowanceShortfall > 0 ? ` + allowance ${rmText(allowanceShortfall)}` : ""}${lindungRefund > 0 ? ` + LINDUNG ${rmText(lindungRefund)}` : ""} = ${rmText(confirmedTotalRm)} owed now.`
        : `Baki OT ${rmText(otShortfall)}${minWageShortfall > 0 ? ` + gaji min ${rmText(minWageShortfall)}` : ""}${allowanceShortfall > 0 ? ` + elaun ${rmText(allowanceShortfall)}` : ""}${lindungRefund > 0 ? ` + LINDUNG ${rmText(lindungRefund)}` : ""} = ${rmText(confirmedTotalRm)} terhutang.`;
    politeStep1Message = !coveredByEa
      ? isEn
        ? `Hi HR / Manager, I'd like to check our company policy or TOIL arrangement for the ${hrs} extra hours worked (${rmText(otShortfall)} contractual reference). Thank you!`
        : `Hai HR / Pengurus, saya ingin semak polisi syarikat atau cuti ganti (TOIL) bagi ${hrs} jam kerja tambahan saya. Terima kasih!`
      : !isFormalComplaint
        ? isEn
          ? `Hi Boss / HR, I verified my ${hrs}h OT calculation (${rmText(expectedOt)} statutory vs ${rmText(paidOt)} paid) — everything is settled with RM0.00 shortfall. Thank you!`
          : `Hai Bos / HR, saya telah semak kiraan ${hrs} jam OT (statutori ${rmText(expectedOt)} berbanding bayaran ${rmText(paidOt)}) — tiada kekurangan dan semuanya mencukupi. Terima kasih!`
        : basic > 4000 && f.manualOrDriver
          ? isEn
            ? `Hi Boss / HR, under Employment Act 1955 First Schedule para 2, manual/driver roles still qualify for statutory ${otType === "rest" ? "rest day " : otType === "ph" ? "public holiday " : ""}OT even above RM4,000. My ${hrs}h OT (${rmText(otShortfall)})${allowanceShortfall > 0 ? ` + unpaid allowance (${rmText(allowanceShortfall)})` : ""}${lindungRefund > 0 ? ` + LINDUNG refund (${rmText(lindungRefund)})` : ""} comes to ${rmText(confirmedTotalRm)}${f.epfNotDeducted ? ", and EPF/KWSP wasn't remitted" : ""} — could we include this in the next payroll? Thank you!`
            : `Hai Bos / HR, di bawah Jadual Pertama perenggan 2 Akta Kerja 1955, pekerja manual/pemandu layak OT statutori walaupun gaji melebihi RM4,000. Baki ${hrs} jam OT (${rmText(otShortfall)})${allowanceShortfall > 0 ? ` + elaun tertunggak (${rmText(allowanceShortfall)})` : ""}${lindungRefund > 0 ? ` + LINDUNG 24 Jam (${rmText(lindungRefund)})` : ""} berjumlah ${rmText(confirmedTotalRm)}${f.epfNotDeducted ? ", selain caruman KWSP yang belum direkodkan" : ""} — boleh masukkan dalam gaji seterusnya? Terima kasih!`
          : isEn
            ? `Hi Boss / HR, I checked my payslip${paidOt > 0 ? ` — after counting the ${rmText(paidOt)} paid,` : " —"} there is still ${rmText(confirmedTotalRm)} owed for my ${hrs}h OT${minWageShortfall > 0 ? " + RM1,700 basic floor" : ""}${allowanceShortfall > 0 ? ` + unpaid allowance (${rmText(allowanceShortfall)})` : ""}${lindungRefund > 0 ? ` + LINDUNG opt-out refund (${rmText(lindungRefund)})` : ""}${f.epfNotDeducted ? ", and my EPF/KWSP contribution wasn't remitted" : ""}. Could we adjust this in the next payout? Thank you!`
            : `Hai Bos / HR, ${paidOt > 0 ? `selepas kira bayaran OT ${rmText(paidOt)} yang diterima, ` : ""}masih ada baki ${rmText(confirmedTotalRm)} bagi ${hrs} jam OT${minWageShortfall > 0 ? " + gaji asas RM1,700" : ""}${allowanceShortfall > 0 ? ` + elaun tertunggak (${rmText(allowanceShortfall)})` : ""}${lindungRefund > 0 ? ` + LINDUNG 24 Jam (${rmText(lindungRefund)})` : ""}${f.epfNotDeducted ? ", selain caruman KWSP yang belum direkodkan" : ""}. Boleh laraskan pada gaji seterusnya? Terima kasih!`;
  } else if (category === "gig_rider") {
    const payout = f.pendingPayoutRm ?? 0;
    const daysSince = f.daysSinceWorkCompleted ?? 0;
    const suspDays = f.suspensionDays ?? 0;
    const avgDaily = f.averageDailyEarningsRm ?? 0;
    const paidSusp = f.suspensionAlreadyPaidRm ?? 0;
    const penaltyRm = f.wrongfulDeductionRm ? round2(f.wrongfulDeductionRm) : 0;

    const gig = auditGigCase({
      workerName: isEn ? "Complainant" : "Pengadu",
      roleType: "gig_rider",
      platformOrClientName: party,
      hasWrittenAgreement: true,
      statesFeeFormula: true,
      statesPaymentTimeline: false,
      statesSuspensionProcess: true,
      invoiceOrPayoutAmountRm: payout,
      daysSinceWorkCompleted: daysSince,
      isSuspended: suspDays > 0,
      suspensionDaysElapsed: suspDays,
      averageDailyEarningsRm: avgDaily,
      backPayPaidRm: paidSusp,
      platformSkspsDeductedRm: 0,
      monthlyGrossGigIncomeRm: 0,
      annualISaraanContributedRm: 0,
    });

    const hasPayout = f.riderIssue === "payout" || f.riderIssue === "both" || (payout > 0 && f.riderIssue !== "suspension");
    const hasSusp = f.riderIssue === "suspension" || f.riderIssue === "both" || suspDays > 0;
    const payoutDue = hasPayout && gig.isPayoutOverdue ? round2(payout) : 0;
    const isPayoutInWindow = hasPayout && payout > 0 && !gig.isPayoutOverdue;
    const payoutInWindow = isPayoutInWindow && !hasSusp && penaltyRm === 0;
    const suspDue = hasSusp && suspDays > 0 ? gig.backPayShortfallRm : 0;
    const expectedSuspHalf = hasSusp && suspDays > 0 ? round2(suspDays * avgDaily * 0.5) : 0;
    const inquiryBreached14 = hasSusp && suspDays > 14 && f.inquiryOutcome !== "no_fault";

    if (f.inquiryOutcome === "no_fault") {
      confirmedTotalRm = round2(payoutDue + suspDue + penaltyRm);
      conditionalTotalRm = 0;
    } else {
      confirmedTotalRm = round2(payoutDue + penaltyRm);
      conditionalTotalRm = suspDue;
    }

    const isNoFaultZeroDue = f.inquiryOutcome === "no_fault" && confirmedTotalRm === 0;
    const isOngoingWithinCapOnly =
      hasSusp && !inquiryBreached14 && confirmedTotalRm === 0 && f.inquiryOutcome === "ongoing" && payoutDue === 0;
    if (payoutInWindow || isNoFaultZeroDue || isOngoingWithinCapOnly) {
      isFormalComplaint = false;
      hidePortalButton = true;
    }

    if (payoutDue > 0) {
      const overdueEn = gig.daysOverdue === 1 ? "1 day" : `${gig.daysOverdue} days`;
      lineItems.push({
        label: isEn ? `Overdue delivery payout (${overdueEn} late past 7-day limit)` : `Bayaran penghantaran tertunggak (${gig.daysOverdue} hari lewat)`,
        amountRm: payoutDue,
      });
    } else if (isPayoutInWindow) {
      lineItems.push({
        label: isEn ? `Completed payout ${rmText(payout)} (Within 7-day limit — Day ${daysSince})` : `Bayaran selesai ${rmText(payout)} (Masih dalam had 7 hari — hari ke-${daysSince})`,
        amountRm: 0,
      });
    }
    if (penaltyRm > 0) {
      lineItems.push({
        label: isEn ? "Wrongful penalty deduction dispute" : "Pertikaian potongan penalti tidak sah",
        amountRm: penaltyRm,
      });
    }
    if (suspDue > 0) {
      lineItems.push({
        label: isEn
          ? `Suspension pay for ${suspDays} days (${suspDays} × 50% × ${rmText(avgDaily)}${paidSusp > 0 ? ` − ${rmText(paidSusp)}` : ""})`
          : `Bayaran penggantungan ${suspDays} hari (${suspDays} × 50% × ${rmText(avgDaily)}${paidSusp > 0 ? ` − ${rmText(paidSusp)}` : ""})`,
        amountRm: suspDue,
        conditional: f.inquiryOutcome !== "no_fault",
      });
    } else if (hasSusp && suspDays > 0) {
      lineItems.push({
        label: isEn
          ? `Suspension allowance settled (${suspDays}d × 50% × ${rmText(avgDaily)} = ${rmText(expectedSuspHalf)}, paid ${rmText(paidSusp)})`
          : `Elaun penggantungan dilangsaikan (${suspDays} hari × 50% × ${rmText(avgDaily)} = ${rmText(expectedSuspHalf)}, dibayar ${rmText(paidSusp)})`,
        amountRm: 0,
      });
    }

    if (payoutInWindow) {
      subject = isEn
        ? "Gig Payout Schedule Check (Within Act 872 7-Day Statutory Limit)"
        : "Semakan Jadual Bayaran Gig (Masih Dalam Had 7 Hari Akta 872)";
    } else if (isNoFaultZeroDue) {
      subject = isEn
        ? "Gig Suspension Backpay Verification (Cleared & Settled)"
        : "Semakan Elaun Penggantungan Gig (Tiada Salah & Dilangsaikan)";
    } else if (isOngoingWithinCapOnly) {
      subject = isEn
        ? "Gig Suspension Inquiry Status Check (Within 14-Day Act 872 Window)"
        : "Semakan Status Siasatan Penggantungan Gig (Dalam Had 14 Hari Akta 872)";
    } else if (payoutDue > 0 && hasSusp) {
      subject = isEn
        ? "Complaint Regarding Delayed Gig Payout and Account Suspension Under Gig Workers Act 2025 (Act 872)"
        : "Aduan Bayaran Pendapatan dan Penggantungan Akaun di Bawah Akta Pekerja Gig 2025 (Akta 872)";
    } else if (payoutDue > 0) {
      subject = isEn
        ? "Complaint Regarding Delayed Gig Payout Under Gig Workers Act 2025 (Act 872)"
        : "Aduan Bayaran Pendapatan Lewat di Bawah Akta Pekerja Gig 2025 (Akta 872)";
    } else if (!hasSusp && penaltyRm > 0) {
      subject = isEn
        ? "Complaint Regarding Wrongful Gig Penalty Deduction Under Gig Workers Act 2025 (Act 872)"
        : "Aduan Potongan Penalti Tidak Sah di Bawah Akta Pekerja Gig 2025 (Akta 872)";
    } else {
      subject = isEn
        ? "Complaint Regarding Gig Account Suspension & Statutory Inquiry Under Gig Workers Act 2025 (Act 872)"
        : "Aduan Penggantungan Akaun & Bayaran Siasatan di Bawah Akta Pekerja Gig 2025 (Akta 872)";
    }

    let gStep = 1;
    if (isPayoutInWindow) {
      const daysLeft = Math.max(0, 7 - daysSince);
      detailsParagraphs.push(
        isEn
          ? `${gStep++}. Completed delivery payout of ${rmText(payout)} with ${party} was earned ${daysSince} day(s) ago (${daysLeft} day(s) remaining inside Act 872 Section 11's 7-day payment limit). Amount overdue today is RM0.00.${refLine}`
          : `${gStep++}. Bayaran selesai berjumlah ${rmText(payout)} dengan ${party} disiapkan ${daysSince} hari lalu (baki ${daysLeft} hari lagi dalam had wajib 7 hari Seksyen 11 Akta 872). Jumlah tertunggak hari ini ialah RM0.00.${refLine}`
      );
    } else if (payoutDue > 0) {
      const overdueEn = gig.daysOverdue === 1 ? "1 day" : `${gig.daysOverdue} days`;
      detailsParagraphs.push(
        isEn
          ? `${gStep++}. Completed delivery payout of ${rmText(payoutDue)} under my rider account with ${party} is overdue by ${overdueEn} past Act 872's 7-day default payment limit.${refLine}`
          : `${gStep++}. Bayaran selesai berjumlah ${rmText(payoutDue)} di bawah akaun rider saya dengan ${party} telah lewat ${gig.daysOverdue} hari melebihi had 7 hari.${refLine}`
      );
    } else if (hasPayout) {
      detailsParagraphs.push(
        isEn ? `${gStep++}. Payout review for my rider account with ${party}${refLine}.` : `${gStep++}. Semakan bayaran akaun rider saya dengan ${party}${refLine}.`
      );
    }

    if (penaltyRm > 0) {
      detailsParagraphs.push(
        isEn
          ? `${gStep++}. In addition, ${rmText(penaltyRm)} was deducted as a disputed/wrongful penalty from my rider earnings.`
          : `${gStep++}. Selain itu, potongan penalti sebanyak ${rmText(penaltyRm)} yang dipertikaikan telah ditolak daripada pendapatan rider saya.`
      );
    }

    if (hasSusp && suspDue > 0) {
      const suspDayWord = suspDays === 1 ? "day" : "days";
      const windowNoteEn = inquiryBreached14
        ? ` Note: ${suspDays} days exceeds Act 872 Section 14's strict 14-day inquiry limit without written clearance.`
        : f.inquiryOutcome === "ongoing"
          ? ` Note: ${suspDays} ${suspDayWord} is still within Act 872 Section 14's 14-day inquiry window.`
          : "";
      const windowNoteBm = inquiryBreached14
        ? ` Perhatian: tempoh ${suspDays} hari telah melangkaui had wajib siasatan 14 hari di bawah Seksyen 14 Akta 872.`
        : f.inquiryOutcome === "ongoing"
          ? ` Nota: tempoh ${suspDays} hari masih dalam had wajib siasatan 14 hari di bawah Seksyen 14 Akta 872.`
          : "";
      detailsParagraphs.push(
        isEn
          ? `${gStep++}. My account was suspended for ${suspDays} days.${windowNoteEn} Under Section 14 of Act 872, 50% average daily earnings (${rmText(suspDue)}${paidSusp > 0 ? ` net after ${rmText(paidSusp)} paid` : ""}) ${f.inquiryOutcome === "no_fault" ? "is owed now as no misconduct was found" : "remains separated pending final inquiry outcome"}.`
          : `${gStep++}. Akaun saya digantung ${suspDays} hari.${windowNoteBm} Mengikut Seksyen 14 Akta 872, 50% purata pendapatan harian berjumlah ${rmText(suspDue)}${paidSusp > 0 ? ` (baki bersih selepas ${rmText(paidSusp)} dibayar)` : ""} ${f.inquiryOutcome === "no_fault" ? "perlu dibayar kerana tiada kesalahan ditemui" : "diasingkan sementara menunggu keputusan bertulis siasatan"}.`
      );
    } else if (hasSusp && suspDue === 0) {
      detailsParagraphs.push(
        isEn
          ? `${gStep++}. For my ${suspDays}-day suspension with ${party}, 50% average daily earnings over ${suspDays} days equals ${rmText(expectedSuspHalf)}; because ${rmText(paidSusp)} was already paid, the remaining suspension allowance balance due is RM0.00.${refLine}`
          : `${gStep++}. Bagi penggantungan akaun selama ${suspDays} hari dengan ${party}, 50% purata pendapatan harian ialah ${rmText(expectedSuspHalf)}; memandangkan ${rmText(paidSusp)} telah dibayar, baki elaun penggantungan terhutang ialah RM0.00.${refLine}`
      );
    }

    detailsParagraphs.push(
      isEn
        ? `${gStep++}. Confirmed total owed to my account right now is ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? ` (with up to ${rmText(conditionalTotalRm)} kept separate pending inquiry)` : ""}.`
        : `${gStep++}. Jumlah disahkan terhutang ke akaun saya sekarang ialah ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? ` (dan sehingga ${rmText(conditionalTotalRm)} mungkin kemudian)` : ""}.`
    );

    if (hasPayout) {
      provisions.push(
        isEn ? "Gig Workers Act 2025 (Act 872), Section 11: 7-day default payout limit" : "Akta Pekerja Gig 2025 (Akta 872), Seksyen 11: had bayaran 7 hari"
      );
    }
    if (penaltyRm > 0) {
      provisions.push(
        isEn
          ? "Gig Workers Act 2025 (Act 872): right to full agreed earnings & to dispute unilateral penalty deductions at JTKSM"
          : "Akta Pekerja Gig 2025 (Akta 872): perlindungan bayaran penuh & hak pertikai potongan penalti sepihak di JTKSM"
      );
    }
    if (hasSusp) {
      provisions.push(
        isEn
          ? "Gig Workers Act 2025 (Act 872), Section 14: 14-day written inquiry limit & 50% average daily pay during suspension"
          : "Akta Pekerja Gig 2025 (Akta 872), Seksyen 14: had siasatan bertulis 14 hari & bayaran 50% pendapatan harian sepanjang penggantungan"
      );
    }

    evidenceChecklist = isEn
      ? [
          ...(hasPayout ? ["Screenshots of completed trip IDs & earnings"] : []),
          ...(penaltyRm > 0 ? ["In-app penalty notice & deduction breakdown screenshots"] : []),
          ...(hasSusp ? ["App suspension notice & support tickets"] : []),
          "Bank / e-wallet payout history",
        ]
      : [
          ...(hasPayout ? ["Tangkap layar ID tugasan selesai & baki dompet"] : []),
          ...(penaltyRm > 0 ? ["Tangkap layar notis penalti & pecahan potongan dalam aplikasi"] : []),
          ...(hasSusp ? ["Notis penggantungan akaun & tiket sokongan"] : []),
          "Sejarah bayaran masuk bank / e-dompet",
        ];

    lawText = payoutInWindow
      ? isEn
        ? `Your ${rmText(payout)} payout is ${daysSince} day(s) old — still inside Act 872 Section 11's 7-day payment window (RM0.00 overdue today).`
        : `Bayaran ${rmText(payout)} baru ${daysSince} hari — masih dalam had wajib 7 hari Seksyen 11 Akta 872 (RM0.00 lewat hari ini).`
      : isNoFaultZeroDue
        ? isEn
          ? `Under Act 872 Section 14, 50% suspension allowance (${rmText(expectedSuspHalf)}) is already covered by the ${rmText(paidSusp)} paid — RM0.00 balance owed.`
          : `Di bawah Seksyen 14 Akta 872, elaun 50% (${rmText(expectedSuspHalf)}) sudah dipenuhi oleh bayaran ${rmText(paidSusp)} — baki RM0.00.`
        : !hasPayout
          ? isEn
            ? `Under Act 872 Section 14, ${f.inquiryOutcome === "no_fault" ? "suspension backpay (50%/day) becomes confirmed owed once cleared of fault" : "50% daily suspension pay stays separated until written inquiry outcome"}${inquiryBreached14 ? `, and ${suspDays} days breaches the 14-day inquiry limit` : ` (${suspDays} days is still inside the 14-day inquiry window)`}.`
            : `Di bawah Seksyen 14 Akta 872, ${f.inquiryOutcome === "no_fault" ? "wang penggantungan (50%/hari) disahkan wajib dibayar setelah tiada kesalahan ditemui" : "wang penggantungan 50%/hari diasingkan sehingga keputusan bertulis siasatan"}${inquiryBreached14 ? `, selain melebihi had siasatan 14 hari` : ` (${suspDays} hari masih dalam had siasatan 14 hari)`}.`
          : isEn
            ? `Under Act 872, ${payoutDue > 0 ? "overdue payouts (>7 days) are confirmed owed now" : `completed payouts within 7 days are not yet overdue`}${inquiryBreached14 ? `, and a ${suspDays}-day ongoing suspension exceeds Section 14's 14-day inquiry limit` : ""}${hasSusp ? (f.inquiryOutcome === "no_fault" ? ", and cleared 50% suspension pay is owed immediately" : ", while suspension pay (50%/day) stays separate unless cleared") : ""}.`
            : `Di bawah Akta 872, ${payoutDue > 0 ? "bayaran lewat (>7 hari) disahkan terhutang sekarang" : "bayaran dalam 7 hari belum dikira lewat"}${inquiryBreached14 ? `, manakala siasatan ${suspDays} hari melanggar had 14 hari Seksyen 14` : ""}${hasSusp ? (f.inquiryOutcome === "no_fault" ? ", dan wang penggantungan 50%/hari yang disahkan tiada salah wajib dibayar sekarang" : ", dan wang penggantungan (50%/hari) diasingkan kecuali tiada kesalahan disahkan") : ""}.`;

    calcText = payoutInWindow
      ? isEn
        ? `Within 7-day limit (${rmText(payout)} expected within ${Math.max(0, 7 - daysSince)} more day(s)); RM0.00 overdue today.`
        : `Masih dalam tempoh 7 hari (${rmText(payout)}, baki ${Math.max(0, 7 - daysSince)} hari lagi); RM0.00 lewat hari ini.`
      : isNoFaultZeroDue
        ? isEn
          ? `50% statutory minimum (${rmText(expectedSuspHalf)}) covered by ${rmText(paidSusp)} already paid → RM0.00 due.`
          : `Minimum 50% (${rmText(expectedSuspHalf)}) telah dipenuhi oleh ${rmText(paidSusp)} yang dibayar → baki RM0.00.`
        : isEn
          ? `Confirmed owed now: ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? `. Possible later: ${rmText(conditionalTotalRm)} kept separate` : ""}.`
          : `Disahkan sekarang: ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? `. Mungkin kemudian: ${rmText(conditionalTotalRm)} diasingkan` : ""}.`;

    const gigStepRef = f.referenceIds?.length ? ` (${f.referenceIds.join(", ")})` : "";
    if (payoutInWindow) {
      politeStep1Message = isEn
        ? `Hi ${party} Support, friendly check-in on my completed delivery earnings${gigStepRef} of ${rmText(payout)} from ${daysSince} days ago — confirming payout schedule within Act 872's 7-day window. Thank you!`
        : `Hai Sokongan ${party}, semakan mesra bagi bayaran penghantaran saya${gigStepRef} sebanyak ${rmText(payout)} dari ${daysSince} hari lalu — ingin sahkan jadual bayaran dalam had 7 hari Akta 872. Terima kasih!`;
    } else if (isNoFaultZeroDue) {
      politeStep1Message = isEn
        ? `Hi ${party} Support, thank you for confirming no fault and remitting ${rmText(paidSusp)} (meeting Act 872 Section 14's 50% minimum of ${rmText(expectedSuspHalf)}). Could you confirm my rider account status is fully active again? Thank you.`
        : `Hai Sokongan ${party}, terima kasih atas pengesahan tiada kesalahan dan bayaran ${rmText(paidSusp)} (memenuhi minimum 50% Seksyen 14 Akta 872 sebanyak ${rmText(expectedSuspHalf)}). Boleh sahkan akaun rider saya sudah aktif sepenuhnya? Terima kasih.`;
    } else if (!hasPayout && hasSusp) {
      politeStep1Message =
        f.inquiryOutcome === "no_fault" && confirmedTotalRm > 0
          ? isEn
            ? `Hi ${party} Support, since your inquiry found no fault after my ${suspDays}-day suspension, could you release my confirmed Act 872 Section 14 suspension pay of ${rmText(confirmedTotalRm)}? Thank you.`
            : `Hai Sokongan ${party}, memandangkan siasatan mendapati tiada kesalahan selepas penggantungan ${suspDays} hari, mohon lepaskan bayaran penggantungan Seksyen 14 Akta 872 saya berjumlah ${rmText(confirmedTotalRm)}. Terima kasih.`
          : isEn
            ? `Hi ${party} Support, could you send a written reason and inquiry update for my ${suspDays}-day suspension (note Act 872 Section 14's 14-day inquiry limit & 50% daily suspension pay)? Thank you.`
            : `Hai Sokongan ${party}, boleh berikan sebab bertulis serta kemas kini siasatan bagi penggantungan akaun ${suspDays} hari (mengikut had 14 hari Seksyen 14 Akta 872)? Terima kasih.`;
    } else if (payoutDue === 0 && isPayoutInWindow && hasSusp) {
      politeStep1Message = isEn
        ? `Hi ${party} Support, could you provide a written reason and inquiry update for my ${suspDays}-day suspension under Act 872 Section 14 (and confirm my pending ${rmText(payout)} payout from ${daysSince} days ago stays on schedule within 7 days)? Thank you.`
        : `Hai Sokongan ${party}, boleh berikan sebab bertulis serta kemas kini siasatan bagi penggantungan ${suspDays} hari di bawah Seksyen 14 Akta 872 (serta pengesahan jadual bayaran ${rmText(payout)} dari ${daysSince} hari lalu dalam had 7 hari)? Terima kasih.`;
    } else if (payoutDue === 0 && penaltyRm > 0 && !hasSusp) {
      const windowNoteEn = isPayoutInWindow
        ? ` (note my completed ${rmText(payout)} payout from ${daysSince} days ago is still inside Act 872's 7-day window)`
        : "";
      const windowNoteBm = isPayoutInWindow
        ? ` (maklum bayaran selesai ${rmText(payout)} dari ${daysSince} hari lalu masih dalam had 7 hari Akta 872)`
        : "";
      politeStep1Message = isEn
        ? `Hi ${party} Support, could you refund the disputed ${rmText(penaltyRm)} penalty deduction from my earnings${gigStepRef}${windowNoteEn}? Thank you.`
        : `Hai Sokongan ${party}, boleh pulangkan potongan penalti dipertikaikan sebanyak ${rmText(penaltyRm)} daripada pendapatan saya${gigStepRef}${windowNoteBm}? Terima kasih.`;
    } else {
      const penaltyTxtEn = penaltyRm > 0 ? ` plus refund of the disputed ${rmText(penaltyRm)} penalty` : "";
      const penaltyTxtBm = penaltyRm > 0 ? ` serta pemulangan penalti dipertikaikan ${rmText(penaltyRm)}` : "";
      const suspActionEn =
        hasSusp && f.inquiryOutcome === "no_fault" && suspDue > 0
          ? ` plus confirmed Act 872 Section 14 suspension pay of ${rmText(suspDue)} (no fault found; total ${rmText(confirmedTotalRm)})`
          : hasSusp
            ? ` and send a written inquiry update for my ${suspDays}-day suspension (note Act 872's 14-day inquiry limit)`
            : "";
      const suspActionBm =
        hasSusp && f.inquiryOutcome === "no_fault" && suspDue > 0
          ? ` serta bayaran penggantungan Seksyen 14 Akta 872 berjumlah ${rmText(suspDue)} (tiada salah ditemui; jumlah ${rmText(confirmedTotalRm)})`
          : hasSusp
            ? ` serta kemas kini bertulis bagi penggantungan ${suspDays} hari`
            : "";
      politeStep1Message = isEn
        ? `Hi ${party} Support, could you release my overdue delivery payout${gigStepRef} of ${rmText(payoutDue)}${penaltyTxtEn}${suspActionEn}? Thank you.`
        : `Hai Sokongan ${party}, boleh lepaskan bayaran tertunggak saya${gigStepRef} sebanyak ${rmText(payoutDue)}${penaltyTxtBm}${suspActionBm}? Terima kasih.`;
    }
  } else if (category === "freelancer") {
    const inv = f.invoiceAmountRm ?? 0;
    const daysDone = f.daysSinceWorkCompleted ?? 0;
    const term = f.contractPaymentDays ?? (f.hasPaymentTerm ? 30 : 7);
    const isNotDueYet = daysDone <= term;
    confirmedTotalRm = isNotDueYet ? 0 : round2(inv);
    if (isNotDueYet) {
      isFormalComplaint = false;
      hidePortalButton = true;
    }
    const overSmallClaims = f.hiredVia !== "platform" && inv > 5000;
    const daysOverdue = Math.max(0, daysDone - term);
    const termDescEn = f.hasPaymentTerm ? `Net ${term} term, ${daysOverdue} days overdue` : `7-day default, ${daysOverdue} days overdue`;
    const termDescBm = f.hasPaymentTerm ? `tempoh Net ${term}, lewat ${daysOverdue} hari` : `had 7 hari, lewat ${daysOverdue} hari`;

    lineItems.push({
      label: isNotDueYet
        ? f.hasPaymentTerm
          ? isEn ? `Invoice ${rmText(inv)} (Not due yet — Net ${term} term, Day ${daysDone})` : `Invois ${rmText(inv)} (Belum lewat — tempoh ${term} hari, hari ke-${daysDone})`
          : isEn ? `Invoice ${rmText(inv)} (Not due yet — 7-day default window, Day ${daysDone})` : `Invois ${rmText(inv)} (Belum lewat — tempoh lalai 7 hari, hari ke-${daysDone})`
        : isEn ? `Overdue invoice (${daysDone} days since delivery, ${termDescEn})` : `Invois tertunggak (${daysDone} hari sejak serahan, ${termDescBm})`,
      amountRm: confirmedTotalRm,
    });

    if (f.hiredVia === "platform") {
      subject = isNotDueYet
        ? isEn ? "Gig Platform Payout Schedule Check" : "Semakan Jadual Pembayaran Platform Gig"
        : isEn ? "Overdue Gig Platform Payout Complaint (Act 872)" : "Aduan Bayaran Tertunggak Platform Gig (Akta 872)";
      provisions.push(
        isEn
          ? "Gig Workers Act 2025 (Act 872), Section 11: platform payout within agreed term or 7-day default"
          : "Akta Pekerja Gig 2025 (Akta 872), Seksyen 11: bayaran platform dalam tempoh dipersetujui / 7 hari"
      );
    } else {
      subject = isNotDueYet
        ? isEn ? "Friendly Invoice Payment Schedule Check-In" : "Peringatan Mesra Jadual Pembayaran Invois"
        : overSmallClaims
          ? isEn ? "Overdue Freelance Service Invoice Claim (Civil Letter of Demand >RM5,000)" : "Tuntutan Invois Perkhidmatan Tertunggak (Surat Tuntutan Sivil >RM5,000)"
          : isEn ? "Overdue Freelance Service Invoice Claim (Small Claims Order 93)" : "Tuntutan Invois Perkhidmatan Tertunggak (Tuntutan Kecil Aturan 93)";
      provisions.push(
        !overSmallClaims
          ? isEn
            ? "Rules of Court 2012, Order 93 (Form 198): Magistrate's Court Small Claims up to RM5,000 without lawyers"
            : "Kaedah-Kaedah Mahkamah 2012, Aturan 93 (Borang 198): Tuntutan Kecil di Mahkamah Majistret sehingga RM5,000 tanpa peguam"
          : isEn
            ? "Civil contract demand / Letter of Demand & Subordinate Courts Act 1948 (>RM5,000 exceeds Order 93 Small Claims limit)"
            : "Surat tuntutan sivil / tuntutan kontrak di Mahkamah Majistret atau Sesyen (>RM5,000 melebihi had Tuntutan Kecil Aturan 93)"
      );
    }

    const isPlatform = f.hiredVia === "platform";
    const workScopeEn = isPlatform ? `Work completed via ${party}` : `Work for ${party}`;
    const workScopeBm = isPlatform ? `Kerja melalui ${party}` : `Kerja bagi ${party}`;
    const greetedParty = isPlatform ? (isEn ? `${party} Support` : `Sokongan ${party}`) : party;
    const deliveredAgoEn = daysDone === 0 ? "delivered today" : `delivered ${daysDone} days ago`;
    const deliveredAgoBm = daysDone === 0 ? "siap hari ini" : `siap ${daysDone} hari lalu`;

    detailsParagraphs.push(
      isNotDueYet
        ? isEn
          ? `1. The invoice of ${rmText(inv)} (${isPlatform ? `via ${party}` : `for ${party}`}) has not exceeded the ${f.hasPaymentTerm ? `${term}-day payment term` : "7-day default payment window"} (${Math.max(0, term - daysDone)} days remaining). Overdue amount due today is RM0.00.${refLine}`
          : `1. Invois berjumlah ${rmText(inv)} (${isPlatform ? `melalui ${party}` : `bagi ${party}`}) belum melebihi ${f.hasPaymentTerm ? `tempoh bayaran ${term} hari` : "tempoh lalai 7 hari"} (baki ${Math.max(0, term - daysDone)} hari lagi). Jumlah tertunggak hari ini ialah RM0.00.${refLine}`
        : isEn
          ? `1. ${workScopeEn} worth ${rmText(inv)} was ${deliveredAgoEn} (${termDescEn}) and remains unpaid to my account.${!isPlatform ? (overSmallClaims ? ` Because I was hired directly by a private client and ${rmText(confirmedTotalRm)} exceeds Small Claims Order 93's RM5,000 cap, formal recovery proceeds via Civil Letter of Demand / civil claim rather than Small Claims.` : " Because I was hired directly by a private client rather than through a gig platform, recovery falls under Magistrate's Court Small Claims (Order 93 Form 198) rather than Act 872.") : ""}${refLine}`
          : `1. ${workScopeBm} bernilai ${rmText(inv)} telah ${deliveredAgoBm} (${termDescBm}) dan masih belum dibayar ke akaun saya.${!isPlatform ? (overSmallClaims ? ` Oleh sebab kontrak terus dengan klien dan jumlah ${rmText(confirmedTotalRm)} melebihi had RM5,000 Aturan 93, tuntutan dibuat melalui Surat Tuntutan Sivil / tuntutan mahkamah biasa.` : " Oleh sebab kontrak adalah terus dengan klien (bukan melalui platform gig), tuntutan dibuat melalui Tuntutan Kecil Mahkamah Majistret Aturan 93 dan bukan Akta Pekerja Gig 872.") : ""}${refLine}`
    );
    evidenceChecklist = isEn
      ? ["Issued invoice & quotation WhatsApp/email", "Delivery handover proof", "Written payment reminder"]
      : ["Salinan invois & perbualan sebut harga", "Bukti serahan kerja siap", "Peringatan bayaran bertulis"];
    lawText = isEn
      ? isNotDueYet
        ? `Day ${daysDone} of ${f.hasPaymentTerm ? `Net ${term}` : "the 7-day default window"} means it's not overdue yet (RM0.00). Use Step 1 to send a polite check-in instead of filing a claim.`
        : isPlatform
          ? "Platform work falls under Act 872 Section 11."
          : overSmallClaims
            ? `At ${rmText(confirmedTotalRm)} (>RM5,000 Small Claims cap), send a written Letter of Demand before filing a civil claim.`
            : "Direct client invoices up to RM5,000 use Small Claims (Order 93 Form 198), not Act 872."
      : isNotDueYet
        ? `Hari ke-${daysDone} daripada ${f.hasPaymentTerm ? `tempoh ${term} hari` : "tempoh lalai 7 hari"} bermaksud belum lewat (RM0.00). Gunakan Langkah 1 untuk semakan mesra.`
        : isPlatform
          ? "Kerja melalui platform di bawah Seksyen 11 Akta 872."
          : overSmallClaims
            ? `Jumlah ${rmText(confirmedTotalRm)} melebihi had Tuntutan Kecil RM5,000; hantar Surat Tuntutan Sivil terlebih dahulu.`
            : "Invois klien terus sehingga RM5,000 guna Tuntutan Kecil (Aturan 93 Borang 198), bukan Akta 872.";
    calcText = isEn ? `Confirmed overdue today: ${rmText(confirmedTotalRm)}.` : `Disahkan tertunggak hari ini: ${rmText(confirmedTotalRm)}.`;
    const stepRef = f.referenceIds?.length ? ` (${f.referenceIds.join(", ")})` : "";
    politeStep1Message = isNotDueYet
      ? isEn
        ? `Hi ${greetedParty}, friendly check-in on invoice${stepRef} (${rmText(inv)}) ${deliveredAgoEn} — confirming everything is on track for ${f.hasPaymentTerm ? `the Net ${term} due date` : "our 7-day default payout schedule"}. Thank you!`
        : `Hai ${greetedParty}, semakan mesra bagi invois${stepRef} (${rmText(inv)}) yang ${deliveredAgoBm} — ingin sahkan jadual bayaran ${f.hasPaymentTerm ? `${term} hari` : "lalai 7 hari"} berjalan lancar. Terima kasih!`
      : isEn
        ? `Hi ${greetedParty}, gentle reminder regarding my overdue invoice${stepRef} of ${rmText(inv)} (${daysDone} days since delivery, ${termDescEn}). Could you update when payment will be made? Thank you.`
        : `Hai ${greetedParty}, peringatan mesra bagi invois tertunggak${stepRef} ${rmText(inv)} (${daysDone} hari sejak serahan, ${termDescBm}). Mohon maklumkan tarikh bayaran. Terima kasih.`;
  } else {
    // Category 4: SME / Business Owner (uses real Payroll & StampDuty engines!)
    if (f.smeFocus === "payroll") {
      const sal = f.staffBasicSalaryRm ?? 1751;
      const isMixed = f.staffCitizenship === "mixed";
      const isForeign = f.staffCitizenship === "foreign";
      const belowMinWage = sal < STATUTORY_CONSTANTS_2026.minimumWageRm;
      const minGap = belowMinWage ? round2(STATUTORY_CONSTANTS_2026.minimumWageRm - sal) : 0;
      const calcBase = Math.max(sal, STATUTORY_CONSTANTS_2026.minimumWageRm);
      const baseNoteEn = belowMinWage ? ` (on RM1,700.00 min-wage floor)` : "";
      const baseNoteBm = belowMinWage ? ` (atas lantai minimum RM1,700.00)` : "";

      const runAudit = (cit: "citizen" | "foreign") =>
        auditEmployeePayroll({
          id: `sme-${cit}`,
          name: "Staf",
          citizenship: cit,
          ageGroup: "under_60",
          basicSalaryRm: sal,
          fixedAllowanceRm: 0,
          commissionOrBonusRm: 0,
          normalDailyHours: 8,
          normalOtHours: 0,
          restDayHours: 0,
          publicHolidayHours: 0,
          lindung24JamOptOut: false,
        });

      const minWageWarnEn = belowMinWage
        ? `MINIMUM WAGE BREACH WARNING: ${rmText(sal)}/month is ${rmText(minGap)}/month below Malaysia's RM1,700.00 Minimum Wages Order (2025/2026). Adjust basic salary to at least RM1,700.00 first; statutory figures below use the mandatory RM1,700.00 floor.`
        : "";
      const minWageWarnBm = belowMinWage
        ? `AMARAN PELANGGARAN GAJI MINIMUM: Gaji pokok ${rmText(sal)} sebulan ialah ${rmText(minGap)} di bawah had wajib Perintah Gaji Minimum 2025/2026 (RM1,700.00). Majikan wajib menaikkan gaji pokok kepada sekurang-kurangnya RM1,700.00 terlebih dahulu; kiraan di bawah menggunakan lantai wajib RM1,700.00.`
        : "";

      if (isMixed) {
        const localAudit = runAudit("citizen");
        const foreignAudit = runAudit("foreign");
        const localEe = round2(localAudit.expected.epfEmployeeRm + localAudit.expected.socsoEmployeeRm + localAudit.expected.eisEmployeeRm);
        const localEr = round2(localAudit.expected.epfEmployerRm + localAudit.expected.socsoEmployerRm + localAudit.expected.eisEmployerRm);
        const localTotal = round2(localEe + localEr);
        const foreignEe = round2(foreignAudit.expected.epfEmployeeRm + foreignAudit.expected.socsoEmployeeRm);
        const foreignEr = round2(foreignAudit.expected.epfEmployerRm + foreignAudit.expected.socsoEmployerRm);
        const foreignTotal = round2(foreignEe + foreignEr);
        confirmedTotalRm = round2(localTotal + foreignTotal);

        lineItems.push(
          { label: isEn ? `Malaysian citizen — EPF (11% EE / ${sal <= 5000 ? "13%" : "12%"} ER)${baseNoteEn}` : `Warganegara — KWSP (11% Pek / ${sal <= 5000 ? "13%" : "12%"} Maj)${baseNoteBm}`, amountRm: round2(localAudit.expected.epfEmployeeRm + localAudit.expected.epfEmployerRm) },
          { label: isEn ? `Malaysian citizen — PERKESO Cat 1 & EIS (Act 800)` : `Warganegara — PERKESO Kat 1 & SIP (Akta 800)`, amountRm: round2(localAudit.expected.socsoEmployeeRm + localAudit.expected.socsoEmployerRm + localAudit.expected.eisEmployeeRm + localAudit.expected.eisEmployerRm) },
          { label: isEn ? `Foreign worker — EPF (2% EE + 2% ER)${baseNoteEn}` : `Pekerja asing — KWSP (2% Pek + 2% Maj)${baseNoteBm}`, amountRm: round2(foreignAudit.expected.epfEmployeeRm + foreignAudit.expected.epfEmployerRm) },
          { label: isEn ? `Foreign worker — PERKESO Cat 1 (EIS RM0.00 exempt)` : `Pekerja asing — PERKESO Kat 1 (SIP RM0.00 dikecualikan)`, amountRm: round2(foreignAudit.expected.socsoEmployeeRm + foreignAudit.expected.socsoEmployerRm) }
        );

        subject = isEn
          ? `Mixed Staff Statutory Payroll Summary (Local & Foreign @ ${rmText(sal)})`
          : `Senarai Semak Caruman Staf Campuran (Tempatan & Asing @ ${rmText(sal)})`;

        let pNo = 1;
        if (belowMinWage) detailsParagraphs.push(`${pNo++}. ${isEn ? minWageWarnEn : minWageWarnBm}`);
        detailsParagraphs.push(
          isEn
            ? `${pNo++}. For ${party} (${rmText(calcBase)}/month base): per Malaysian citizen (<60) monthly statutory total is ${rmText(localTotal)} (Employee ${rmText(localEe)} [EPF ${rmText(localAudit.expected.epfEmployeeRm)} + PERKESO ${rmText(localAudit.expected.socsoEmployeeRm)} + EIS ${rmText(localAudit.expected.eisEmployeeRm)}] + Employer ${rmText(localEr)} [EPF ${rmText(localAudit.expected.epfEmployerRm)} + PERKESO ${rmText(localAudit.expected.socsoEmployerRm)} + EIS ${rmText(localAudit.expected.eisEmployerRm)}]).`
            : `${pNo++}. Bagi ${party} (asas ${rmText(calcBase)}/bln): bagi seorang warganegara Malaysia (<60) jumlah caruman ialah ${rmText(localTotal)} (Pekerja ${rmText(localEe)} + Majikan ${rmText(localEr)}, termasuk KWSP 11%/13%, PERKESO Kat 1, dan SIP/EIS).`,
          isEn
            ? `${pNo++}. Per documented foreign worker at ${rmText(calcBase)}/month: monthly statutory total is ${rmText(foreignTotal)} (Employee ${rmText(foreignEe)} [2% EPF ${rmText(foreignAudit.expected.epfEmployeeRm)} + PERKESO ${rmText(foreignAudit.expected.socsoEmployeeRm)}] + Employer ${rmText(foreignEr)} [2% EPF ${rmText(foreignAudit.expected.epfEmployerRm)} + PERKESO ${rmText(foreignAudit.expected.socsoEmployerRm)}]; EIS is RM0.00 exempt for foreign workers). Combined 1 local + 1 foreign sample total = ${rmText(confirmedTotalRm)}.`
            : `${pNo++}. Bagi seorang pekerja asing sah pada ${rmText(calcBase)}/bln: jumlah caruman ialah ${rmText(foreignTotal)} (Pekerja ${rmText(foreignEe)} [KWSP 2% ${rmText(foreignAudit.expected.epfEmployeeRm)} + PERKESO ${rmText(foreignAudit.expected.socsoEmployeeRm)}] + Majikan ${rmText(foreignEr)} [PERKESO ${rmText(foreignAudit.expected.socsoEmployerRm)} + KWSP ${rmText(foreignAudit.expected.epfEmployerRm)}]; SIP/EIS ialah RM0.00 dikecualikan). Jumlah contoh 1 staf tempatan + 1 asing = ${rmText(confirmedTotalRm)}.`
        );
        provisions.push(
          isEn ? "EPF Act 1991: Third Schedule (11%/13% locals) & 2025 Amendment Part F (2% + 2% foreign workers effective Oct 2025)" : "Akta KWSP 1991: Jadual Ketiga (11%/13% tempatan) & Pindaan 2025 Bahagian F (2% + 2% pekerja asing mulai Okt 2025)",
          isEn ? "Employees' Social Security Act 1969 (Act 4): Category 1 PERKESO for both local & foreign staff" : "Akta Keselamatan Sosial Pekerja 1969 (Akta 4): PERKESO Kategori 1 bagi staf tempatan & asing",
          isEn ? "Employment Insurance System Act 2017 (Act 800): mandatory EIS / SIP for local staff <60 (foreign workers exempt RM0.00)" : "Akta Sistem Insurans Pekerjaan 2017 (Akta 800): SIP wajib bagi staf tempatan <60 (pekerja asing dikecualikan RM0.00)",
          isEn ? "Minimum Wages Order (2025/2026) [P.U.(A) 376/2024]: basic monthly salary must be at least RM1,700.00" : "Perintah Gaji Minimum (2025/2026) [P.U.(A) 376/2024]: gaji asas mestilah sekurang-kurangnya RM1,700.00 sebulan"
        );
        lawText = isEn
          ? `${belowMinWage ? `${minWageWarnEn} ` : ""}Mixed workforce rules: Malaysian citizens (<60) follow 11%/13% EPF + PERKESO Cat 1 + EIS (Act 800); foreign workers follow 2%+2% EPF + PERKESO Cat 1 (EIS exempt RM0).`
          : `${belowMinWage ? `${minWageWarnBm} ` : ""}Staf campuran: warganegara (<60) ikut KWSP 11%/13% + PERKESO Kat 1 + SIP; pekerja asing ikut KWSP 2%+2% + PERKESO Kat 1 (SIP RM0).`;
        calcText = isEn
          ? `Per ${rmText(calcBase)} wage: Local ${rmText(localTotal)} + Foreign ${rmText(foreignTotal)} = ${rmText(confirmedTotalRm)} (1 local + 1 foreign sample).`
          : `Bagi gaji ${rmText(calcBase)}: Tempatan ${rmText(localTotal)} + Asing ${rmText(foreignTotal)} = ${rmText(confirmedTotalRm)} (contoh 1+1).`;
        politeStep1Message = isEn
          ? `Payroll memo${belowMinWage ? ` (URGENT: adjust ${rmText(sal)} up by ${rmText(minGap)} to RM1,700.00 minimum wage floor first)` : ""}: At ${rmText(calcBase)}, submit i-Akaun & ASSIST before the 15th — Local staff: EPF ${rmText(localAudit.expected.epfEmployeeRm)}/${rmText(localAudit.expected.epfEmployerRm)}, PERKESO ${rmText(localAudit.expected.socsoEmployeeRm)}/${rmText(localAudit.expected.socsoEmployerRm)}, EIS ${rmText(localAudit.expected.eisEmployeeRm)}/${rmText(localAudit.expected.eisEmployerRm)}; Foreign staff: EPF ${rmText(foreignAudit.expected.epfEmployeeRm)}/${rmText(foreignAudit.expected.epfEmployerRm)}, PERKESO ${rmText(foreignAudit.expected.socsoEmployeeRm)}/${rmText(foreignAudit.expected.socsoEmployerRm)} (EIS RM0 exempt).`
          : `Memo gaji${belowMinWage ? ` (SEGERA: laraskan gaji ${rmText(sal)} kepada minimum RM1,700 dahulu)` : ""}: Pada ${rmText(calcBase)}, hantar i-Akaun & ASSIST sebelum 15hb — Staf tempatan: KWSP ${rmText(localAudit.expected.epfEmployeeRm)}/${rmText(localAudit.expected.epfEmployerRm)}, PERKESO ${rmText(localAudit.expected.socsoEmployeeRm)}/${rmText(localAudit.expected.socsoEmployerRm)}, SIP ${rmText(localAudit.expected.eisEmployeeRm)}/${rmText(localAudit.expected.eisEmployerRm)}; Pekerja asing: KWSP ${rmText(foreignAudit.expected.epfEmployeeRm)}/${rmText(foreignAudit.expected.epfEmployerRm)}, PERKESO ${rmText(foreignAudit.expected.socsoEmployeeRm)}/${rmText(foreignAudit.expected.socsoEmployerRm)} (SIP RM0).`;
      } else {
        const audit = runAudit(isForeign ? "foreign" : "citizen");
        const eeTotal = round2(audit.expected.epfEmployeeRm + audit.expected.socsoEmployeeRm + audit.expected.eisEmployeeRm);
        const erTotal = round2(audit.expected.epfEmployerRm + audit.expected.socsoEmployerRm + audit.expected.eisEmployerRm);
        confirmedTotalRm = round2(eeTotal + erTotal);

        const rawCit = isForeign ? "foreign" : "citizen";
        const rawEpf = belowMinWage ? calculateEpfContributions(sal, rawCit, "under_60") : null;
        const rawSocso = belowMinWage ? calculateSocsoAndEis(sal, rawCit, "under_60") : null;

        lineItems.push(
          { label: isEn ? `EPF Employee (${isForeign ? "2% mandatory foreign worker" : "11%"}${baseNoteEn})` : `KWSP Pekerja (${isForeign ? "2% wajib pekerja asing" : "11%"}${baseNoteBm})`, amountRm: audit.expected.epfEmployeeRm },
          { label: isEn ? `EPF Employer (${isForeign ? "2% mandatory foreign worker" : sal <= 5000 ? "13%" : "12%"}${baseNoteEn})` : `KWSP Majikan (${isForeign ? "2% wajib pekerja asing" : sal <= 5000 ? "13%" : "12%"}${baseNoteBm})`, amountRm: audit.expected.epfEmployerRm },
          { label: isEn ? `PERKESO Category 1 (Employee)${baseNoteEn}` : `PERKESO Kategori 1 (Pekerja)${baseNoteBm}`, amountRm: audit.expected.socsoEmployeeRm },
          { label: isEn ? `PERKESO Category 1 (Employer)${baseNoteEn}` : `PERKESO Kategori 1 (Majikan)${baseNoteBm}`, amountRm: audit.expected.socsoEmployerRm }
        );
        if (!isForeign) {
          lineItems.push({ label: isEn ? `EIS / SIP (Employee + Employer)${baseNoteEn}` : `SIP / EIS (Pekerja + Majikan)${baseNoteBm}`, amountRm: round2(audit.expected.eisEmployeeRm + audit.expected.eisEmployerRm) });
        } else {
          lineItems.push({ label: isEn ? "EIS / SIP (Foreign workers exempt)" : "SIP / EIS (Pekerja asing dikecualikan)", amountRm: 0 });
        }

        subject = isForeign
          ? isEn
            ? `Foreign Worker Statutory Payroll Summary (2% EPF & Cat 1 PERKESO) — ${rmText(sal)}${belowMinWage ? " [Below RM1,700 Min Wage]" : ""}`
            : `Senarai Semak Caruman Pekerja Asing (KWSP 2% & PERKESO Kat 1) — Gaji ${rmText(sal)}${belowMinWage ? " [Bawah Gaji Min RM1,700]" : ""}`
          : isEn
            ? `Malaysian Staff Statutory Payroll Summary (EPF, PERKESO & EIS) — ${rmText(sal)}${belowMinWage ? " [Below RM1,700 Min Wage]" : ""}`
            : `Senarai Semak Caruman Staf Tempatan (KWSP, PERKESO & SIP) — Gaji ${rmText(sal)}${belowMinWage ? " [Bawah Gaji Min RM1,700]" : ""}`;

        let pNo = 1;
        if (belowMinWage) {
          detailsParagraphs.push(
            isEn
              ? `${pNo++}. ${minWageWarnEn} (Reference only — raw ${rmText(sal)} bracket before floor adjustment would be EPF ${rmText(rawEpf!.employeeRm)}/${rmText(rawEpf!.employerRm)} + PERKESO ${rmText(rawSocso!.socsoEmployeeRm)}/${rmText(rawSocso!.socsoEmployerRm)}, which is non-compliant.)`
              : `${pNo++}. ${minWageWarnBm} (Rujukan sahaja — julat gaji belum patuh ${rmText(sal)} ialah KWSP ${rmText(rawEpf!.employeeRm)}/${rmText(rawEpf!.employerRm)} + PERKESO ${rmText(rawSocso!.socsoEmployeeRm)}/${rmText(rawSocso!.socsoEmployerRm)}, tetapi majikan wajib mematuhi paras RM1,700.00.)`
          );
        }
        detailsParagraphs.push(
          isEn
            ? `${pNo++}. For ${party}: for an employee earning ${belowMinWage ? `${rmText(calcBase)} statutory floor (replacing ${rmText(sal)})` : `${rmText(sal)}/month`} (${isForeign ? "documented foreign worker" : "Malaysian citizen <60"}), total monthly statutory contributions come to ${rmText(confirmedTotalRm)} (Employee: ${rmText(eeTotal)}, Employer: ${rmText(erTotal)}).`
            : `${pNo++}. Bagi ${party}: untuk pekerja pada paras ${belowMinWage ? `lantai wajib ${rmText(calcBase)} (menggantikan ${rmText(sal)})` : `gaji ${rmText(sal)} sebulan`} (${isForeign ? "pekerja asing sah" : "warganegara Malaysia <60 tahun"}), jumlah caruman bulanan ialah ${rmText(confirmedTotalRm)} (Pekerja: ${rmText(eeTotal)}, Majikan: ${rmText(erTotal)}).`,
          isEn
            ? `${pNo++}. Employee payslip deductions: EPF ${rmText(audit.expected.epfEmployeeRm)} + PERKESO ${rmText(audit.expected.socsoEmployeeRm)}${!isForeign ? ` + EIS ${rmText(audit.expected.eisEmployeeRm)}` : " (EIS RM0.00 exempt for foreign workers)"}.`
            : `${pNo++}. Potongan pekerja ialah KWSP ${rmText(audit.expected.epfEmployeeRm)} + PERKESO ${rmText(audit.expected.socsoEmployeeRm)}${!isForeign ? ` + SIP ${rmText(audit.expected.eisEmployeeRm)}` : " (SIP/EIS RM0.00 dikecualikan bagi pekerja asing)"}.`
        );
        provisions.push(
          isForeign
            ? isEn ? "EPF Act 1991 (2025 Amendment, Part F): mandatory 2% employee + 2% employer EPF effective Oct 2025" : "Akta KWSP 1991 (Pindaan 2025, Bahagian F): caruman wajib 2% pekerja + 2% majikan berkuat kuasa Okt 2025"
            : isEn ? "EPF Act 1991 Third Schedule" : "Akta KWSP 1991 Jadual Ketiga",
          isEn
            ? "Employees' Social Security Act 1969 (Act 4): mandatory Category 1 PERKESO contributions"
            : "Akta Keselamatan Sosial Pekerja 1969 (Akta 4): caruman wajib PERKESO Kategori 1",
          ...(!isForeign
            ? [
                isEn
                  ? "Employment Insurance System Act 2017 (Act 800): mandatory monthly EIS / SIP contributions"
                  : "Akta Sistem Insurans Pekerjaan 2017 (Akta 800): caruman wajib bulanan SIP / EIS",
              ]
            : []),
          isEn ? "Minimum Wages Order (2025/2026) [P.U.(A) 376/2024]: basic monthly salary must be at least RM1,700.00" : "Perintah Gaji Minimum (2025/2026) [P.U.(A) 376/2024]: gaji asas mestilah sekurang-kurangnya RM1,700.00 sebulan"
        );
        lawText = isEn
          ? `${belowMinWage ? `${minWageWarnEn} ` : ""}${isForeign ? "Since Oct 2025, documented foreign workers require 2% employee + 2% employer EPF plus Category 1 PERKESO." : "Malaysian staff <60 follow EPF Third Schedule + PERKESO Cat 1 + EIS contributions."}`
          : `${belowMinWage ? `${minWageWarnBm} ` : ""}${isForeign ? "Mulai Okt 2025, pekerja asing sah wajib mencarum KWSP 2% + 2% serta PERKESO Kategori 1." : "Pekerja tempatan <60 mengikut caruman Jadual Ketiga KWSP + PERKESO Kat 1 + SIP."}`;
        calcText = isEn
          ? `Monthly statutory total for ${belowMinWage ? `${rmText(calcBase)} statutory floor` : `${rmText(sal)} wage`}: Employee ${rmText(eeTotal)} + Employer ${rmText(erTotal)} = ${rmText(confirmedTotalRm)}.`
          : `Jumlah caruman bulanan ${belowMinWage ? `lantai wajib ${rmText(calcBase)}` : `gaji ${rmText(sal)}`}: Pekerja ${rmText(eeTotal)} + Majikan ${rmText(erTotal)} = ${rmText(confirmedTotalRm)}.`;
        politeStep1Message = isEn
          ? `Payroll memo${belowMinWage ? ` (ACTION REQUIRED: raise basic salary ${rmText(sal)} by ${rmText(minGap)} to RM1,700.00 minimum wage)` : ""}: For our ${isForeign ? "foreign" : "local"} staff on ${rmText(calcBase)}, ensure EPF (${rmText(audit.expected.epfEmployeeRm)} EE / ${rmText(audit.expected.epfEmployerRm)} ER)${!isForeign ? `, PERKESO (${rmText(audit.expected.socsoEmployeeRm)} EE / ${rmText(audit.expected.socsoEmployerRm)} ER), and EIS (${rmText(audit.expected.eisEmployeeRm)} EE / ${rmText(audit.expected.eisEmployerRm)} ER)` : ` and PERKESO (${rmText(audit.expected.socsoEmployeeRm)} EE / ${rmText(audit.expected.socsoEmployerRm)} ER)`} are submitted via i-Akaun & ASSIST before the 15th.`
          : `Memo gaji${belowMinWage ? ` (TINDAKAN WAJIB: naikkan gaji pokok ${rmText(sal)} sebanyak ${rmText(minGap)} ke paras minimum RM1,700.00)` : ""}: Bagi staf ${isForeign ? "warga asing" : "tempatan"} pada paras ${rmText(calcBase)}, pastikan caruman KWSP (${rmText(audit.expected.epfEmployeeRm)} pekerja / ${rmText(audit.expected.epfEmployerRm)} majikan)${!isForeign ? `, PERKESO (${rmText(audit.expected.socsoEmployeeRm)} pekerja / ${rmText(audit.expected.socsoEmployerRm)} majikan), dan SIP (${rmText(audit.expected.eisEmployeeRm)} pekerja / ${rmText(audit.expected.eisEmployerRm)} majikan)` : ` dan PERKESO (${rmText(audit.expected.socsoEmployeeRm)} pekerja / ${rmText(audit.expected.socsoEmployerRm)} majikan)`} dihantar sebelum 15hb.`;
      }
      evidenceChecklist = isEn
        ? ["KWSP i-Akaun monthly submission receipt", "PERKESO ASSIST schedule confirmation", "Signed itemized payslip"]
        : ["Resit caruman bulanan i-Akaun KWSP", "Jadual caruman PERKESO ASSIST", "Slip gaji terperinci yang disahkan"];
    } else {
      const isLease = f.smeFocus === "stamp_lease";
      const monthlyRm = f.stampMonthlyRm ?? (isLease ? 4500 : 3800);
      const years = f.stampYears ?? 1;
      const daysAgo = f.signedDaysAgo ?? 10;

      const stamp = calculateStampDuty2026({
        instrumentType: isLease ? "tenancy_workspace" : "employment_contract",
        monthlyWageOrRentRm: monthlyRm,
        tenancyYears: years,
        duplicateCopies: 1,
        signedDaysAgo: daysAgo,
        alreadyStamped: false,
        asOf: now.toISOString(),
      });

      confirmedTotalRm = round2(stamp.totalStampDutyRm + stamp.latePenaltyRm);
      lineItems.push({
        label: isLease
          ? isEn ? `Principal stamp duty (${years} yr(s) @ ${rmText(monthlyRm)}/mo)` : `Duti setem prinsipal (${years} tahun @ ${rmText(monthlyRm)}/bln)`
          : isEn ? "Employment contract stamp duty (Item 4)" : "Duti setem kontrak kerja (Butiran 4)",
        amountRm: stamp.principalDutyRm,
      });
      if (stamp.duplicateDutyRm > 0) lineItems.push({ label: isEn ? "Duplicate copy (Item 34)" : "Salinan kedua (Butiran 34)", amountRm: stamp.duplicateDutyRm });
      if (stamp.latePenaltyRm > 0) lineItems.push({ label: isEn ? `Section 47A late stamping penalty (signed ${daysAgo} days ago)` : `Penalti lewat setem s.47A (ditandatangan ${daysAgo} hari lalu)`, amountRm: stamp.latePenaltyRm });

      subject = stamp.isExempt
        ? isEn ? "Employment Contract Stamp Duty Exemption Confirmation (<=RM3,000)" : "Pengesahan Pengecualian Duti Setem Kontrak Kerja (<=RM3,000)"
        : isLease
          ? isEn ? "Shop / Office Lease Stamp Duty & Section 47A Penalty Calculation" : "Pengiraan Duti Setem Perjanjian Sewa Premis & Penalti s.47A"
          : isEn ? "Employment Contract Stamp Duty Calculation (MyTax e-Duti Setem)" : "Pengiraan Duti Setem Kontrak Pekerjaan (MyTax e-Duti Setem)";

      detailsParagraphs.push(
        stamp.isExempt
          ? isEn ? `1. For ${party}: ${stamp.exemptionReasonEn} Total stamp duty is RM0.00.` : `1. Bagi ${party}: ${stamp.exemptionReasonBm} Jumlah duti setem ialah RM0.00.`
          : isEn ? `1. For ${party} (${rmText(monthlyRm)}/month, ${isLease ? `${years}-year lease` : "employment contract >RM3,000"}), total stamp duty including duplicate copy is ${rmText(stamp.totalStampDutyRm)}.` : `1. Bagi ${party} (${rmText(monthlyRm)} sebulan, ${isLease ? `${years} tahun sewa` : "kontrak kerja >RM3,000"}), duti setem termasuk salinan ialah ${rmText(stamp.totalStampDutyRm)}.`,
        ...(stamp.latePenaltyRm > 0
          ? [isEn ? `2. Because the document was signed ${daysAgo} days ago (past LHDN's 30-day window under Section 47A and outside 2023–2025 PKPS), estimated late penalty is ${rmText(stamp.latePenaltyRm)}. Total payable: ${rmText(confirmedTotalRm)}.` : `2. Kerana dokumen ditandatangani ${daysAgo} hari lalu (melebihi tempoh 30 hari di bawah s.47A dan bukan instrumen PKPS 2023–2025), anggaran penalti lewat ialah ${rmText(stamp.latePenaltyRm)}. Jumlah keseluruhan: ${rmText(confirmedTotalRm)}.`]
          : stamp.isExempt && daysAgo > 30
            ? [isEn ? `2. Even though ${daysAgo} days have elapsed since signing (past the normal 30-day stamping window), Section 47A late penalty is RM0.00 because the contract is exempt from principal duty under Budget 2026 Item 4.` : `2. Walaupun ${daysAgo} hari telah berlalu selepas tandatangan (melepasi tempoh 30 hari biasa), penalti lewat s.47A ialah RM0.00 kerana kontrak dikecualikan duti prinsipal di bawah Butiran 4 2026.`]
            : [isEn ? "2. Stamping within 30 days via MyTax e-Duti Setem avoids Section 47A late penalties." : "2. Penyeteman dalam tempoh 30 hari melalui MyTax e-Duti Setem mengelakkan penalti s.47A."])
      );
      provisions.push(
        isLease
          ? isEn ? "Stamp Act 1949, First Schedule Item 49(a) & Item 34" : "Akta Setem 1949, Jadual Pertama Butiran 49(a) & Butiran 34"
          : isEn ? "Stamp Act 1949, First Schedule Item 4 (2026)" : "Akta Setem 1949, Jadual Pertama Butiran 4 (2026)",
        ...(stamp.isPast30DayWindow
          ? [isEn ? "Stamp Act 1949, Section 47A: late stamping penalty after 30 days (2026 instruments ineligible for PKPS)" : "Akta Setem 1949, Seksyen 47A: penalti penyeteman lewat selepas 30 hari (dokumen 2026 tidak layak PKPS 2023–2025)"]
          : [])
      );
      evidenceChecklist = isEn
        ? [
            isLease ? "Signed tenancy agreement PDF" : "Signed employment contract PDF",
            "Execution / signing date page",
            stamp.isExempt ? "MyTax e-Duti Setem exemption endorsement / stamp certificate" : "MyTax e-Duti Setem payment receipt",
          ]
        : [
            isLease ? "Salinan PDF perjanjian sewa bertandatangan" : "Salinan PDF kontrak kerja bertandatangan",
            "Muka surat tarikh tandatangan",
            stamp.isExempt ? "Sijil setem / pengesahan pengecualian MyTax e-Duti Setem" : "Resit bayaran MyTax e-Duti Setem",
          ];
      lawText = isEn
        ? (stamp.isExempt ? stamp.exemptionReasonEn : `Calculated 2026 Stamp Duty on MyTax${stamp.latePenaltyRm > 0 ? ` plus s.47A late penalty (${daysAgo} days since signing)` : ""}.`)
        : (stamp.isExempt ? stamp.exemptionReasonBm : `Kiraan Duti Setem 2026 MyTax${stamp.latePenaltyRm > 0 ? ` termasuk penalti lewat s.47A (${daysAgo} hari selepas tandatangan)` : ""}.`);
      calcText = isEn
        ? `Stamp duty ${rmText(stamp.totalStampDutyRm)}${stamp.latePenaltyRm > 0 ? ` + s.47A penalty ${rmText(stamp.latePenaltyRm)}` : ""} = ${rmText(confirmedTotalRm)} total.`
        : `Duti setem ${rmText(stamp.totalStampDutyRm)}${stamp.latePenaltyRm > 0 ? ` + penalti s.47A ${rmText(stamp.latePenaltyRm)}` : ""} = ${rmText(confirmedTotalRm)} jumlah.`;
      politeStep1Message = isEn
        ? `Admin note: Please upload the signed ${isLease ? "shop lease" : "employment contract"} (${rmText(monthlyRm)}/mo) to MyTax e-Duti Setem — total due including duty${stamp.latePenaltyRm > 0 ? " & s.47A late penalty" : ""} is ${rmText(confirmedTotalRm)}.`
        : `Nota pentadbiran: Sila muat naik ${isLease ? "perjanjian sewa kedai" : "kontrak pekerjaan"} bertandatangan (${rmText(monthlyRm)}/bln) ke MyTax e-Duti Setem — jumlah perlu dibayar ialah ${rmText(confirmedTotalRm)}.`;
    }
  }

  let title = isEn ? "WORKER COMPLAINT REPORT" : "LAPORAN ADUAN PEKERJA";
  if (category === "sme") {
    title = f.smeFocus === "payroll"
      ? (isEn ? "SME PAYROLL STATUTORY BRIEF" : "RINGKASAN CARUMAN GAJI PKS")
      : (isEn ? "SME STAMP DUTY COMPLIANCE BRIEF" : "RINGKASAN DUTI SETEM PKS");
  } else if (category === "freelancer") {
    title = hidePortalButton
      ? (isEn ? "INVOICE PAYMENT SCHEDULE SUMMARY" : "RINGKASAN JADUAL BAYARAN INVOIS")
      : (isEn ? "INVOICE CLAIM SUMMARY" : "RINGKASAN TUNTUTAN INVOIS");
  } else if (category === "gig_rider") {
    title = hidePortalButton
      ? (isEn ? "GIG PAYOUT & SUSPENSION CHECK" : "SEMAKAN BAYARAN & PENGGANTUNGAN GIG")
      : (isEn ? "GIG RIDER COMPLAINT REPORT" : "LAPORAN ADUAN RIDER GIG");
  } else if (category === "worker" && !isFormalComplaint) {
    title =
      f.subIssue === "part_time_hourly"
        ? (isEn ? "PART-TIME PAY & STATUTORY CHECK" : "SEMAKAN GAJI SAMBILAN & CARUMAN")
        : f.subIssue === "unpaid_ot_minwage" && f.basicSalaryRm !== undefined && f.basicSalaryRm <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm
          ? (isEn ? "OVERTIME PAY VERIFICATION" : "SEMAKAN BAYARAN KERJA LEBIH MASA")
          : (isEn ? "HR / CONTRACT OT POLICY CHECK" : "SEMAKAN POLISI OT KONTRAK / HR");
  }

  const finalComplainantLabel =
    category === "freelancer" && !isFormalComplaint
      ? (isEn ? "Sender / Freelancer" : "Penghantar / Freelancer")
      : complainantLabel;

  const report: StaffReportData = {
    lang,
    isFormalComplaint,
    ...(hidePortalButton ? { hidePortalButton: true } : {}),
    title,
    agency: meta.agency,
    officialUrl: meta.officialUrl,
    mirrorPath: meta.mirrorPath,
    emailTo: meta.emailTo,
    dateStr,
    complainantLabel: finalComplainantLabel,
    complainantPlaceholder,
    counterpartyLabel,
    counterparty: party,
    subject,
    detailsParagraphs,
    provisions,
    lawBookLabel: meta.lawBookLabel,
    lineItems,
    confirmedTotalRm,
    conditionalTotalRm,
    declaration: isEn
      ? "I confirm that all information stated above is true and accurate to the best of my knowledge."
      : "Saya mengesahkan bahawa segala maklumat di atas adalah benar mengikut pengetahuan saya.",
    evidenceChecklist,
    politeStep1Message,
    amountsUsedRm: [...new Set([confirmedTotalRm, conditionalTotalRm, ...lineItems.map((i) => i.amountRm)].filter((x) => x > 0))],
  };

  const checkingText = isEn
    ? "Thank you for confirming all those details. Let me check the exact Malaysian laws now."
    : "Terima kasih kerana mengesahkan semua butiran itu. Saya semak undang-undang Malaysia yang tepat sekarang.";
  const writingText = isEn
    ? "I'm preparing your detailed report and a polite Step-1 message in the Report panel."
    : "Saya sedang menyediakan laporan terperinci dan draf mesej sopan Langkah 1 dalam panel Laporan.";
  const doneText = hidePortalButton
    ? isEn
      ? "Your summary and polite Step-1 message are ready in the Report panel. Fill in names or tap any text to edit, then choose Step-1 WhatsApp or Gmail."
      : "Ringkasan dan mesej sopan Langkah 1 anda sudah siap dalam panel Laporan. Lengkapkan nama atau tekan teks untuk sunting, kemudian pilih WhatsApp Langkah 1 atau Gmail."
    : isEn
      ? "Your detailed report is ready in the Report panel. Fill in names or tap any text to edit, then choose Gmail, Portal, or Step-1 WhatsApp."
      : "Laporan terperinci anda sudah siap dalam panel Laporan. Lengkapkan nama atau tekan teks untuk sunting, kemudian pilih Gmail, Portal, atau WhatsApp Langkah 1.";

  return {
    report,
    narration: {
      checkingText,
      lawText,
      calcText,
      writingText,
      doneText,
      calcDisplay: `RM ${fmtMoney(confirmedTotalRm)}`,
    },
    replyText: doneText,
  };
}

/** Main pure turn runner across all 4 Hakku categories + detailed multi-turn clarification. */
export function runStaffTurn(
  req: StaffTurnRequest & {
    categoryOverride?: StaffCategory;
    subIssueOverride?: StaffSubIssue;
    executionMode?: "live" | "demo";
    modelUsed?: string;
    fallbackNotice?: string;
  },
  now: Date = new Date()
): StaffTurnResponse {
  const lang: StaffLang = req.lang === "ms" ? "ms" : "en";
  const rawInput = (req.userInput ?? "").trim().slice(0, 4000);
  const tone = detectUserTone(rawInput);
  const negativeFlag = hasNegativeNumber(rawInput);

  const prevCategory = req.category ?? "unclassified";
  const prevMissing = req.facts?.categoryConfirmed ? getMissingField(prevCategory, req.facts) : null;

  const detected = classifyStaffCategory(rawInput, req.category, req.facts);
  const category: StaffCategory =
    req.categoryOverride && req.categoryOverride !== "unclassified"
      ? req.categoryOverride
      : detected.category;
  const switchedCategory = Boolean(prevCategory && prevCategory !== "unclassified" && category !== prevCategory);
  const baseFacts: StaffCaseFacts = switchedCategory ? { categoryConfirmed: true } : req.facts ?? {};
  let workingFacts = baseFacts;
  const confirmed =
    detected.confirmed ||
    Boolean(baseFacts.categoryConfirmed) ||
    (req.categoryOverride !== undefined && req.categoryOverride !== "unclassified");
  const subHint = req.subIssueOverride ?? detected.subIssue;

  if (!switchedCategory && baseFacts.pendingCorrectionField === "hourlyRateRm") {
    const cancelsCorrection = /\b(?:cancel|ignore) (?:the )?correction\b|keep (?:the )?(?:old|original) rate|use (?:the )?original rate|不用改|保持原来的|取消更正|不改了/i.test(rawInput);
    const standaloneRate = /^\s*(?:rm\s*)?(\d+(?:\.\d{1,2})?)\s*$/i.exec(rawInput);
    const parsedRate = standaloneRate ? Number(standaloneRate[1]) : undefined;
    const corrected = parseHourlyRateCorrection(rawInput);
    const confirmedRate = parsedRate !== undefined && parsedRate >= 0 && parsedRate <= 100_000
      ? parsedRate
      : corrected.mentioned && !corrected.ambiguous
        ? corrected.value
        : undefined;

    if (cancelsCorrection) {
      const { pendingCorrectionField: _pending, ...confirmedFacts } = baseFacts;
      workingFacts = confirmedFacts;
    } else if (confirmedRate !== undefined) {
      const { pendingCorrectionField: _pending, ...confirmedFacts } = baseFacts;
      workingFacts = { ...confirmedFacts, hourlyRateRm: confirmedRate };
    } else {
      const pendingFacts = { ...baseFacts, pendingCorrectionField: "hourlyRateRm" as const };
      return {
        executionMode: req.executionMode ?? "demo",
        modelUsed: req.modelUsed ?? "hakku-staff-rules (Deterministic Fallback)",
        ...(req.fallbackNotice ? { fallbackNotice: req.fallbackNotice } : {}),
        action: "ask",
        pendingCorrection: true,
        category,
        categoryLabel: CATEGORY_LABELS[category][lang],
        subIssue: pendingFacts.subIssue ?? subHint ?? "unknown",
        facts: pendingFacts,
        collectedSummary: buildCollectedSummary(lang, category, pendingFacts),
        progress: computeProgress(category, pendingFacts, buildCollectedSummary(lang, category, pendingFacts).length),
        replyText: lang === "en"
          ? "I still need one confirmed hourly rate before updating the assessment. Please reply with a single amount such as RM7.60, or say ‘keep the original rate’ to cancel the correction."
          : "Saya perlukan satu kadar sejam yang disahkan sebelum mengemas kini penilaian. Berikan satu amaun seperti RM7.60, atau nyatakan ‘kekalkan kadar asal’ untuk membatalkan pembetulan.",
        quickChips: [],
        inputPlaceholder: lang === "en" ? "One hourly rate, or keep the original" : "Satu kadar sejam, atau kekalkan kadar asal",
        disclaimer: DISCLAIMER[lang],
      };
    }
  }

  const rateCorrection = parseHourlyRateCorrection(rawInput);
  const isHourlyCase =
    workingFacts.hourlyRateRm !== undefined ||
    subHint === "part_time_hourly" ||
    /part[- ]?time|event crew|promoter|兼职|时薪|gaji sejam|hourly rate|\/\s*hr\b|\bhr\b/i.test(rawInput);
  if (rateCorrection.mentioned && rateCorrection.ambiguous && isHourlyCase) {
    const unchangedFacts = {
      ...extractStaffFacts(rawInput, category, confirmed, subHint, workingFacts),
      pendingCorrectionField: "hourlyRateRm" as const,
    };
    return {
      executionMode: req.executionMode ?? "demo",
      modelUsed: req.modelUsed ?? "hakku-staff-rules (Deterministic Fallback)",
      ...(req.fallbackNotice ? { fallbackNotice: req.fallbackNotice } : {}),
      action: "ask",
      pendingCorrection: true,
      category,
      categoryLabel: CATEGORY_LABELS[category][lang],
      subIssue: unchangedFacts.subIssue ?? subHint ?? "unknown",
      facts: unchangedFacts,
      collectedSummary: buildCollectedSummary(lang, category, unchangedFacts),
      progress: computeProgress(category, unchangedFacts, buildCollectedSummary(lang, category, unchangedFacts).length),
      inputWarning: lang === "en"
        ? "I kept the confirmed hourly rate unchanged because this correction is invalid or unclear."
        : "Saya kekalkan kadar sejam yang telah disahkan kerana pembetulan ini tidak sah atau kurang jelas.",
      replyText: lang === "en"
        ? "I kept the previous assessment unchanged. Which single hourly rate should I use? Please reply with one amount and say it is your hourly rate, such as ‘My hourly rate is RM7.60.’"
        : "Saya belum mengubah penilaian terdahulu. Berapakah satu kadar sejam yang betul? Sila nyatakan kadar itu, contohnya ‘Kadar sejam saya RM7.60.’",
      quickChips: [],
      inputPlaceholder: lang === "en" ? "Enter one confirmed hourly rate" : "Masukkan satu kadar sejam yang disahkan",
      disclaimer: DISCLAIMER[lang],
    };
  }

  const facts = extractStaffFacts(rawInput, category, confirmed, subHint, workingFacts);
  const collectedSummary = buildCollectedSummary(lang, category, facts);
  const progress = computeProgress(category, facts, collectedSummary.length);
  const missing = getMissingField(category, facts);

  const factsChanged = JSON.stringify(facts) !== JSON.stringify(workingFacts);
  const stuckWarning =
    !negativeFlag && prevMissing && missing && prevMissing === missing && !factsChanged && !switchedCategory
      ? buildInvalidInputWarning(lang, prevMissing)
      : undefined;
  const inputWarning = negativeFlag ? NEGATIVE_WARNING[lang] : stuckWarning;

  if (missing) {
    const q = buildQuestionForMissing(lang, category, facts, missing);
    return {
      executionMode: req.executionMode ?? "demo",
      modelUsed: req.modelUsed ?? "hakku-staff-rules (Deterministic Fallback)",
      ...(req.fallbackNotice ? { fallbackNotice: req.fallbackNotice } : {}),
      action: "ask",
      category,
      categoryLabel: CATEGORY_LABELS[category][lang],
      subIssue: facts.subIssue ?? "unknown",
      facts,
      collectedSummary,
      progress,
      ...(inputWarning ? { inputWarning } : {}),
      replyText: applyTonePrefix(lang, tone, q.replyText, Boolean(inputWarning)),
      quickChips: q.quickChips,
      inputPlaceholder: buildPlaceholderForMissing(lang, missing),
      disclaimer: DISCLAIMER[lang],
    };
  }

  const resolved = buildReportData(lang, category, facts, now);
  const smeMinWageWarning =
    category === "sme" &&
    facts.smeFocus === "payroll" &&
    facts.staffBasicSalaryRm !== undefined &&
    facts.staffBasicSalaryRm < STATUTORY_CONSTANTS_2026.minimumWageRm
      ? lang === "en"
        ? `Warning: RM${fmtMoney(facts.staffBasicSalaryRm)} is below Malaysia's RM1,700.00 Minimum Wages Order floor — statutory figures below use the mandatory RM1,700.00 floor.`
        : `Amaran: Gaji RM${fmtMoney(facts.staffBasicSalaryRm)} berada di bawah paras wajib Perintah Gaji Minimum RM1,700.00 — kiraan statutori di bawah menggunakan lantai wajib RM1,700.00.`
      : undefined;
  const finalWarning = inputWarning ?? smeMinWageWarning;

  return {
    executionMode: req.executionMode ?? "demo",
    modelUsed: req.modelUsed ?? "hakku-staff-rules (Deterministic Fallback)",
    ...(req.fallbackNotice ? { fallbackNotice: req.fallbackNotice } : {}),
    action: "resolve",
    category,
    categoryLabel: CATEGORY_LABELS[category][lang],
    subIssue: facts.subIssue ?? "unknown",
    facts,
    collectedSummary,
    progress: { answered: progress.total, total: progress.total },
    ...(finalWarning ? { inputWarning: finalWarning } : {}),
    replyText:
      tone === "distressed" || tone === "frustrated"
        ? applyTonePrefix(lang, tone, resolved.replyText, Boolean(finalWarning))
        : resolved.replyText,
    quickChips: [],
    inputPlaceholder:
      lang === "en"
        ? `Update a figure or type ${category === "freelancer" ? (facts.hiredVia === "platform" ? "platform" : "client") : category === "gig_rider" ? "platform" : category === "sme" ? "company" : "employer"} name...`
        : `Kemas kini angka atau taip nama ${category === "freelancer" ? (facts.hiredVia === "platform" ? "platform" : "klien") : category === "gig_rider" ? "platform" : category === "sme" ? "syarikat" : "majikan"}...`,
    narration: resolved.narration,
    report: resolved.report,
    disclaimer: DISCLAIMER[lang],
  };
}

export { checkAmountsPreserved };
