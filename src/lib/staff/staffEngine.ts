import { STATUTORY_CONSTANTS_2026 } from "@/data/statutory-2026/rules";
import { auditEmployeePayroll } from "@/lib/engines/payrollEngine";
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
        "1. Pekerja / Staf — gaji tertunggak, OT, atau kerja sambilan",
        "2. Rider Gig — bayaran lewat atau akaun digantung",
        "3. Freelancer — invois klien belum dibayar",
        "4. Majikan PKS — semak KWSP/PERKESO staf atau duti setem",
      ],
    };
  }
  return {
    lang: "en",
    greetingText:
      "Hi, I'm Hakku — your virtual workplace rights helper. I cover 4 categories: (1) Worker / Employee, (2) Gig Rider, (3) Freelancer, and (4) SME Owner. Pick your category or type your issue — I'll ask careful follow-up questions so we never misclassify your case.",
    chips: [
      "1. Worker / Employee — unpaid salary, OT, or part-time pay",
      "2. Gig Rider — late payout or account suspension",
      "3. Freelancer — unpaid client invoice or payment terms",
      "4. SME / Business Owner — staff EPF/PERKESO or stamp duty",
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

/** Classify into the 4 Hakku categories + whether category was unambiguously confirmed. */
export function classifyStaffCategory(
  rawText: string,
  prevCategory?: StaffCategory | null,
  prevFacts?: StaffCaseFacts
): { category: StaffCategory; confirmed: boolean; subIssue?: StaffSubIssue } {
  const t = rawText.toLowerCase().trim();

  // Explicit category button selections or crystal-clear cues
  if (/^1\.|full[- ]?time worker|part[- ]?time.*worker|worker \/ employee|pekerja \/ staf|i'?m a worker|saya pekerja/i.test(t)) {
    const sub: StaffSubIssue | undefined = /part[- ]?time|sambilan/i.test(t)
      ? "part_time_hourly"
      : /ot|overtime|lebih masa|payslip|slip/i.test(t)
        ? "unpaid_ot_minwage"
        : /salary|gaji|fired|notis|notice/i.test(t)
          ? "unpaid_wages_termination"
          : prevFacts?.subIssue;
    return { category: "worker", confirmed: true, subIssue: sub };
  }

  if (
    /^2\.|gig rider|rider gig|grab|food ?panda|lalamove|shopee ?food|airasia ride|maxim|p-hailing|penghantar|\brider\b/i.test(
      t
    )
  ) {
    return { category: "gig_rider", confirmed: true, subIssue: "gig_payout_suspension" };
  }

  if (/^3\.|freelancer|pekerja bebas|client invoice|invois klien|invois pelanggan|\binvoice\b|\binvois\b|\bklien\b|\bclient\b/i.test(t)) {
    return { category: "freelancer", confirmed: true, subIssue: "freelance_invoice" };
  }

  if (
    /^4\.|sme|business owner|pemilik pks|majikan|i'?m the boss|i am the boss|saya majikan|saya bos|my staff|staf saya|pekerja saya|foreign worker|pekerja asing|stamp duty|duti setem|tenancy|sewa kedai|employer/i.test(
      t
    )
  ) {
    const sub: StaffSubIssue | undefined = /(stamp|setem|lease|tenancy|sewa|contract|kontrak)/i.test(t)
      ? "sme_stamp_duty"
      : /(payroll|epf|kwsp|perkeso|socso|foreign|asing|staf|staff)/i.test(t)
        ? "sme_payroll_foreign"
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

  // Rich worker descriptions clearly written from a worker perspective
  if (
    /(my boss|bos saya|i haven't been paid|i worked|my basic|gaji saya|slip gaji|part[- ]?time|sambilan|sejam|per hour|boss sets shifts|bos tetap syif|diberhentikan|stop coming|jangan datang)/i.test(
      t
    )
  ) {
    const sub: StaffSubIssue = /(part[- ]?time|sambilan|sejam|per hour|\/\s?(hr|hour|jam))/i.test(t)
      ? "part_time_hourly"
      : /(stop coming|jangan datang|fired|terminated|diberhentikan|without notice|tanpa notis|months?\s+(?:of\s+)?unpaid|(?:dua|two|tiga|three|\d+)\s+(?:bulan|months?).{0,25}(?:unpaid|not paid|tak bayar|tak dibayar|belum bayar)|(?:unpaid|not paid|tak bayar|tak dibayar).{0,25}(?:dua|two|tiga|three|\d+)\s*(?:bulan|months?))/i.test(t)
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
  | "bossSetsShifts"
  | "basicSalaryRm"
  | "unpaidMonths"
  | "terminatedWithoutNotice"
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
      if (f.hoursThisMonth === undefined) return "hoursThisMonth";
      if (f.bossSetsShifts === undefined) return "bossSetsShifts";
      return null;
    }

    if (f.subIssue === "unpaid_wages_termination") {
      if (f.basicSalaryRm === undefined) return "basicSalaryRm";
      if (f.unpaidMonths === undefined) return "unpaidMonths";
      if (f.terminatedWithoutNotice === undefined) return "terminatedWithoutNotice";
      return null;
    }

    // unpaid_ot_minwage
    if (f.basicSalaryRm === undefined) return "basicSalaryRm";
    if (f.basicSalaryRm > STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm && f.manualOrDriver === undefined) {
      return "manualOrDriver";
    }
    if (!f.otType) return "otType";
    if (f.otHours === undefined) return "otHours";
    if (f.otPaidRm === undefined) return "otPaidRm";
    if (!f.extraChecked) return "extraChecked";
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

function computeProgress(category: StaffCategory, f: StaffCaseFacts): { answered: number; total: number } {
  if (category === "unclassified" || !f.categoryConfirmed) {
    return { answered: 0, total: 5 };
  }
  if (category === "worker") {
    if (f.subIssue === "part_time_hourly") {
      const checks = [Boolean(f.location), f.hourlyRateRm !== undefined, f.hoursThisMonth !== undefined, f.bossSetsShifts !== undefined];
      return { answered: 1 + checks.filter(Boolean).length, total: 5 };
    }
    if (f.subIssue === "unpaid_wages_termination") {
      const checks = [Boolean(f.location), f.basicSalaryRm !== undefined, f.unpaidMonths !== undefined, f.terminatedWithoutNotice !== undefined];
      return { answered: 1 + checks.filter(Boolean).length, total: 5 };
    }
    const checks = [
      Boolean(f.location),
      f.basicSalaryRm !== undefined,
      Boolean(f.otType),
      f.otHours !== undefined,
      f.otPaidRm !== undefined,
      Boolean(f.extraChecked),
    ];
    return { answered: 1 + checks.filter(Boolean).length, total: 7 };
  }
  if (category === "gig_rider") {
    const checks = [
      Boolean(f.riderIssue),
      f.pendingPayoutRm !== undefined || f.riderIssue === "suspension",
      f.daysSinceWorkCompleted !== undefined || f.riderIssue === "suspension",
      f.suspensionDays !== undefined || f.riderIssue === "payout",
      f.averageDailyEarningsRm !== undefined || f.riderIssue === "payout",
      Boolean(f.inquiryOutcome) || f.riderIssue === "payout",
    ];
    return { answered: 1 + checks.filter(Boolean).length, total: 7 };
  }
  if (category === "freelancer") {
    const checks = [Boolean(f.hiredVia), f.invoiceAmountRm !== undefined, f.hasPaymentTerm !== undefined, f.daysSinceWorkCompleted !== undefined];
    return { answered: 1 + checks.filter(Boolean).length, total: 5 };
  }
  // sme
  if (f.smeFocus === "payroll") {
    const checks = [Boolean(f.smeFocus), Boolean(f.staffCitizenship), f.staffBasicSalaryRm !== undefined];
    return { answered: 1 + checks.filter(Boolean).length, total: 4 };
  }
  const checks = [Boolean(f.smeFocus), f.stampMonthlyRm !== undefined, f.stampYears !== undefined || f.smeFocus === "stamp_contract", f.signedDaysAgo !== undefined];
  return { answered: 1 + checks.filter(Boolean).length, total: 5 };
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

  const t = dropNegatives(rawText.replace(/\s+/g, " ").trim());
  const lower = t.toLowerCase();

  // Which field are we currently expecting if user gives a short reply?
  const currentlyMissing = getMissingField(category, f);

  // Location detection (all major Peninsular + East Malaysia cities & states)
  if (/\b(sabah|kota kinabalu|sandakan|tawau|lahad datu|labuan|\bkk\b)\b/i.test(lower)) {
    f.location = "sabah";
  } else if (/\b(sarawak|kuching|miri|sibu|bintulu|limbang)\b/i.test(lower)) {
    f.location = "sarawak";
  } else if (
    /\b(peninsular|semenanjung|west malaysia|kl|kuala lumpur|selangor|penang|pulau pinang|johor|\bjb\b|shah alam|subang|petaling jaya|\bpj\b|klang|ipoh|perak|melaka|seremban|negeri sembilan|kuantan|pahang|kedah|perlis|kelantan|terengganu|putrajaya|cyberjaya|act 265|akta 265)\b/i.test(
      lower
    )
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
    if (/(part[- ]?time|sambilan|hourly|sejam)/i.test(lower)) {
      f.subIssue = "part_time_hourly";
      f.employmentType = "part_time";
    } else if (/(unpaid monthly|monthly salary|fired|stop coming|jangan datang|gaji tertunggak|ganti notis|tanpa notis|without notice)/i.test(lower)) {
      f.subIssue = "unpaid_wages_termination";
      f.employmentType = "full_time";
    } else if (/(unpaid ot|payslip|slip gaji|full[- ]?time|kerj[ae] lebih masa|\bot\b)/i.test(lower)) {
      f.subIssue = f.subIssue ?? "unpaid_ot_minwage";
      f.employmentType = "full_time";
    }

    // Termination without notice (supports custom yes/no replies)
    const yesRe = /^(?:yes|ya|yep|yeah|betul|correct|true|fired)$/i;
    const noRe = /^(?:no|tidak|tak|nope|takde|tiada|none|nothing|zero|that'?s all|done|ok|okay)$/i;

    if (/(still employed|not fired|masih bekerja|belum diberhentikan|no, still)/i.test(lower) || (currentlyMissing === "terminatedWithoutNotice" && noRe.test(lower))) {
      f.terminatedWithoutNotice = false;
    } else if (/(stop coming|jangan datang|fired|terminated|diberhentikan|buang kerja|tanpa notis|without notice|yes, fired|ya, diberhentikan)/i.test(lower) || (currentlyMissing === "terminatedWithoutNotice" && yesRe.test(lower))) {
      f.terminatedWithoutNotice = true;
      f.noticeWeeks = 4;
    }

    // Manual / driver vs office role (>RM4,000 gate)
    if (/(driver|pemandu|lorry|lori|truck|manual|operator|kilang|factory|warehouse|gudang|cleaner|security guard|technician|mechanic|mekanik|chef|cook|courier|packer|construction)/i.test(lower)) {
      f.manualOrDriver = true;
    } else if (/(office|pejabat|executive|eksekutif|manager|pengurus|admin|accountant|engineer|designer|clerk|kerani|sales|teacher|hr|finance|\bit\b|non-manual)/i.test(lower)) {
      f.manualOrDriver = false;
    }

    // OT Type (supports free-text like "weekday", "sunday", "cuti", etc.)
    if (/(public holiday|cuti umum|\bph\b|\bholiday\b|cuti|3\.0x|3x)/i.test(lower)) {
      f.otType = "ph";
    } else if (/(rest day|hari rehat|off day|sunday|ahad|\brest\b|2\.0x|2x)/i.test(lower)) {
      f.otType = "rest";
    } else if (/(normal\s*(?:work)?day|hari biasa|weekday|\bnormal\b|\bbiasa\b|1\.5x)/i.test(lower)) {
      f.otType = "normal";
    }

    // Boss sets shifts (part-time)
    if (/(boss sets shifts|bos tetap syif|bos atur syif|yes, boss sets|ya, bos)/i.test(lower) || (currentlyMissing === "bossSetsShifts" && yesRe.test(lower))) {
      f.bossSetsShifts = true;
    } else if (/(choose my own|pilih masa sendiri|no, i choose|tidak, sendiri)/i.test(lower) || (currentlyMissing === "bossSetsShifts" && noRe.test(lower))) {
      f.bossSetsShifts = false;
    }

    // Extra payslip checks (LINDUNG 24 Jam opt-out & missing EPF)
    if (/(no,\s*just (?:the )?ot|just (?:the )?ot check|tiada,\s*ot sahaja|none|tiada isu lain)/i.test(lower) || (currentlyMissing === "extraChecked" && noRe.test(lower))) {
      f.extraChecked = true;
    }
    if (/(lindung|opt-?out|tarik diri)/i.test(lower)) {
      f.lindungOptedOut = true;
      f.extraChecked = true;
      const lm = /rm\s?(\d+(?:\.\d{1,2})?)/i.exec(lower);
      f.lindungDeductedRm = lm ? Number(lm[1]) : 15.4;
    }
    if (/(epf|kwsp|missing epf|tiada kwsp|caruman)/i.test(lower)) {
      f.epfNotDeducted = true;
      f.extraChecked = true;
    }

    // Part-time explicit numbers
    const rateM = /rm\s?(\d+(?:\.\d{1,2})?)\s*(?:\/\s*(?:hr|hour|jam)|per hour|an hour|sejam)/i.exec(t);
    if (rateM) f.hourlyRateRm = Number(rateM[1]);

    // Strip "LINDUNG 24 Jam" before matching OT hours so "24 Jam" never overwrites user's OT hours!
    const tWithoutLindung = t.replace(/lindung\s*24\s*jam/gi, "");
    const hrMatch = /(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b|jam\b)/i.exec(tWithoutLindung);
    if (hrMatch) {
      const hrs = Number(hrMatch[1]);
      if (hrs > 0 && hrs <= 400) {
        if (f.subIssue === "part_time_hourly") f.hoursThisMonth = hrs;
        else f.otHours = hrs;
      }
    }

    // Explicit OT already paid ("paid RM140", "received RM0", "nothing paid", "none", "no")
    const otPaidM = /(?:paid|received|dapat|dibayar|terima)\s*(?:rm\s?)?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
    if (otPaidM && !/last paid/i.test(lower)) {
      f.otPaidRm = toNum(otPaidM[1]);
    } else if (
      currentlyMissing === "otPaidRm" &&
      /(nothing paid|rm0|tiada bayaran|belum dibayar|none|nothing|zero|nope|takde|tiada|^no$|^tidak$)/i.test(lower)
    ) {
      f.otPaidRm = 0;
    }

    // Unpaid months
    const moDigits = /(\d+)\s*(?:months?|bulan)\b/i.exec(lower);
    if (moDigits) {
      const m = Number(moDigits[1]);
      if (m >= 1 && m <= 24) f.unpaidMonths = m;
    } else {
      const wordRe = new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join("|")})\\s+(?:months?|bulan)\\b`, "i").exec(lower);
      if (wordRe) f.unpaidMonths = WORD_NUMBERS[wordRe[1].toLowerCase()];
    }
    if (f.unpaidMonths === undefined && /last paid in (september|oktober|october)/i.test(lower)) {
      f.unpaidMonths = 2;
    }

    // Basic salary
    const salExplicit =
      /(?:basic|gaji pokok|gaji asas|salary|gaji|wage|a month|per month|sebulan)[^0-9\n]{0,18}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ??
      /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/\s*(?:mo|month|bulan)|a month|per month|sebulan|basic|salary|gaji)/i.exec(lower);
    if (salExplicit) {
      f.basicSalaryRm = toNum(salExplicit[1]);
    }
  }

  // Category 2: Gig Rider
  if (category === "gig_rider") {
    const hasPayoutCue = /(payout|bayaran|earnings|stuck|sangkut|missing|hilang|overdue|terhutang|rm\s?\d+)/i.test(lower);
    const hasSuspCue = /(suspend\w*|gantung|digantung|deactivat)/i.test(lower);
    if (/both|kedua-dua/i.test(lower) || (hasPayoutCue && hasSuspCue)) {
      f.riderIssue = "both";
    } else if (hasSuspCue && !f.riderIssue) {
      f.riderIssue = "suspension";
    } else if (/late|missing payout|bayaran lewat/i.test(lower) || (hasPayoutCue && !f.riderIssue)) {
      f.riderIssue = "payout";
    }

    const suspM = /(?:suspend\w*|gantung|digantung)[^0-9]{0,16}(\d+)\s*(?:days?|hari)/i.exec(lower) ?? /(\d+)\s*(?:days?|hari)[^.]{0,16}(?:suspend\w*|gantung)/i.exec(lower);
    if (suspM) f.suspensionDays = Number(suspM[1]);

    const avgM = /rm\s?(\d+(?:\.\d{1,2})?)\s*(?:\/\s*(?:day|hari)|a day|per day|sehari|daily)/i.exec(lower) ?? /(?:average|purata)[^0-9]{0,12}rm\s?(\d+(?:\.\d{1,2})?)/i.exec(lower);
    if (avgM) f.averageDailyEarningsRm = Number(avgM[1]);

    const payM = /(?:payout|bayaran|earnings|pending|stuck|sangkut|unpaid)[^0-9]{0,20}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ?? /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:payout|bayaran|stuck|sangkut|missing|unpaid|overdue)/i.exec(lower);
    if (payM) f.pendingPayoutRm = toNum(payM[1]);

    const daysM =
      /(?:stuck|sangkut|overdue|pending|tertunggak|late|delivered|finished|siap)\s*(?:for\s*)?(\d+)\s*(?:days?|hari)/i.exec(lower) ??
      /(\d+)\s*(?:days?|hari)\s*(?:ago|lepas|lalu|stuck|overdue|pending|tertunggak|lewat)/i.exec(lower);
    if (daysM && f.daysSinceWorkCompleted === undefined) {
      f.daysSinceWorkCompleted = Number(daysM[1]);
    }

    if (/(no reason|belum ada sebab|tiada sebab)/i.test(lower) || (currentlyMissing === "inquiryOutcome" && /\b(no|tidak|tiada|none|haven't|belum)\b/i.test(lower))) {
      f.inquiryOutcome = "no_reason";
    } else if (/(ongoing|masih berjalan|under review|masih menyiasat)/i.test(lower)) {
      f.inquiryOutcome = "ongoing";
    } else if (/(no fault|tiada salah|cleared|pulih)/i.test(lower)) {
      f.inquiryOutcome = "no_fault";
    }

    if (
      currentlyMissing === "suspensionAlreadyPaidRm" &&
      /(nothing paid|rm0|tiada bayaran|no, nothing|none|nothing|zero|nope|takde|tiada|^no$|^tidak$)/i.test(lower)
    ) {
      f.suspensionAlreadyPaidRm = 0;
    }
  }

  // Category 3: Freelancer
  if (category === "freelancer") {
    if (/(direct client|terus oleh klien|directly by|klien terus)/i.test(lower)) {
      f.hiredVia = "direct_client";
    } else if (/(through a.*platform|melalui platform|gig platform|fiverr|upwork|grab|lalamove)/i.test(lower)) {
      f.hiredVia = "platform";
    }
    const invM = /(?:invoice|invois|amount|jumlah)?\s*rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
    if (invM) f.invoiceAmountRm = toNum(invM[1]);

    if (
      /(no written|7-day|tiada bertulis|7 hari|none)/i.test(lower) ||
      (currentlyMissing === "hasPaymentTerm" && /^(?:no|tidak|takde|tiada|none|nothing)$/i.test(lower))
    ) {
      f.hasPaymentTerm = false;
    } else if (
      /\bnet\s?(\d{1,3})\b/i.test(lower) ||
      /(?:within|dalam tempoh)\s*(\d{1,3})\s*(?:days?|hari)/i.test(lower) ||
      (currentlyMissing === "hasPaymentTerm" && /^(\d{1,3})\s*(?:days?|hari)?$/i.test(lower))
    ) {
      const tm =
        /\bnet\s?(\d{1,3})\b/i.exec(lower) ??
        /(?:within|dalam tempoh)\s*(\d{1,3})\s*(?:days?|hari)/i.exec(lower) ??
        /^(\d{1,3})\s*(?:days?|hari)?$/i.exec(lower);
      f.hasPaymentTerm = true;
      if (tm) f.contractPaymentDays = Number(tm[1]);
    }
    const agoM = /(\d+)\s*(?:days?|hari)\s*(?:ago|lepas|lalu|overdue|lewat)/i.exec(lower) ?? /\bday\s*(\d{1,3})\b/i.exec(lower);
    if (agoM) f.daysSinceWorkCompleted = Number(agoM[1]);
  }

  // Category 4: SME / Business Owner
  if (category === "sme") {
    if (/(shop|office|lease|tenancy|sewa)/i.test(lower)) {
      f.smeFocus = "stamp_lease";
      f.subIssue = "sme_stamp_duty";
    } else if (/(employment contract|kontrak kerja|kontrak pekerjaan|contract stamp)/i.test(lower)) {
      f.smeFocus = "stamp_contract";
      f.subIssue = "sme_stamp_duty";
    } else if (/(payroll|epf|kwsp|perkeso|socso|foreign worker|pekerja asing|staf|staff)/i.test(lower)) {
      f.smeFocus = f.smeFocus ?? "payroll";
      f.subIssue = "sme_payroll_foreign";
    }

    if (/(both local & foreign|mixed|kedua-dua)/i.test(lower)) f.staffCitizenship = "mixed";
    else if (/(foreign|asing|bukan warganegara)/i.test(lower)) f.staffCitizenship = "foreign";
    else if (/(local|citizen|malaysian|warganegara)/i.test(lower)) f.staffCitizenship = "local";

    const rmVal = /rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
    if (rmVal) {
      const amt = toNum(rmVal[1]);
      if (amt !== undefined) {
        if (f.smeFocus === "payroll") f.staffBasicSalaryRm = amt;
        else f.stampMonthlyRm = amt;
      }
    }
    const yrM = /(\d+)\s*(?:years?|tahun)/i.exec(lower);
    if (yrM) f.stampYears = Number(yrM[1]);

    const sgM = /(\d+)\s*(?:days?|hari)\s*(?:ago|lepas|lalu|late|overdue|within)?/i.exec(lower);
    if (sgM) f.signedDaysAgo = Number(sgM[1]);
  }

  // Smart Contextual Single-Value Extraction based on which exact question is currently waiting!
  const numericOnly = /^\s*(?:rm\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:hours?|hrs?|jam|days?|hari|years?|tahun|months?|bulan)?\s*$/i.exec(lower);
  const ctxVal = numericOnly ? toNum(numericOnly[1]) : undefined;
  const rmFallback = /rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
  const fallbackVal = ctxVal ?? (rmFallback ? toNum(rmFallback[1]) : undefined);

  if (fallbackVal !== undefined) {
    if (currentlyMissing === "basicSalaryRm" && f.basicSalaryRm === undefined && fallbackVal >= 400) {
      f.basicSalaryRm = fallbackVal;
    } else if (currentlyMissing === "hourlyRateRm" && f.hourlyRateRm === undefined && fallbackVal > 0 && fallbackVal <= 200) {
      f.hourlyRateRm = fallbackVal;
    } else if (currentlyMissing === "hoursThisMonth" && f.hoursThisMonth === undefined && fallbackVal > 0 && fallbackVal <= 400) {
      f.hoursThisMonth = fallbackVal;
    } else if (currentlyMissing === "unpaidMonths" && f.unpaidMonths === undefined && fallbackVal >= 1 && fallbackVal <= 24) {
      f.unpaidMonths = fallbackVal;
    } else if (currentlyMissing === "otHours" && f.otHours === undefined && fallbackVal > 0 && fallbackVal <= 400) {
      f.otHours = fallbackVal;
    } else if (currentlyMissing === "otPaidRm" && f.otPaidRm === undefined && fallbackVal >= 0) {
      f.otPaidRm = fallbackVal;
    } else if (currentlyMissing === "pendingPayoutRm" && f.pendingPayoutRm === undefined && fallbackVal >= 0) {
      f.pendingPayoutRm = fallbackVal;
    } else if (currentlyMissing === "daysSinceWorkCompleted" && f.daysSinceWorkCompleted === undefined && fallbackVal >= 0) {
      f.daysSinceWorkCompleted = fallbackVal;
    } else if (currentlyMissing === "suspensionDays" && f.suspensionDays === undefined && fallbackVal >= 1) {
      f.suspensionDays = fallbackVal;
    } else if (currentlyMissing === "averageDailyEarningsRm" && f.averageDailyEarningsRm === undefined && fallbackVal > 0) {
      f.averageDailyEarningsRm = fallbackVal;
    } else if (currentlyMissing === "suspensionAlreadyPaidRm" && f.suspensionAlreadyPaidRm === undefined && fallbackVal >= 0) {
      f.suspensionAlreadyPaidRm = fallbackVal;
    } else if (currentlyMissing === "invoiceAmountRm" && f.invoiceAmountRm === undefined && fallbackVal > 0) {
      f.invoiceAmountRm = fallbackVal;
    } else if (currentlyMissing === "staffBasicSalaryRm" && f.staffBasicSalaryRm === undefined && fallbackVal >= 400) {
      f.staffBasicSalaryRm = fallbackVal;
    } else if (currentlyMissing === "stampMonthlyRm" && f.stampMonthlyRm === undefined && fallbackVal > 0) {
      f.stampMonthlyRm = fallbackVal;
    } else if (currentlyMissing === "stampYears" && f.stampYears === undefined && fallbackVal >= 1 && fallbackVal <= 30) {
      f.stampYears = fallbackVal;
    } else if (currentlyMissing === "signedDaysAgo" && f.signedDaysAgo === undefined && fallbackVal >= 0) {
      f.signedDaysAgo = fallbackVal;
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
  const allowed = (n: number) => numsInText.has(n) || wordNumsInText.has(n);

  const numericKeys = new Set<keyof StaffCaseFacts>([
    "basicSalaryRm",
    "fixedAllowanceRm",
    "unpaidMonths",
    "noticeWeeks",
    "otHours",
    "otPaidRm",
    "lindungDeductedRm",
    "hourlyRateRm",
    "hoursThisMonth",
    "pendingPayoutRm",
    "daysSinceWorkCompleted",
    "contractPaymentDays",
    "suspensionDays",
    "averageDailyEarningsRm",
    "suspensionAlreadyPaidRm",
    "invoiceAmountRm",
    "staffBasicSalaryRm",
    "stampMonthlyRm",
    "stampYears",
    "signedDaysAgo",
    "duplicateCopies",
  ]);

  const out: Partial<StaffCaseFacts> = {};
  for (const [k, v] of Object.entries(candidate)) {
    if (numericKeys.has(k as keyof StaffCaseFacts)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && allowed(v)) {
        (out as Record<string, unknown>)[k] = v;
      }
    } else if (v !== undefined && v !== null) {
      (out as Record<string, unknown>)[k] = v;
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
        replyText: isEn
          ? "How many total hours did you work this month?"
          : "Berapa jumlah jam anda bekerja bulan ini?",
        quickChips: isEn
          ? ["40 hours", "60 hours", "80 hours", "100 hours"]
          : ["40 jam", "60 jam", "80 jam", "100 jam"],
      };

    case "bossSetsShifts":
      return {
        replyText: isEn
          ? "Does your boss set your shifts and tell you how to do the job (even if they call it 'freelance')?"
          : "Adakah majikan menetapkan jadual syif dan cara kerja anda (walaupun dipanggil 'freelance')?",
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
        replyText: isEn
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
          ? ["No written term (7-day default)", "Net 14 agreement", "Net 30 agreement"]
          : ["Tiada tarikh bertulis (had 7 hari)", "Perjanjian Net 14", "Perjanjian Net 30"],
      };

    case "smeFocus":
      return {
        replyText: isEn
          ? "As an SME / business owner, what would you like me to calculate?"
          : "Sebagai pemilik perniagaan PKS, apakah yang ingin anda semak?",
        quickChips: isEn
          ? [
              "Staff Payroll — foreign worker 2% EPF & PERKESO",
              "Shop / Office Lease Stamp Duty",
              "Employment Contract Stamp Duty (>RM3,000 check)",
            ]
          : [
              "Gaji Staf — KWSP 2% pekerja asing & PERKESO",
              "Duti Setem Perjanjian Sewa Kedai / Pejabat",
              "Duti Setem Kontrak Kerja (>RM3,000)",
            ],
      };

    case "staffCitizenship":
      return {
        replyText: isEn
          ? "Is the employee a Malaysian citizen (<60) or a documented foreign worker (2% EPF rule since Oct 2025)?"
          : "Adakah pekerja ini warganegara Malaysia (<60) atau pekerja asing sah (KWSP 2% wajib mulai Okt 2025)?",
        quickChips: isEn
          ? ["Foreign worker (2% EPF + Cat 1 PERKESO)", "Malaysian citizen (<60)"]
          : ["Pekerja asing (KWSP 2% + PERKESO Kat 1)", "Warganegara Malaysia (<60)"],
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
          : ["Rent RM1,800", "Rent RM3,000", "Rent RM4,500"],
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
    case "manualOrDriver":
      return isEn ? "Type your job title (e.g. technician, lorry driver, clerk)..." : "Taip jawatan anda (cth: juruteknik, pemandu, kerani)...";
    default:
      return isEn ? "Or type your own reply in detail here..." : "Atau taip jawapan anda sendiri di sini...";
  }
}

export function buildCollectedSummary(
  lang: StaffLang,
  category: StaffCategory,
  f: StaffCaseFacts
): StaffSummaryChip[] {
  const isEn = lang === "en";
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
  if (f.hourlyRateRm !== undefined) out.push({ label: isEn ? "Hourly Rate" : "Kadar Sejam", value: `${rmText(f.hourlyRateRm)}/h` });
  if (f.hoursThisMonth !== undefined) out.push({ label: isEn ? "Hours" : "Jam", value: `${f.hoursThisMonth}h` });
  if (f.unpaidMonths !== undefined) out.push({ label: isEn ? "Unpaid Months" : "Bulan Tertunggak", value: `${f.unpaidMonths}` });
  if (f.otHours !== undefined) out.push({ label: "OT", value: `${f.otHours}h (${f.otType === "ph" ? "3.0x" : f.otType === "rest" ? "2.0x" : "1.5x"})` });
  if (f.otPaidRm !== undefined) out.push({ label: isEn ? "OT Paid" : "OT Dibayar", value: rmText(f.otPaidRm) });
  if (f.pendingPayoutRm !== undefined) out.push({ label: isEn ? "Unpaid Payout" : "Bayaran Sangkut", value: rmText(f.pendingPayoutRm) });
  if (f.suspensionDays !== undefined) out.push({ label: isEn ? "Suspended" : "Digantung", value: `${f.suspensionDays}d` });
  if (f.invoiceAmountRm !== undefined) out.push({ label: isEn ? "Invoice" : "Invois", value: rmText(f.invoiceAmountRm) });
  if (f.staffBasicSalaryRm !== undefined) out.push({ label: isEn ? "Staff Salary" : "Gaji Staf", value: rmText(f.staffBasicSalaryRm) });
  if (f.stampMonthlyRm !== undefined) out.push({ label: isEn ? "Rent/Salary" : "Sewa/Gaji", value: rmText(f.stampMonthlyRm) });
  if (f.signedDaysAgo !== undefined) out.push({ label: isEn ? "Signed" : "Ditandatangan", value: `${f.signedDaysAgo}d` });
  return out;
}

function getJurisdictionMeta(category: StaffCategory, f: StaffCaseFacts) {
  if (category === "gig_rider" || (category === "freelancer" && f.hiredVia === "platform")) {
    return {
      agency: "JTKSM · e-Aduan Pekerja Gig",
      officialUrl: "https://eaduan-gig.mohr.gov.my/",
      mirrorPath: "/portals/kesuma",
      emailTo: "jtksm@mohr.gov.my",
      lawBookLabel: "Akta Pekerja Gig 872",
    };
  }
  if (category === "freelancer") {
    return {
      agency: "Mahkamah Majistret · Tuntutan Kecil (Aturan 93, Borang 198)",
      officialUrl: "https://www.kehakiman.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "",
      lawBookLabel: "Aturan 93 Borang 198",
    };
  }
  if (category === "sme") {
    if (f.smeFocus === "payroll") {
      return {
        agency: "KWSP (i-Akaun) & PERKESO (ASSIST Portal)",
        officialUrl: "https://www.kwsp.gov.my/",
        mirrorPath: "/portals/kwsp",
        emailTo: "",
        lawBookLabel: "KWSP & PERKESO 2026",
      };
    }
    return {
      agency: "LHDN · MyTax e-Duti Setem",
      officialUrl: "https://mytax.hasil.gov.my/",
      mirrorPath: "/portals/mytax",
      emailTo: "",
      lawBookLabel: "Akta Setem 1949",
    };
  }
  if (f.location === "sabah") {
    return {
      agency: "Jabatan Tenaga Kerja (JTK) Sabah",
      officialUrl: "https://jtksbh.mohr.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "jtksbh@mohr.gov.my",
      lawBookLabel: "Ordinan Buruh Sabah",
    };
  }
  if (f.location === "sarawak") {
    return {
      agency: "Jabatan Tenaga Kerja (JTK) Sarawak",
      officialUrl: "https://jtkswk.mohr.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "jtkswk@mohr.gov.my",
      lawBookLabel: "Ordinan Buruh Sarawak",
    };
  }
  return {
    agency: "Jabatan Tenaga Kerja Semenanjung Malaysia (JTKSM)",
    officialUrl: "https://www.workforworkers.com.my/",
    mirrorPath: "/portals/kesuma",
    emailTo: "jtksm@mohr.gov.my",
    lawBookLabel: "Akta Kerja 1955",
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
  const meta = getJurisdictionMeta(category, f);
  const party =
    f.counterpartyName?.trim() ||
    (category === "gig_rider"
      ? "[nama platform]"
      : category === "freelancer"
        ? "[nama klien]"
        : category === "sme"
          ? "[Nama Syarikat Anda]"
          : "[nama majikan]");

  const dateStr = now.toLocaleDateString("ms-MY", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const refLine = f.referenceIds?.length ? ` (No. Rujukan: ${f.referenceIds.join(", ")})` : "";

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

  if (category === "worker" && f.subIssue === "part_time_hourly") {
    const rate = f.hourlyRateRm ?? 6.5;
    const hrs = f.hoursThisMonth ?? 80;
    const pt = auditPartTimePay({
      hourlyRateRm: rate,
      hoursThisMonth: hrs,
      bossSetsShifts: f.bossSetsShifts ?? true,
      epfDeducted: false,
    });
    confirmedTotalRm = pt.shortfallRm;
    lineItems.push({
      label: `Kekurangan gaji sejam (${rmText(pt.minimumHourlyRm)} − ${rmText(rate)}) × ${hrs} jam`,
      amountRm: pt.shortfallRm,
    });
    subject = "Aduan Kadar Gaji Sejam di Bawah Kadar Minimum (Perintah Gaji Minimum 2024)";
    detailsParagraphs.push(
      `1. Saya bekerja dengan ${party} dan dibayar ${rmText(rate)} sejam bagi ${hrs} jam, sedangkan kadar minimum ialah ${rmText(pt.minimumHourlyRm)} sejam${refLine}.`,
      `2. Jumlah kekurangan yang terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`,
      ...(pt.likelyEmployee
        ? [`3. Oleh sebab majikan menetapkan syif dan cara kerja, caruman KWSP (~${rmText(round2(pt.paidRm * 0.13))} syer majikan) dan PERKESO perlu dibuat.`]
        : [])
    );
    provisions.push(
      "Perintah Gaji Minimum 2024 [P.U.(A) 376/2024]: kadar minimum RM8.72 sejam",
      ...(pt.likelyEmployee ? ["Akta Kerja 1955 & Akta KWSP 1991: pekerja di bawah arahan syif layak caruman statutori"] : [])
    );
    evidenceChecklist = isEn
      ? ["Bank-in / DuitNow receipts", "WhatsApp shift schedules from manager", "Offer message showing hourly rate"]
      : ["Resit bank masuk / DuitNow", "Mesej WhatsApp jadual syif kerja", "Mesej tawaran kerja kadar sejam"];
    lawText = isEn
      ? "Under Minimum Wages Order 2024, hourly workers must be paid at least RM8.72/hr — and if your boss sets your shifts, EPF & SOCSO apply too."
      : "Di bawah Perintah Gaji Minimum 2024, kadar minimum ialah RM8.72 sejam — dan jika bos menetapkan syif, caruman KWSP & PERKESO juga terpakai.";
    calcText = isEn
      ? `Shortfall ${rmText(pt.hourlyShortfallRm)}/hr × ${hrs} hours = ${rmText(confirmedTotalRm)} owed now.`
      : `Kekurangan ${rmText(pt.hourlyShortfallRm)}/jam × ${hrs} jam = ${rmText(confirmedTotalRm)} terhutang sekarang.`;
    politeStep1Message = isEn
      ? `Hi Boss, I noticed my pay for ${hrs} hours was calculated at ${rmText(rate)}/hr, below Malaysia's RM8.72/hr minimum rate (difference ${rmText(confirmedTotalRm)}). Could we adjust this in the next payout? Thank you.`
      : `Hai Bos, saya perasan bayaran bagi ${hrs} jam dikira pada ${rmText(rate)}/jam, di bawah kadar minimum RM8.72/jam (beza ${rmText(confirmedTotalRm)}). Boleh laraskan dalam bayaran seterusnya? Terima kasih.`;
  } else if (category === "worker" && f.subIssue === "unpaid_wages_termination") {
    const wage = f.basicSalaryRm ?? 2100;
    const months = f.unpaidMonths ?? 1;
    const unpaidRm = round2(wage * months);
    const noticeRm = f.terminatedWithoutNotice ? round2(wage) : 0;
    confirmedTotalRm = round2(unpaidRm + noticeRm);
    const actName = loc === "sabah" ? "Ordinan Buruh Sabah (Cap. 67)" : loc === "sarawak" ? "Ordinan Buruh Sarawak (Cap. 76)" : "Akta Kerja 1955";

    lineItems.push({ label: `Gaji tertunggak (${months} bulan × ${rmText(wage)})`, amountRm: unpaidRm });
    if (noticeRm > 0) lineItems.push({ label: "Bayaran ganti notis (4 minggu)", amountRm: noticeRm });

    subject = f.terminatedWithoutNotice ? "Gaji tidak dibayar dan penamatan kerja tanpa notis" : "Aduan Tunggakan Gaji Belum Dibayar oleh Majikan";
    detailsParagraphs.push(
      `1. Saya ingin membuat aduan terhadap ${party} mengenai gaji pokok ${rmText(wage)} sebulan selama ${months} bulan (${rmText(unpaidRm)}) yang belum dibayar ke akaun saya${refLine}.`
    );
    if (f.terminatedWithoutNotice) {
      detailsParagraphs.push(`2. Majikan juga mengarahkan saya berhenti kerja serta-merta tanpa notis bertulis atau bayaran ganti notis (${rmText(noticeRm)}).`);
      provisions.push(`${actName} (Seksyen 19): gaji wajib dibayar dalam 7 hari selepas tamat tempoh gaji`, `${actName} (Seksyen 12 & 13): penamatan tanpa notis memerlukan bayaran ganti notis`);
    } else {
      provisions.push(`${actName}: upah kerja wajib dibayar mengikut tempoh gaji tanpa kelewatan`);
    }
    detailsParagraphs.push(`${f.terminatedWithoutNotice ? "3" : "2"}. Jumlah keseluruhan yang masih terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`);

    evidenceChecklist = isEn
      ? ["WhatsApp/SMS termination instructions", "Bank transfer history & earlier payslips", "Shift roster or attendance proof"]
      : ["Mesej WhatsApp/SMS arahan berhenti kerja", "Penyata bank masuk gaji & slip gaji terdahulu", "Rekod kehadiran / jadual syif"];
    lawText = isEn
      ? `Checked ${actName}: unpaid salaries beyond 7 days and termination without notice both give you a clear statutory claim.`
      : `Semakan ${actName}: tunggakan gaji melebihi 7 hari dan penamatan tanpa notis kedua-duanya memberi hak tuntutan yang jelas.`;
    calcText = isEn
      ? `Unpaid salary (${rmText(unpaidRm)})${noticeRm > 0 ? ` + notice pay (${rmText(noticeRm)})` : ""} = ${rmText(confirmedTotalRm)} total.`
      : `Gaji tertunggak (${rmText(unpaidRm)})${noticeRm > 0 ? ` + ganti notis (${rmText(noticeRm)})` : ""} = ${rmText(confirmedTotalRm)} jumlah.`;
    politeStep1Message = isEn
      ? `Hi Boss / HR, I am following up respectfully on ${months} month(s) of unpaid wages (${rmText(unpaidRm)})${noticeRm > 0 ? ` and notice pay (${rmText(noticeRm)})` : ""}. Please confirm when ${rmText(confirmedTotalRm)} will be credited to my account. Thank you.`
      : `Hai Bos / HR, saya bertanya secara baik mengenai tunggakan gaji ${months} bulan (${rmText(unpaidRm)})${noticeRm > 0 ? ` serta ganti notis (${rmText(noticeRm)})` : ""}. Boleh maklumkan bila ${rmText(confirmedTotalRm)} akan dimasukkan ke akaun saya? Terima kasih.`;
  } else if (category === "worker") {
    // Detailed unpaid_ot_minwage using auditEmployeePayroll + exact otPaidRm & LINDUNG 24 Jam
    const basic = f.basicSalaryRm ?? 1700;
    const hrs = f.otHours ?? 0;
    const otType = f.otType ?? "normal";
    const mult = otType === "ph" ? 3.0 : otType === "rest" ? 2.0 : 1.5;
    const paidOt = f.otPaidRm ?? 0;
    const floor = Math.max(basic, STATUTORY_CONSTANTS_2026.minimumWageRm);
    const coveredByEa = basic <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm || f.manualOrDriver === true;
    const actName = loc === "sabah" ? "Ordinan Buruh Sabah (Cap. 67)" : loc === "sarawak" ? "Ordinan Buruh Sarawak (Cap. 76)" : "Akta Kerja 1955 (Akta 265)";

    const audit = auditEmployeePayroll({
      id: "staff-detail",
      name: "Pengadu",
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

    if (coveredByEa) {
      if (minWageShortfall > 0) lineItems.push({ label: `Kekurangan gaji minimum (${rmText(1700)} − ${rmText(basic)})`, amountRm: minWageShortfall });
      if (otShortfall > 0) lineItems.push({ label: `Kekurangan OT ${hrs} jam (${mult}× = ${rmText(expectedOt)}, dibayar ${rmText(paidOt)})`, amountRm: otShortfall });
      if (lindungRefund > 0) lineItems.push({ label: "Potongan LINDUNG 24 Jam selepas tarik diri", amountRm: lindungRefund });
      confirmedTotalRm = round2(minWageShortfall + otShortfall + lindungRefund);
    } else {
      confirmedTotalRm = 0;
      conditionalTotalRm = otShortfall;
      lineItems.push({ label: `Rujukan kontrak OT (${hrs} jam × ${mult}× − dibayar ${rmText(paidOt)})`, amountRm: otShortfall, conditional: true });
    }

    subject = !coveredByEa
      ? "Permohonan Semakan Polisi Syarikat Bagi Bayaran Kerja Lebih Masa"
      : minWageShortfall > 0
        ? "Aduan Tunggakan Gaji Minimum dan Kerja Lebih Masa (OT)"
        : "Aduan Tunggakan Bayaran Kerja Lebih Masa (OT)";

    if (coveredByEa) {
      detailsParagraphs.push(
        `1. Saya bekerja dengan ${party} dengan gaji pokok ${rmText(basic)} sebulan, melaksanakan ${hrs} jam OT (${mult}×), dan hanya menerima ${rmText(paidOt)} bagi bayaran OT${refLine}.`,
        `2. Mengikut kadar asas ${rmText(round2(hrp))}/jam, bayaran OT sepatutnya ialah ${rmText(expectedOt)} (kekurangan ${rmText(otShortfall)})${minWageShortfall > 0 ? `, ditambah kekurangan gaji pokok minimum ${rmText(minWageShortfall)}` : ""}${lindungRefund > 0 ? `, serta pemulangan potongan LINDUNG 24 Jam ${rmText(lindungRefund)}` : ""}.`,
        `3. Jumlah keseluruhan yang dianggarkan masih terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`
      );
      if (basic > 4000 && f.manualOrDriver) {
        provisions.push(`${actName}, Jadual Pertama perenggan 2: pekerja manual atau pemandu layak OT walaupun gaji >RM4,000`);
      } else {
        provisions.push(`${actName}, Seksyen 60A / 60I: kadar OT 1.5× (hari biasa), 2.0× (hari rehat), 3.0× (cuti umum)`);
      }
      if (minWageShortfall > 0 || audit.findings.some((x) => x.code === "MIN_WAGE_BELOW_1700")) {
        provisions.push("Perintah Gaji Minimum 2024 [P.U.(A) 376/2024]: gaji pokok minimum RM1,700.00 sebulan");
      }
      if (lindungRefund > 0) provisions.push("PERKESO LINDUNG 24 Jam (SKBBK): tiada potongan selepas perakuan tarik diri");
      if (f.epfNotDeducted) provisions.push("Akta KWSP 1991 (Akta 452): caruman majikan & pekerja wajib dibuat");
    } else {
      detailsParagraphs.push(
        `1. Gaji pokok saya melebihi RM4,000 (${rmText(basic)}) bagi peranan pejabat bukan manual.`,
        `2. Kelayakan OT statutori Akta Kerja 1955 tidak terpakai secara automatik; sila rujuk kontrak kerja untuk bayaran OT atau cuti ganti (TOIL).`
      );
      provisions.push(`${actName}, Jadual Pertama: semak terma OT dalam kontrak pekerjaan`);
    }

    evidenceChecklist = isEn
      ? ["Payslip screenshot showing basic pay, OT paid, and deductions", "WhatsApp roster or supervisor OT approval", ...(f.lindungOptedOut ? ["Signed LINDUNG 24 Jam opt-out confirmation"] : [])]
      : ["Tangkap layar slip gaji (gaji pokok, bayaran OT & potongan)", "Mesej WhatsApp jadual kerja / kelulusan OT", ...(f.lindungOptedOut ? ["Salinan pengesahan tarik diri LINDUNG 24 Jam"] : [])];

    lawText = !coveredByEa
      ? (isEn ? "Above RM4,000 in an office role, statutory Act 265 OT doesn't apply automatically — I drafted a contract review check instead." : "Melebihi RM4,000 bagi kerja pejabat, OT statutori Akta 265 tidak terpakai automatik — saya sediakan draf semakan kontrak.")
      : (isEn ? `Checked ${meta.lawBookLabel}: using RM${fmtMoney(floor)} base (${rmText(round2(hrp))}/hr), subtracted the ${rmText(paidOt)} you already received.` : `Semakan ${meta.lawBookLabel}: guna asas RM${fmtMoney(floor)} (${rmText(round2(hrp))}/jam), ditolak ${rmText(paidOt)} yang sudah dibayar.`);
    calcText = !coveredByEa
      ? (isEn ? `Contract reference shortfall: ${rmText(otShortfall)}.` : `Nilai rujukan kontrak: ${rmText(otShortfall)}.`)
      : (isEn ? `OT shortfall ${rmText(otShortfall)}${minWageShortfall > 0 ? ` + min wage ${rmText(minWageShortfall)}` : ""}${lindungRefund > 0 ? ` + LINDUNG ${rmText(lindungRefund)}` : ""} = ${rmText(confirmedTotalRm)} owed now.` : `Baki OT ${rmText(otShortfall)}${minWageShortfall > 0 ? ` + gaji min ${rmText(minWageShortfall)}` : ""}${lindungRefund > 0 ? ` + LINDUNG ${rmText(lindungRefund)}` : ""} = ${rmText(confirmedTotalRm)} terhutang.`);
    politeStep1Message = !coveredByEa
      ? (isEn ? `Hi HR / Manager, I'd like to check our company policy or TOIL arrangement for the ${hrs} extra hours worked. Thank you!` : `Hai HR / Pengurus, saya ingin semak polisi syarikat atau cuti ganti (TOIL) bagi ${hrs} jam kerja tambahan saya. Terima kasih!`)
      : (isEn ? `Hi Boss / HR, I checked my payslip — after counting the ${rmText(paidOt)} paid, there is still ${rmText(confirmedTotalRm)} owed for my ${hrs}h OT${minWageShortfall > 0 ? " and RM1,700 basic floor" : ""}${lindungRefund > 0 ? " + LINDUNG opt-out refund" : ""}. Could we adjust this in the next payout? Thank you!` : `Hai Bos / HR, selepas kira bayaran OT ${rmText(paidOt)} yang diterima, masih ada baki ${rmText(confirmedTotalRm)} bagi ${hrs} jam OT${minWageShortfall > 0 ? " dan gaji asas RM1,700" : ""}${lindungRefund > 0 ? " + LINDUNG 24 Jam" : ""}. Boleh laraskan pada gaji seterusnya? Terima kasih!`);
  } else if (category === "gig_rider") {
    const payout = f.pendingPayoutRm ?? 0;
    const daysSince = f.daysSinceWorkCompleted ?? 0;
    const suspDays = f.suspensionDays ?? 0;
    const avgDaily = f.averageDailyEarningsRm ?? 0;
    const paidSusp = f.suspensionAlreadyPaidRm ?? 0;

    const gig = auditGigCase({
      workerName: "Pengadu",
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

    const payoutDue = gig.isPayoutOverdue ? round2(payout) : 0;
    const suspDue = suspDays > 0 ? gig.backPayShortfallRm : 0;
    if (f.inquiryOutcome === "no_fault") {
      confirmedTotalRm = round2(payoutDue + suspDue);
      conditionalTotalRm = 0;
    } else {
      confirmedTotalRm = payoutDue;
      conditionalTotalRm = suspDue;
    }

    if (payoutDue > 0) lineItems.push({ label: `Bayaran penghantaran tertunggak (${gig.daysOverdue} hari lewat)`, amountRm: payoutDue });
    if (suspDue > 0) {
      lineItems.push({
        label: `Bayaran penggantungan ${suspDays} hari (50% × ${rmText(avgDaily)}${paidSusp > 0 ? ` − ${rmText(paidSusp)}` : ""})`,
        amountRm: suspDue,
        conditional: f.inquiryOutcome !== "no_fault",
      });
    }

    subject = "Aduan Bayaran Pendapatan dan Penggantungan Akaun di Bawah Akta Pekerja Gig 2025 (Akta 872)";
    detailsParagraphs.push(
      ...(payoutDue > 0 ? [`1. Bayaran selesai berjumlah ${rmText(payoutDue)} di bawah akaun rider saya dengan ${party} telah lewat ${gig.daysOverdue} hari melebihi had 7 hari.${refLine}`] : [`1. Aduan berkaitan status penggantungan akaun rider saya dengan ${party}${refLine}.`]),
      ...(suspDue > 0 ? [`2. Akaun saya digantung ${suspDays} hari. Mengikut Seksyen 14 Akta 872, 50% purata pendapatan harian berjumlah ${rmText(suspDue)} ${f.inquiryOutcome === "no_fault" ? "perlu dibayar kerana tiada kesalahan ditemui" : "diasingkan sementara menunggu keputusan bertulis siasatan"}.`] : []),
      `3. Jumlah disahkan terhutang ke akaun saya sekarang ialah ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? ` (dan sehingga ${rmText(conditionalTotalRm)} mungkin kemudian)` : ""}.`
    );
    provisions.push("Akta Pekerja Gig 2025 (Akta 872), Seksyen 11 (had bayaran 7 hari) & Seksyen 14 (siasatan 14 hari + 50% bayaran harian)");
    evidenceChecklist = isEn
      ? ["Screenshots of completed trip IDs & earnings", "App suspension notice & support tickets", "Bank / e-wallet payout history"]
      : ["Tangkap layar ID tugasan selesai & baki dompet", "Notis penggantungan akaun & tiket sokongan", "Sejarah bayaran masuk bank / e-dompet"];
    lawText = isEn
      ? "Under Act 872, overdue payouts (>7 days) are confirmed owed now, while suspension pay (50%/day) stays separate unless the platform already cleared you."
      : "Di bawah Akta 872, bayaran lewat (>7 hari) disahkan terhutang sekarang, manakala wang penggantungan (50%/hari) diasingkan kecuali tiada kesalahan disahkan.";
    calcText = isEn
      ? `Confirmed owed now: ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? `. Possible later: ${rmText(conditionalTotalRm)} kept separate` : ""}.`
      : `Disahkan sekarang: ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? `. Mungkin kemudian: ${rmText(conditionalTotalRm)} diasingkan` : ""}.`;
    politeStep1Message = isEn
      ? `Hi ${party} Support, could you release my overdue delivery payout of ${rmText(payoutDue)}${suspDays > 0 ? ` and send a written inquiry update for my ${suspDays}-day suspension` : ""}? Thank you.`
      : `Hai Sokongan ${party}, boleh lepaskan bayaran tertunggak saya sebanyak ${rmText(payoutDue)}${suspDays > 0 ? ` serta kemas kini bertulis bagi penggantungan ${suspDays} hari` : ""}? Terima kasih.`;
  } else if (category === "freelancer") {
    const inv = f.invoiceAmountRm ?? 0;
    const daysDone = f.daysSinceWorkCompleted ?? 0;
    const term = f.contractPaymentDays ?? (f.hasPaymentTerm ? 30 : 7);
    const isNotDueYet = daysDone <= term;
    confirmedTotalRm = isNotDueYet ? 0 : round2(inv);

    lineItems.push({
      label: isNotDueYet ? `Invois ${rmText(inv)} (Belum lewat — tempoh ${term} hari, hari ke-${daysDone})` : `Invois tertunggak (${daysDone} hari sejak serahan)`,
      amountRm: confirmedTotalRm,
    });

    if (f.hiredVia === "platform") {
      subject = isNotDueYet ? "Semakan Jadual Pembayaran Platform Gig" : "Aduan Bayaran Tertunggak Platform Gig (Akta 872)";
      provisions.push("Akta Pekerja Gig 2025 (Akta 872), Seksyen 11: bayaran platform dalam tempoh dipersetujui / 7 hari");
    } else {
      subject = isNotDueYet ? "Peringatan Mesra Jadual Pembayaran Invois" : "Tuntutan Invois Perkhidmatan Tertunggak (Tuntutan Kecil Aturan 93)";
      provisions.push(confirmedTotalRm <= 5000 ? "Kaedah-Kaedah Mahkamah 2012, Aturan 93 (Borang 198): Tuntutan Kecil di Mahkamah Majistret sehingga RM5,000 tanpa peguam" : "Tuntutan sivil / surat tuntutan bertulis (>RM5,000)");
    }

    detailsParagraphs.push(
      isNotDueYet
        ? `1. Invois berjumlah ${rmText(inv)} bagi ${party} belum melebihi tempoh bayaran ${term} hari (baki ${Math.max(0, term - daysDone)} hari lagi). Jumlah tertunggak hari ini ialah RM0.00.`
        : `1. Kerja bagi ${party} bernilai ${rmText(inv)} telah siap ${daysDone} hari lalu dan masih belum dibayar ke akaun saya${refLine}.`
    );
    evidenceChecklist = isEn
      ? ["Issued invoice & quotation WhatsApp/email", "Delivery handover proof", "Written payment reminder"]
      : ["Salinan invois & perbualan sebut harga", "Bukti serahan kerja siap", "Peringatan bayaran bertulis"];
    lawText = isEn
      ? (isNotDueYet ? `Day ${daysDone} of Net ${term} means it's not overdue yet (RM0.00).` : f.hiredVia === "platform" ? "Platform work falls under Act 872." : "Direct client invoices use Small Claims (Order 93 Form 198 <= RM5,000), not Act 872.")
      : (isNotDueYet ? `Hari ke-${daysDone} daripada Net ${term} bermaksud belum lewat (RM0.00).` : f.hiredVia === "platform" ? "Kerja melalui platform di bawah Akta 872." : "Invois klien terus guna Tuntutan Kecil (Aturan 93 Borang 198 <= RM5,000), bukan Akta 872.");
    calcText = isEn ? `Confirmed overdue today: ${rmText(confirmedTotalRm)}.` : `Disahkan tertunggak hari ini: ${rmText(confirmedTotalRm)}.`;
    politeStep1Message = isNotDueYet
      ? (isEn ? `Hi ${party}, friendly check-in on invoice (${rmText(inv)}) delivered ${daysDone} days ago — confirming everything is on track for the Net ${term} due date. Thank you!` : `Hai ${party}, semakan mesra bagi invois (${rmText(inv)}) yang siap ${daysDone} hari lalu — ingin sahkan jadual bayaran Net ${term} berjalan lancar. Terima kasih!`)
      : (isEn ? `Hi ${party}, gentle reminder regarding my overdue invoice of ${rmText(inv)} (${daysDone} days since delivery). Could you update when payment will be made? Thank you.` : `Hai ${party}, peringatan mesra bagi invois tertunggak ${rmText(inv)} (${daysDone} hari sejak serahan). Mohon maklumkan tarikh bayaran. Terima kasih.`);
  } else {
    // Category 4: SME / Business Owner (uses real Payroll & StampDuty engines!)
    if (f.smeFocus === "payroll") {
      const sal = f.staffBasicSalaryRm ?? 1751;
      const isForeign = f.staffCitizenship !== "local";
      const audit = auditEmployeePayroll({
        id: "sme-staff",
        name: "Staf",
        citizenship: isForeign ? "foreign" : "citizen",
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
      const eeTotal = round2(audit.expected.epfEmployeeRm + audit.expected.socsoEmployeeRm + audit.expected.eisEmployeeRm);
      const erTotal = round2(audit.expected.epfEmployerRm + audit.expected.socsoEmployerRm + audit.expected.eisEmployerRm);
      confirmedTotalRm = round2(eeTotal + erTotal);

      lineItems.push(
        { label: `KWSP Pekerja (${isForeign ? "2% wajib pekerja asing" : "11%"})`, amountRm: audit.expected.epfEmployeeRm },
        { label: `KWSP Majikan (${isForeign ? "2% wajib pekerja asing" : "13%/12%"})`, amountRm: audit.expected.epfEmployerRm },
        { label: "PERKESO Kategori 1 (Pekerja + Majikan)", amountRm: round2(audit.expected.socsoEmployeeRm + audit.expected.socsoEmployerRm) }
      );
      if (!isForeign) {
        lineItems.push({ label: "SIP / EIS (Pekerja + Majikan)", amountRm: round2(audit.expected.eisEmployeeRm + audit.expected.eisEmployerRm) });
      }

      subject = isForeign
        ? `Senarai Semak Caruman Pekerja Asing (KWSP 2% & PERKESO Kat 1) — Gaji ${rmText(sal)}`
        : `Senarai Semak Caruman Staf Tempatan (KWSP, PERKESO & SIP) — Gaji ${rmText(sal)}`;
      detailsParagraphs.push(
        `1. Bagi pekerja bergaji ${rmText(sal)} sebulan (${isForeign ? "pekerja asing sah" : "warganegara Malaysia <60 tahun"}), jumlah caruman bulanan ialah ${rmText(confirmedTotalRm)} (Pekerja: ${rmText(eeTotal)}, Majikan: ${rmText(erTotal)}).`,
        `2. Potongan pekerja ialah KWSP ${rmText(audit.expected.epfEmployeeRm)} + PERKESO ${rmText(audit.expected.socsoEmployeeRm)}${!isForeign ? ` + SIP ${rmText(audit.expected.eisEmployeeRm)}` : ""}.`
      );
      provisions.push(
        isForeign ? "Akta KWSP 1991 (Pindaan 2025, Bahagian F): caruman wajib 2% pekerja + 2% majikan berkuat kuasa Okt 2025" : "Akta KWSP 1991 Jadual Ketiga & Akta PERKESO 1969",
        "Perintah Gaji Minimum 2024: gaji asas mestilah sekurang-kurangnya RM1,700.00 sebulan"
      );
      evidenceChecklist = isEn
        ? ["KWSP i-Akaun monthly submission receipt", "PERKESO ASSIST schedule confirmation", "Signed itemized payslip"]
        : ["Resit caruman bulanan i-Akaun KWSP", "Jadual caruman PERKESO ASSIST", "Slip gaji terperinci yang disahkan"];
      lawText = isEn
        ? (isForeign ? "Since Oct 2025, documented foreign workers require 2% employee + 2% employer EPF plus Category 1 PERKESO." : "Malaysian staff <60 follow EPF Third Schedule + PERKESO Cat 1 + EIS contributions.")
        : (isForeign ? "Mulai Okt 2025, pekerja asing sah wajib mencarum KWSP 2% + 2% serta PERKESO Kategori 1." : "Pekerja tempatan <60 mengikut caruman Jadual Ketiga KWSP + PERKESO Kat 1 + SIP.");
      calcText = isEn
        ? `Monthly statutory total for ${rmText(sal)} wage: Employee ${rmText(eeTotal)} + Employer ${rmText(erTotal)} = ${rmText(confirmedTotalRm)}.`
        : `Jumlah caruman bulanan gaji ${rmText(sal)}: Pekerja ${rmText(eeTotal)} + Majikan ${rmText(erTotal)} = ${rmText(confirmedTotalRm)}.`;
      politeStep1Message = isEn
        ? `Payroll memo: For our ${isForeign ? "foreign" : "local"} staff at ${rmText(sal)}, ensure EPF (${rmText(audit.expected.epfEmployeeRm)} EE / ${rmText(audit.expected.epfEmployerRm)} ER) and PERKESO (${rmText(audit.expected.socsoEmployeeRm)} EE / ${rmText(audit.expected.socsoEmployerRm)} ER) are submitted via i-Akaun & ASSIST before the 15th.`
        : `Memo gaji: Bagi staf ${isForeign ? "warga asing" : "tempatan"} bergaji ${rmText(sal)}, pastikan caruman KWSP (${rmText(audit.expected.epfEmployeeRm)} pekerja / ${rmText(audit.expected.epfEmployerRm)} majikan) dan PERKESO (${rmText(audit.expected.socsoEmployeeRm)} pekerja / ${rmText(audit.expected.socsoEmployerRm)} majikan) dihantar sebelum 15hb.`;
    } else {
      // SME Stamp Duty (lease or employment contract) via real calculateStampDuty2026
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
      lineItems.push({ label: isLease ? `Duti setem prinsipal (${years} tahun @ ${rmText(monthlyRm)}/bln)` : "Duti setem kontrak kerja (Butiran 4)", amountRm: stamp.principalDutyRm });
      if (stamp.duplicateDutyRm > 0) lineItems.push({ label: "Salinan kedua (Butiran 34)", amountRm: stamp.duplicateDutyRm });
      if (stamp.latePenaltyRm > 0) lineItems.push({ label: `Penalti lewat setem s.47A (ditandatangan ${daysAgo} hari lalu)`, amountRm: stamp.latePenaltyRm });

      subject = stamp.isExempt
        ? "Pengesahan Pengecualian Duti Setem Kontrak Kerja (<=RM3,000)"
        : isLease
          ? "Pengiraan Duti Setem Perjanjian Sewa Premis & Penalti s.47A"
          : "Pengiraan Duti Setem Kontrak Pekerjaan (MyTax e-Duti Setem)";

      detailsParagraphs.push(
        stamp.isExempt
          ? `1. ${stamp.exemptionReasonBm} Jumlah duti setem ialah RM0.00.`
          : `1. Bagi dokumen bernilai ${rmText(monthlyRm)} sebulan (${isLease ? `${years} tahun sewa` : "kontrak kerja >RM3,000"}), duti setem termasuk salinan ialah ${rmText(stamp.totalStampDutyRm)}.`,
        ...(stamp.latePenaltyRm > 0
          ? [`2. Kerana dokumen ditandatangani ${daysAgo} hari lalu (melebihi tempoh 30 hari di bawah s.47A dan bukan instrumen PKPS 2023–2025), anggaran penalti lewat ialah ${rmText(stamp.latePenaltyRm)}. Jumlah keseluruhan: ${rmText(confirmedTotalRm)}.`]
          : [`2. Penyeteman dalam tempoh 30 hari melalui MyTax e-Duti Setem mengelakkan penalti s.47A.`])
      );
      provisions.push(
        isLease ? "Akta Setem 1949, Jadual Pertama Butiran 49(a) & Butiran 34" : "Akta Setem 1949, Jadual Pertama Butiran 4 (2026)",
        ...(stamp.isPast30DayWindow ? ["Akta Setem 1949, Seksyen 47A: penalti penyeteman lewat selepas 30 hari (dokumen 2026 tidak layak PKPS 2023–2025)"] : [])
      );
      evidenceChecklist = isEn
        ? ["Signed tenancy agreement or employment contract PDF", "Execution / signing date page", "MyTax e-Duti Setem payment receipt"]
        : ["Salinan PDF perjanjian sewa / kontrak kerja bertandatangan", "Muka surat tarikh tandatangan", "Resit bayaran MyTax e-Duti Setem"];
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

  const report: StaffReportData = {
    title:
      category === "sme"
        ? (isEn ? "SME COMPLIANCE & STAMPING BRIEF" : "RINGKASAN PEMATUHAN & SETEM PKS")
        : category === "freelancer"
          ? "RINGKASAN TUNTUTAN INVOIS"
          : "LAPORAN ADUAN PEKERJA",
    agency: meta.agency,
    officialUrl: meta.officialUrl,
    mirrorPath: meta.mirrorPath,
    emailTo: meta.emailTo,
    dateStr,
    complainantPlaceholder: category === "sme" ? "[Nama Pemilik / Pengurus]" : "[Nama Penuh seperti dalam MyKad]",
    counterparty: party,
    subject,
    detailsParagraphs,
    provisions,
    lawBookLabel: meta.lawBookLabel,
    lineItems,
    confirmedTotalRm,
    conditionalTotalRm,
    declaration: "Saya mengesahkan bahawa segala maklumat di atas adalah benar mengikut pengetahuan saya.",
    evidenceChecklist,
    politeStep1Message,
    amountsUsedRm: [...new Set([confirmedTotalRm, conditionalTotalRm, ...lineItems.map((i) => i.amountRm)].filter((x) => x > 0))],
  };

  const checkingText = isEn
    ? "Thank you for confirming all those details. Let me check the exact Malaysian laws now."
    : "Terima kasih kerana mengesahkan semua butiran itu. Saya semak undang-undang Malaysia yang tepat sekarang.";
  const writingText = isEn
    ? "I'm preparing your detailed report and a polite Step-1 message on the right."
    : "Saya sedang menyediakan laporan terperinci dan draf mesej sopan Langkah 1 di sebelah kanan.";
  const doneText = isEn
    ? "Your detailed report is ready on the right. Tap any line to edit it, then choose Gmail, Portal, or Step-1 WhatsApp."
    : "Laporan terperinci anda sudah siap di sebelah kanan. Tekan mana-mana baris untuk sunting, kemudian pilih Gmail, Portal, atau WhatsApp Langkah 1.";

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
  const negativeFlag = hasNegativeNumber(rawInput);

  const detected = classifyStaffCategory(rawInput, req.category, req.facts);
  const category: StaffCategory =
    req.categoryOverride && req.categoryOverride !== "unclassified"
      ? req.categoryOverride
      : detected.category;
  const confirmed =
    detected.confirmed ||
    Boolean(req.facts?.categoryConfirmed) ||
    (req.categoryOverride !== undefined && req.categoryOverride !== "unclassified");
  const subHint = req.subIssueOverride ?? detected.subIssue;

  const facts = extractStaffFacts(rawInput, category, confirmed, subHint, req.facts);
  const collectedSummary = buildCollectedSummary(lang, category, facts);
  const progress = computeProgress(category, facts);
  const missing = getMissingField(category, facts);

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
      ...(negativeFlag ? { inputWarning: NEGATIVE_WARNING[lang] } : {}),
      replyText: q.replyText,
      quickChips: q.quickChips,
      inputPlaceholder: buildPlaceholderForMissing(lang, missing),
      disclaimer: DISCLAIMER[lang],
    };
  }

  const resolved = buildReportData(lang, category, facts, now);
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
    ...(negativeFlag ? { inputWarning: NEGATIVE_WARNING[lang] } : {}),
    replyText: resolved.replyText,
    quickChips: [],
    inputPlaceholder:
      lang === "en"
        ? "Type to update any figure or add employer/company name..."
        : "Taip untuk kemas kini angka atau tambah nama majikan/syarikat...",
    narration: resolved.narration,
    report: resolved.report,
    disclaimer: DISCLAIMER[lang],
  };
}

export { checkAmountsPreserved };
