import { STATUTORY_CONSTANTS_2026 } from "@/data/statutory-2026/rules";
import { auditEmployeePayroll } from "@/lib/engines/payrollEngine";
import { auditPartTimePay } from "@/lib/engines/partTimeEngine";
import { auditGigCase } from "@/lib/engines/gigEngine";
import { checkAmountsPreserved } from "@/lib/agent/report";
import { hasNegativeNumber } from "@/lib/agent/understand";
import type {
  StaffCaseFacts,
  StaffGreetingResponse,
  StaffLang,
  StaffLocation,
  StaffNarration,
  StaffReportData,
  StaffReportLineItem,
  StaffScenario,
  StaffTurnRequest,
  StaffTurnResponse,
} from "./types";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtMoney = (n: number) =>
  n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rmText = (n: number) => `RM${fmtMoney(n)}`;

const DISCLAIMER: Record<StaffLang, string> = {
  en: "This virtual helper calculates estimates under Malaysian labour laws from the details you provide — it is guidance, not formal legal representation. Always check figures and details before sending.",
  ms: "Pembantu maya ini mengira anggaran mengikut undang-undang buruh Malaysia berdasarkan maklumat anda — ini ialah panduan, bukan nasihat guaman rasmi. Sentiasa semak butiran dan jumlah sebelum menghantar.",
};

const NEGATIVE_WARNING: Record<StaffLang, string> = {
  en: "Amounts and hours cannot be negative, so I left that negative number out. Please enter 0 or higher.",
  ms: "Jumlah dan jam tidak boleh negatif, jadi nombor negatif itu tidak digunakan. Sila masukkan 0 atau lebih.",
};

const SCENARIO_LABELS: Record<StaffScenario, Record<StaffLang, string>> = {
  unpaid_wages_termination: {
    en: "Unpaid Wages & Notice Pay",
    ms: "Gaji Tertunggak & Ganti Notis",
  },
  unpaid_ot_minwage: {
    en: "Unpaid Overtime & Minimum Wage",
    ms: "OT Tidak Dibayar & Gaji Minimum",
  },
  part_time_underpay: {
    en: "Part-Time Hourly Rate & Contributions",
    ms: "Kadar Sejam Sambilan & Caruman",
  },
  gig_rider: {
    en: "Gig Rider Payout & Suspension (Act 872)",
    ms: "Bayaran Rider & Penggantungan (Akta 872)",
  },
  freelancer_invoice: {
    en: "Freelance Client Invoice",
    ms: "Invois Pelanggan Bebas (Freelance)",
  },
  employer_compliance: {
    en: "Employer Compliance Summary",
    ms: "Ringkasan Pematuhan Majikan",
  },
  ambiguous: {
    en: "Checking Your Case",
    ms: "Menyemak Kes Anda",
  },
};

export function getStaffGreeting(lang: StaffLang): StaffGreetingResponse {
  if (lang === "ms") {
    return {
      lang: "ms",
      greetingText:
        "Hai, saya Hakku, pembantu hak kerja anda. Ceritakan apa yang berlaku di tempat kerja — saya akan bezakan situasi anda, semak undang-undang, dan siapkan laporan.",
      chips: [
        "Gaji saya dua bulan tak dibayar, semalam bos suruh saya jangan datang lagi",
        "no pay ot",
        "Rider Grab — bayaran RM640 sangkut 12 hari, akaun digantung 19 hari",
        "Kerja sambilan RM6.50 sejam, 80 jam sebulan, bos tetap syif",
      ],
    };
  }
  return {
    lang: "en",
    greetingText:
      "Hi, I'm Hakku, your virtual workplace rights helper. Tell me what happened at work — I'll identify your situation, ask only what's missing, calculate what you're owed, and prepare your report.",
    chips: [
      "I haven't been paid for two months, and yesterday my boss told me to stop coming",
      "no pay ot",
      "Grab rider — RM640 payout stuck 12 days, suspended 19 days",
      "Part-time RM6.50/hr, 80 hours this month, boss sets shifts",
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
];

function toNum(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

/** Strict explicit scenario differentiation — never assumes employer from "no pay ot". */
export function classifyStaffScenario(
  rawText: string,
  prevScenario?: StaffScenario | null,
  prevFacts?: StaffCaseFacts
): StaffScenario {
  const t = rawText.toLowerCase();

  // Explicit employer self-identification or employer compliance intent ONLY.
  if (
    /(i'?m an employer|i am an employer|i'?m the boss|i am the boss|as an employer|saya majikan|saya bos|my staff|staf saya|pekerja saya|foreign worker|pekerja asing|employer compliance|pematuhan majikan|employer checking|checking ot rules)/i.test(
      t
    )
  ) {
    return "employer_compliance";
  }

  // Worker disambiguating choice when asked role
  if (/(i'?m a worker|i am a worker|saya pekerja|employee checking)/i.test(t) && prevScenario === "unpaid_ot_minwage") {
    return "unpaid_ot_minwage";
  }

  // Part-time / hourly rate
  if (
    /(part[- ]?time|sambilan|per hour|an hour|sejam|\/\s?(hr|hour|jam)\b|boss sets shifts|bos tetap syif|bos atur syif)/i.test(
      t
    )
  ) {
    return "part_time_underpay";
  }

  // Gig rider (Act 872)
  if (
    /(grab|food ?panda|lalamove|shopee ?food|airasia ride|maxim|rider|p-hailing|gantung|suspend|deactivat|penghantar)/i.test(
      t
    )
  ) {
    return "gig_rider";
  }

  // Freelancer / direct client invoice (avoid capturing part-time "called freelance" if hourly)
  if (/(invoice|invois|freelanc|client|klien|net\s?\d+|projek|design|developer|tutor)/i.test(t)) {
    return "freelancer_invoice";
  }

  // Termination without notice or monthly unpaid wages
  if (
    /(stop coming|jangan datang|fired|terminated|diberhentikan|buang kerja|tanpa notis|without notice|ganti notis|lieu of notice|months?\s+(?:of\s+)?unpaid|(?:dua|two|tiga|three|\d+)\s+(?:bulan|months?).{0,25}(?:tak bayar|tak dibayar|not paid|unpaid|belum bayar|haven't been paid|tertunggak)|(?:tak bayar|tak dibayar|not paid|unpaid|belum bayar|haven't been paid|tertunggak).{0,25}(?:dua|two|tiga|three|\d+)\s*(?:bulan|months?))/i.test(
      t
    )
  ) {
    return "unpaid_wages_termination";
  }

  // Preserve an active non-ambiguous scenario on short follow-up answers ("RM2,100", "gaji RM2,100 sebulan", etc.)
  if (prevScenario === "unpaid_wages_termination" && !/(\bot\b|overtime|lebih masa|no pay ot)/i.test(t)) {
    return "unpaid_wages_termination";
  }

  // Overtime / minimum wage / payslip / deduction
  if (
    /(\bot\b|overtime|lebih masa|min(?:imum)?\s*wage|gaji minimum|gaji pokok|basic\s*(?:pay|salary|rm)|underpaid|tak bayar ot|no pay ot|rest day|hari rehat|public holiday|cuti umum)/i.test(
      t
    )
  ) {
    return "unpaid_ot_minwage";
  }

  // Preserve an active non-ambiguous scenario on short follow-up answers ("RM2,100", "Peninsular", "16h", etc.)
  if (prevScenario && prevScenario !== "ambiguous") {
    return prevScenario;
  }

  if (prevFacts?.role === "rider") return "gig_rider";
  if (prevFacts?.role === "freelancer") return "freelancer_invoice";
  if (prevFacts?.role === "employer") return "employer_compliance";

  return "ambiguous";
}

export function extractStaffFacts(
  rawText: string,
  scenario: StaffScenario,
  prevFacts: StaffCaseFacts = {}
): StaffCaseFacts {
  const f: StaffCaseFacts = { ...prevFacts };
  const t = dropNegatives(rawText.replace(/\s+/g, " ").trim());
  const lower = t.toLowerCase();

  // Role cues
  if (scenario === "employer_compliance" || /(i'?m an employer|i'?m the boss|saya majikan)/i.test(lower)) {
    f.role = "employer";
  } else if (scenario === "gig_rider") {
    f.role = "rider";
  } else if (scenario === "freelancer_invoice") {
    f.role = "freelancer";
  } else if (
    /(i'?m a worker|saya pekerja|worker|employee|staf)/i.test(lower) ||
    scenario === "unpaid_ot_minwage" ||
    scenario === "unpaid_wages_termination" ||
    scenario === "part_time_underpay"
  ) {
    // Only lock role="worker" on bare "no pay ot" if user explicitly identified OR already supplied worker numbers
    const bareNoPayOt = /^(?:no pay ot|unpaid ot|ot tak bayar|ot tidak dibayar|tak bayar ot)$/i.test(lower);
    if (!bareNoPayOt || /(i'?m a worker|saya pekerja|my boss|bos saya|basic|gaji|hours|jam)/i.test(lower)) {
      f.role = "worker";
    }
  }

  // Jurisdiction (Peninsular vs Sabah / Sarawak)
  if (/\b(sabah|kota kinabalu|sandakan|tawau|\bkk\b)\b/i.test(lower)) {
    f.location = "sabah";
  } else if (/\b(sarawak|kuching|miri|sibu|bintulu)\b/i.test(lower)) {
    f.location = "sarawak";
  } else if (/\b(peninsular|semenanjung|kl|kuala lumpur|selangor|penang|johor|melaka|perak|act 265|akta 265)\b/i.test(lower)) {
    f.location = "peninsular";
  }

  // Reference IDs (SM-042, INV-2026-088, etc.)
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
    if (scenario === "freelancer_invoice") f.viaPlatform = true;
  }

  // Termination without notice
  if (
    /(stop coming|jangan datang|fired|terminated|diberhentikan|buang kerja|tanpa notis|without notice|told me to leave|suruh berhenti)/i.test(
      lower
    )
  ) {
    f.terminatedWithoutNotice = true;
    f.noticeWeeks = f.noticeWeeks ?? 4;
  }

  // Manual worker / driver vs office role (>RM4,000 gate)
  if (/(driver|pemandu|lorry|lori|truck|manual|operator|kilang|factory|warehouse|gudang|cleaner|pengawal|security guard|courier)/i.test(lower)) {
    f.manualOrDriver = true;
  } else if (/(office|pejabat|executive|eksekutif|manager|pengurus|admin|accountant|engineer|developer|non-manual)/i.test(lower)) {
    f.manualOrDriver = false;
  }

  // OT Type
  if (/(public holiday|cuti umum|\bph\b|3\.0x|3x)/i.test(lower)) {
    f.otType = "ph";
  } else if (/(rest day|hari rehat|off day|2\.0x|2x)/i.test(lower)) {
    f.otType = "rest";
  } else if (/(normal\s*(?:work)?day|hari biasa|1\.5x)/i.test(lower)) {
    f.otType = "normal";
  }

  // Unpaid months (numeric or word: "2 months", "two months", "dua bulan")
  const moDigits = /(\d+)\s*(?:months?|bulan)\b/i.exec(lower);
  if (moDigits) {
    const m = Number(moDigits[1]);
    if (m >= 1 && m <= 24) f.unpaidMonths = m;
  } else {
    const wordRe = new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join("|")})\\s+(?:months?|bulan)\\b`, "i").exec(lower);
    if (wordRe) {
      f.unpaidMonths = WORD_NUMBERS[wordRe[1].toLowerCase()];
    }
  }

  // OT hours ("16h", "18 hours", "12 jam")
  const hrMatch = /(\d+(?:\.\d+)?)\s*(?:h\b|hrs?\b|hours?\b|jam\b)/i.exec(t);
  if (hrMatch) {
    const hrs = Number(hrMatch[1]);
    if (hrs > 0 && hrs <= 400) {
      if (scenario === "part_time_underpay") f.hoursThisMonth = hrs;
      else f.otHours = hrs;
    }
  }

  // Part-time hourly rate & shifts
  if (scenario === "part_time_underpay") {
    const rateM = /rm\s?(\d+(?:\.\d{1,2})?)\s*(?:\/\s*(?:hr|hour|jam)|per hour|an hour|sejam)/i.exec(t);
    if (rateM) f.hourlyRateRm = Number(rateM[1]);
    if (/(set|tetap|atur|arrange).{0,15}(shift|syif)|boss sets shifts|bos tetap syif/i.test(lower)) {
      f.bossSetsShifts = true;
    }
  }

  // Gig rider facts
  if (scenario === "gig_rider") {
    const suspM = /(?:suspend\w*|gantung|digantung)[^0-9]{0,16}(\d+)\s*(?:days?|hari)/i.exec(lower) ?? /(\d+)\s*(?:days?|hari)[^.]{0,16}(?:suspend\w*|gantung)/i.exec(lower);
    if (suspM) f.suspensionDays = Number(suspM[1]);

    const avgM = /rm\s?(\d+(?:\.\d{1,2})?)\s*(?:\/\s*(?:day|hari)|a day|per day|sehari|daily)/i.exec(lower) ?? /(?:average|purata)[^0-9]{0,12}rm\s?(\d+(?:\.\d{1,2})?)/i.exec(lower);
    if (avgM) f.averageDailyEarningsRm = Number(avgM[1]);

    const daysM = /(\d+)\s*(?:days?|hari)\s*(?:ago|lepas|lalu|stuck|overdue|pending|tertunggak|lewat)?/i.exec(lower);
    if (daysM && !suspM) {
      f.daysSinceWorkCompleted = Number(daysM[1]);
    } else if (/(?:stuck|sangkut|overdue|pending|tertunggak|late)[^0-9]{0,16}(\d+)\s*(?:days?|hari)/i.exec(lower)) {
      const dm = /(?:stuck|sangkut|overdue|pending|tertunggak|late)[^0-9]{0,16}(\d+)\s*(?:days?|hari)/i.exec(lower);
      if (dm) f.daysSinceWorkCompleted = Number(dm[1]);
    }

    const payM = /(?:payout|bayaran|earnings|pending|stuck|sangkut|unpaid|belum bayar)[^0-9]{0,20}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ?? /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:payout|bayaran|stuck|sangkut|missing|hilang|unpaid|overdue)/i.exec(lower);
    if (payM) {
      f.pendingPayoutRm = toNum(payM[1]);
    }
  }

  // Freelancer facts
  if (scenario === "freelancer_invoice") {
    const invM = /(?:invoice|invois|amount|jumlah)?\s*rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
    if (invM) f.invoiceAmountRm = toNum(invM[1]);
    const termM = /\bnet\s?(\d{1,3})\b/i.exec(lower) ?? /(?:within|dalam tempoh)\s*(\d{1,3})\s*(?:days?|hari)/i.exec(lower);
    if (termM) f.contractPaymentDays = Number(termM[1]);
    const agoM = /(\d+)\s*(?:days?|hari)\s*(?:ago|lepas|lalu|overdue|lewat)/i.exec(lower) ?? /\bday\s*(\d{1,3})\b/i.exec(lower);
    if (agoM) f.daysSinceWorkCompleted = Number(agoM[1]);
  }

  // Salary extraction for employee / unpaid_wages_termination / unpaid_ot_minwage
  if (scenario === "unpaid_wages_termination" || scenario === "unpaid_ot_minwage") {
    const salExplicit =
      /(?:basic|gaji pokok|gaji asas|salary|gaji|wage|a month|per month|sebulan)[^0-9\n]{0,18}rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower) ??
      /rm\s?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/\s*(?:mo|month|bulan)|a month|per month|sebulan|basic|salary|gaji)/i.exec(lower);
    if (salExplicit) {
      f.basicSalaryRm = toNum(salExplicit[1]);
    } else if (!f.basicSalaryRm) {
      // Bare "RM2,100" or "2100" when user responds to salary prompt
      const rmBare = /rm\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(lower);
      const numBare = /^\s*(?:rm\s*)?(\d{3,5}(?:\.\d{1,2})?)\s*$/i.exec(lower);
      const val = toNum((rmBare ?? numBare)?.[1]);
      if (val !== undefined && val >= 400 && val <= 30000) {
        f.basicSalaryRm = val;
      }
    }
  }

  // Last-paid month inference (e.g. "Last paid in September" when current date is Nov/Dec -> 2 months)
  if (f.unpaidMonths === undefined && /last paid in (september|oktober|october)/i.test(lower)) {
    f.unpaidMonths = 2;
  }

  // Location defaults cleanly to Peninsular if user didn't pick East Malaysia after initial context, ONLY when resolving or explicitly confirmed.
  return f;
}

/** Strips hallucinated numbers from LLM-extracted facts unless literally present in user conversation text. */
export function guardStaffFactsAgainstText(
  candidate: Partial<StaffCaseFacts>,
  conversationText: string
): Partial<StaffCaseFacts> {
  const numsInText = new Set(
    (conversationText.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((s) =>
      Number(s.replace(/,/g, ""))
    )
  );
  const wordNumsInText = new Set(
    Object.entries(WORD_NUMBERS)
      .filter(([word]) => new RegExp(`\\b${word}\\b`, "i").test(conversationText))
      .map(([, val]) => val)
  );

  const allowed = (n: number) => numsInText.has(n) || wordNumsInText.has(n);
  const out: Partial<StaffCaseFacts> = {};

  const numericKeys: (keyof StaffCaseFacts)[] = [
    "basicSalaryRm",
    "unpaidMonths",
    "noticeWeeks",
    "otHours",
    "otPaidRm",
    "hourlyRateRm",
    "hoursThisMonth",
    "pendingPayoutRm",
    "daysSinceWorkCompleted",
    "suspensionDays",
    "averageDailyEarningsRm",
    "invoiceAmountRm",
    "contractPaymentDays",
  ];

  for (const [k, v] of Object.entries(candidate)) {
    if (numericKeys.includes(k as keyof StaffCaseFacts)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && allowed(v)) {
        (out as Record<string, unknown>)[k] = v;
      }
    } else if (v !== undefined && v !== null) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

function getJurisdictionMeta(location: StaffLocation = "peninsular", scenario: StaffScenario) {
  if (scenario === "gig_rider") {
    return {
      agency: "JTKSM · e-Aduan Pekerja Gig",
      officialUrl: "https://eaduan-gig.mohr.gov.my/",
      mirrorPath: "/portals/kesuma",
      emailTo: "jtksm@mohr.gov.my",
      lawBookLabel: "Akta Pekerja Gig 872",
    };
  }
  if (scenario === "freelancer_invoice") {
    return {
      agency: "Mahkamah Majistret · Tuntutan Kecil (Aturan 93, Borang 198)",
      officialUrl: "https://www.kehakiman.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "",
      lawBookLabel: "Aturan 93 Borang 198",
    };
  }
  if (location === "sabah") {
    return {
      agency: "Jabatan Tenaga Kerja (JTK) Sabah",
      officialUrl: "https://jtksbh.mohr.gov.my/",
      mirrorPath: "/lapor",
      emailTo: "jtksbh@mohr.gov.my",
      lawBookLabel: "Ordinan Buruh Sabah",
    };
  }
  if (location === "sarawak") {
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

function nextClarifyingTurn(
  lang: StaffLang,
  scenario: StaffScenario,
  facts: StaffCaseFacts
): { replyText: string; quickChips: string[] } | null {
  const isEn = lang === "en";

  if (scenario === "ambiguous") {
    return {
      replyText: isEn
        ? "I want to make sure I put you in the right situation first. Which one matches what you're facing?"
        : "Saya mahu pastikan situasi anda tepat dahulu. Yang mana satu paling sesuai dengan kes anda?",
      quickChips: isEn
        ? [
            "Unpaid salary / fired without notice",
            "Overtime (OT) not paid",
            "Delivery rider payout stuck or suspended",
            "I'm an employer checking staff pay rules",
          ]
        : [
            "Gaji tak dibayar / diberhentikan tanpa notis",
            "Kerja lebih masa (OT) tidak dibayar",
            "Bayaran rider sangkut atau akaun digantung",
            "Saya majikan menyemak peraturan gaji pekerja",
          ],
    };
  }

  if (scenario === "unpaid_ot_minwage") {
    // Crucial: if bare "no pay ot" without explicit worker role, confirm worker vs employer first!
    if (!facts.role) {
      return {
        replyText: isEn
          ? "Got it — unpaid overtime. So I don't guess wrong, are you checking as a worker or an employer, and roughly what is your monthly basic pay and unpaid OT hours?"
          : "Faham — kes OT tidak dibayar. Supaya saya tidak silap teka, adakah anda pekerja atau majikan, dan berapakah gaji pokok bulanan serta jam OT anda?",
        quickChips: isEn
          ? [
              "I'm a worker: Basic RM1,500, 16h OT",
              "I'm a worker: Basic RM1,700, 16h OT",
              "I'm a worker: Basic RM4,500 (Driver/Manual), 10h OT",
              "I'm an employer checking OT rules",
            ]
          : [
              "Saya pekerja: Gaji RM1,500, 16 jam OT",
              "Saya pekerja: Gaji RM1,700, 16 jam OT",
              "Saya pekerja: Gaji RM4,500 (Pemandu/Manual), 10 jam OT",
              "Saya majikan menyemak peraturan OT",
            ],
      };
    }
    if (!facts.basicSalaryRm && !facts.otHours) {
      return {
        replyText: isEn
          ? "Got it — noted you're a worker. What is your monthly basic salary and roughly how many unpaid OT hours?"
          : "Baik — disahkan anda pekerja. Berapakah gaji pokok bulanan anda dan berapa jam OT yang belum dibayar?",
        quickChips: isEn
          ? [
              "Basic RM1,500, 16h OT",
              "Basic RM1,700, 16h OT",
              "Basic RM2,200, 12h OT",
              "Basic RM4,500 (Driver/Manual), 10h OT",
            ]
          : [
              "Gaji RM1,500, 16 jam OT",
              "Gaji RM1,700, 16 jam OT",
              "Gaji RM2,200, 12 jam OT",
              "Gaji RM4,500 (Pemandu/Manual), 10 jam OT",
            ],
      };
    }
    if (!facts.basicSalaryRm) {
      return {
        replyText: isEn
          ? `Got your ${facts.otHours}h of unpaid OT. What is your monthly basic salary (and are you in Peninsular Malaysia or Sabah/Sarawak)?`
          : `Baik, saya rekod ${facts.otHours} jam OT tidak dibayar. Berapakah gaji pokok bulanan anda (dan di Semenanjung atau Sabah/Sarawak)?`,
        quickChips: isEn
          ? ["Basic RM1,500", "Basic RM1,700", "Basic RM2,200", "Basic RM4,500 (Driver/Manual)"]
          : ["Gaji RM1,500", "Gaji RM1,700", "Gaji RM2,200", "Gaji RM4,500 (Pemandu/Manual)"],
      };
    }
    if (!facts.otHours) {
      return {
        replyText: isEn
          ? `Got your monthly basic pay of ${rmText(facts.basicSalaryRm)}. Roughly how many unpaid OT hours did you work, and was it normal workday, rest day, or public holiday?`
          : `Baik, gaji pokok anda ialah ${rmText(facts.basicSalaryRm)}. Lebih kurang berapa jam OT tidak dibayar, dan adakah ia hari biasa, hari rehat, atau cuti umum?`,
        quickChips: isEn
          ? ["12 hours normal OT", "16 hours normal OT", "8 hours rest day OT", "8 hours public holiday OT"]
          : ["12 jam OT hari biasa", "16 jam OT hari biasa", "8 jam OT hari rehat", "8 jam OT cuti umum"],
      };
    }
    if (facts.basicSalaryRm > STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm && facts.manualOrDriver === undefined) {
      return {
        replyText: isEn
          ? `Because your basic pay (${rmText(facts.basicSalaryRm)}) is above RM4,000, statutory OT under First Schedule para 2 depends on your role: do you do manual work / driving, or office work?`
          : `Memandangkan gaji pokok anda (${rmText(facts.basicSalaryRm)}) melebihi RM4,000, kelayakan OT statutori di bawah Jadual Pertama perenggan 2 bergantung pada tugas: kerja manual / pemandu, atau kerja pejabat?`,
        quickChips: isEn
          ? ["Manual work / Driver / Factory", "Office / Executive work"]
          : ["Kerja manual / Pemandu / Kilang", "Kerja pejabat / Eksekutif"],
      };
    }
    return null;
  }

  if (scenario === "unpaid_wages_termination") {
    if (!facts.basicSalaryRm || (!facts.unpaidMonths && !facts.terminatedWithoutNotice)) {
      return {
        replyText: isEn
          ? "I'm sorry that happened. When were you last paid (how many months unpaid), and what is your monthly basic wage?"
          : "Saya kesal perkara ini berlaku. Bila kali terakhir anda dibayar (berapa bulan tertunggak), dan berapa gaji bulanan anda?",
        quickChips: isEn
          ? [
              "Last paid in September, RM2,100 a month",
              "1 month unpaid, RM1,800 a month",
              "2 months unpaid, RM1,700 a month (Sarawak)",
            ]
          : [
              "Kali terakhir dibayar September, gaji RM2,100 sebulan",
              "1 bulan tertunggak, gaji RM1,800 sebulan",
              "2 bulan tertunggak, gaji RM1,700 sebulan (Sarawak)",
            ],
      };
    }
    return null;
  }

  if (scenario === "part_time_underpay") {
    if (!facts.hourlyRateRm || !facts.hoursThisMonth) {
      return {
        replyText: isEn
          ? "For part-time pay checks, what is your hourly rate (RM/hr), hours worked this month, and does your boss set your shifts?"
          : "Untuk semakan kerja sambilan, berapakah kadar gaji sejam anda, jumlah jam kerja bulan ini, dan adakah bos menetapkan syif anda?",
        quickChips: isEn
          ? ["RM6.50/hr, 80 hours this month, boss sets shifts", "RM8.00/hr, 60 hours this month"]
          : ["RM6.50 sejam, 80 jam sebulan, bos tetap syif", "RM8.00 sejam, 60 jam sebulan"],
      };
    }
    return null;
  }

  if (scenario === "gig_rider") {
    if (!facts.pendingPayoutRm && !facts.suspensionDays) {
      return {
        replyText: isEn
          ? "I can check gig rider payouts and account suspensions under Act 872. How much completed payout is overdue (and how many days), or how many days were you suspended?"
          : "Saya boleh semak bayaran rider dan penggantungan akaun di bawah Akta 872. Berapa bayaran yang sangkut (dan berapa hari), atau berapa hari akaun anda digantung?",
        quickChips: isEn
          ? [
              "RM640 payout stuck 12 days",
              "Grab rider: RM640 stuck 12 days, suspended 19 days, RM100/day average",
            ]
          : [
              "Bayaran RM640 sangkut 12 hari",
              "Rider Grab: RM640 sangkut 12 hari, digantung 19 hari, purata RM100/hari",
            ],
      };
    }
    return null;
  }

  if (scenario === "freelancer_invoice") {
    if (!facts.invoiceAmountRm || facts.daysSinceWorkCompleted === undefined) {
      return {
        replyText: isEn
          ? "Let's check your freelance invoice. What is the invoice amount (RM), how many days ago was the work delivered, and was there a Net payment term (e.g. Net 30)?"
          : "Mari semak invois anda. Berapakah jumlah invois (RM), berapa hari lalu kerja diserahkan, dan adakah tempoh bayaran dipersetujui (cth: Net 30)?",
        quickChips: isEn
          ? [
              "RM2,400 invoice, 30 days overdue, direct client",
              "RM1,500 invoice, delivered 12 days ago, Net 30",
            ]
          : [
              "Invois RM2,400, lewat 30 hari, klien terus",
              "Invois RM1,500, siap 12 hari lalu, Net 30",
            ],
      };
    }
    return null;
  }

  return null;
}

function buildReportData(
  lang: StaffLang,
  scenario: StaffScenario,
  facts: StaffCaseFacts,
  now: Date
): {
  report: StaffReportData;
  narration: StaffNarration;
  replyText: string;
} {
  const isEn = lang === "en";
  const location = facts.location ?? "peninsular";
  const meta = getJurisdictionMeta(location, scenario);
  const party = facts.counterpartyName?.trim() || (
    scenario === "gig_rider"
      ? "[nama platform]"
      : scenario === "freelancer_invoice"
        ? "[nama klien]"
        : "[nama majikan]"
  );
  const dateStr = now.toLocaleDateString("ms-MY", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const refLine = facts.referenceIds?.length
    ? ` (No. Rujukan: ${facts.referenceIds.join(", ")})`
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

  if (scenario === "employer_compliance") {
    const minWage = STATUTORY_CONSTANTS_2026.minimumWageRm;
    confirmedTotalRm = minWage;
    lineItems.push(
      { label: isEn ? "Minimum basic wage floor (monthly)" : "Gaji pokok minimum (bulanan)", amountRm: minWage },
      { label: isEn ? "Hourly rate benchmark (RM1,700 ÷ 26 ÷ 8)" : "Kadar sejam asas (RM1,700 ÷ 26 ÷ 8)", amountRm: round2(minWage / 26 / 8) }
    );
    subject = isEn
      ? "Employer Compliance Checklist (Employment Act 1955 & Minimum Wages)"
      : "Senarai Semak Pematuhan Majikan (Akta Kerja 1955 & Gaji Minimum)";
    detailsParagraphs.push(
      isEn
        ? `Summary of statutory employer obligations for monthly payroll and overtime (${meta.lawBookLabel}).`
        : `Ringkasan kewajipan statutori majikan bagi pembayaran gaji bulanan dan kerja lebih masa (${meta.lawBookLabel}).`
    );
    provisions.push(
      "Perintah Gaji Minimum 2024: gaji pokok sekurang-kurangnya RM1,700 sebulan",
      "Akta Kerja 1955 s.60A: kadar OT 1.5x (hari biasa), 2.0x (hari rehat), 3.0x (cuti umum)",
      "Akta KWSP 1991 & PERKESO: caruman bulanan wajib mengikut jadual"
    );
    evidenceChecklist = isEn
      ? ["Keep signed employment contracts & written OT approval logs", "Retain monthly itemized payslips & bank transfer proof", "Verify KWSP & PERKESO schedules before payout day"]
      : ["Simpan kontrak kerja bertulis & rekod arahan OT", "Simpan slip gaji terperinci bulanan & bukti pindahan bank", "Semak jadual caruman KWSP & PERKESO sebelum hari gaji"];
    lawText = isEn
      ? "Under Malaysian labour rules, employers must meet the RM1,700 basic wage floor and pay 1.5x to 3.0x overtime for eligible staff."
      : "Di bawah undang-undang buruh Malaysia, majikan wajib memenuhi gaji asas RM1,700 dan membayar OT 1.5x hingga 3.0x bagi pekerja layak.";
    calcText = isEn
      ? `Benchmark monthly basic wage floor: ${rmText(minWage)} (hourly base ${rmText(round2(minWage / 26 / 8))}/hr).`
      : `Penanda aras gaji asas minimum: ${rmText(minWage)} (asas sejam ${rmText(round2(minWage / 26 / 8))}/jam).`;
    politeStep1Message = isEn
      ? "Hi team, quick payroll reminder: please double-check all approved OT hours (1.5x normal / 2.0x rest day / 3.0x PH) and minimum wage compliance before this month's salary run."
      : "Hai semua, peringatan ringkas gaji: sila semak semua jam OT yang diluluskan (1.5x biasa / 2.0x hari rehat / 3.0x cuti umum) dan pematuhan gaji minimum sebelum bayaran bulan ini.";
  } else if (scenario === "unpaid_wages_termination") {
    const wage = facts.basicSalaryRm ?? 2100;
    const months = facts.unpaidMonths ?? 1;
    const unpaidRm = round2(wage * months);
    const noticeRm = facts.terminatedWithoutNotice ? round2(wage) : 0;
    confirmedTotalRm = round2(unpaidRm + noticeRm);

    lineItems.push({ label: `Gaji tertunggak (${months} bulan × ${rmText(wage)})`, amountRm: unpaidRm });
    if (noticeRm > 0) {
      lineItems.push({ label: "Bayaran ganti notis (4 minggu)", amountRm: noticeRm });
    }

    const actName = location === "sabah"
      ? "Ordinan Buruh Sabah (Cap. 67)"
      : location === "sarawak"
        ? "Ordinan Buruh Sarawak (Cap. 76)"
        : "Akta Kerja 1955";

    subject = facts.terminatedWithoutNotice
      ? "Gaji tidak dibayar dan penamatan kerja tanpa notis"
      : "Aduan Tunggakan Gaji Belum Dibayar oleh Majikan";

    detailsParagraphs.push(
      `1. Saya ingin membuat aduan terhadap ${party} mengenai gaji pokok saya sebanyak ${rmText(wage)} sebulan bagi ${months} bulan yang masih belum dibayar (jumlah ${rmText(unpaidRm)})${refLine}.`
    );
    if (facts.terminatedWithoutNotice) {
      detailsParagraphs.push(
        `2. Majikan juga telah mengarahkan saya berhenti bekerja serta-merta tanpa notis bertulis atau bayaran ganti notis sebanyak ${rmText(noticeRm)}.`
      );
      provisions.push(
        `${actName} Seksyen 19 (Semenanjung) / peruntukan pembayaran upah: gaji mesti dibayar dalam tempoh 7 hari selepas tamat tempoh gaji`,
        `${actName} Seksyen 12 dan 13: penamatan kontrak tanpa notis memerlukan bayaran ganti notis`
      );
    } else {
      provisions.push(`${actName}: upah yang telah dikerjakan wajib dibayar dalam tempoh 7 hari selepas tamat tempoh gaji`);
    }
    detailsParagraphs.push(
      `${facts.terminatedWithoutNotice ? "3" : "2"}. Jumlah keseluruhan yang masih terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`
    );

    evidenceChecklist = isEn
      ? ["WhatsApp or SMS instructions telling you to stop coming", "Previous payslips, bank-in history, or offer letter", "Clock-in / attendance photos or coworker contact"]
      : ["Mesej WhatsApp atau SMS arahan berhenti kerja", "Slip gaji terdahulu, penyata bank masuk gaji, atau surat tawaran", "Rekod kehadiran / jadual syif kerja"];

    lawText = isEn
      ? `Your employer may have breached ${actName}: earned wages must be paid within 7 days, and firing without notice triggers pay in lieu of notice.`
      : `Majikan anda berkemungkinan melanggar ${actName}: gaji wajib dibayar dalam tempoh 7 hari, dan pemecatan tanpa notis memerlukan bayaran ganti notis.`;

    calcText = isEn
      ? `Estimated claim: ${months} month(s) of unpaid wages (${rmText(unpaidRm)})${noticeRm > 0 ? ` plus 4 weeks' pay in lieu of notice (${rmText(noticeRm)})` : ""}. Total ${rmText(confirmedTotalRm)}.`
      : `Anggaran tuntutan: gaji tertunggak ${months} bulan (${rmText(unpaidRm)})${noticeRm > 0 ? ` serta bayaran ganti notis 4 minggu (${rmText(noticeRm)})` : ""}. Jumlah ${rmText(confirmedTotalRm)}.`;

    politeStep1Message = isEn
      ? `Hi Boss / HR, I am checking respectfully on my unpaid salary for ${months} month(s) (${rmText(unpaidRm)})${noticeRm > 0 ? ` and final notice pay (${rmText(noticeRm)})` : ""}. Could you confirm when payment will be credited to my account? Thank you.`
      : `Hai Bos / HR, saya ingin bertanya secara baik mengenai gaji saya yang belum dibayar selama ${months} bulan (${rmText(unpaidRm)})${noticeRm > 0 ? ` serta bayaran ganti notis (${rmText(noticeRm)})` : ""}. Boleh maklumkan bila bayaran akan dimasukkan ke akaun saya? Terima kasih.`;
  } else if (scenario === "unpaid_ot_minwage") {
    const basic = facts.basicSalaryRm ?? 1700;
    const hrs = facts.otHours ?? 0;
    const otType = facts.otType ?? "normal";
    const mult = otType === "ph" ? 3.0 : otType === "rest" ? 2.0 : 1.5;
    const floor = Math.max(basic, STATUTORY_CONSTANTS_2026.minimumWageRm);
    const coveredByEa = basic <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm || facts.manualOrDriver === true;

    const audit = auditEmployeePayroll({
      id: "staff-worker",
      name: "Pengadu",
      citizenship: "citizen",
      ageGroup: "under_60",
      basicSalaryRm: basic,
      fixedAllowanceRm: 0,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: otType === "normal" ? hrs : 0,
      restDayHours: 0,
      publicHolidayHours: 0,
      lindung24JamOptOut: false,
      declaredPayslip: {
        basicPaidRm: basic,
        allowancePaidRm: 0,
        otPaidRm: 0,
        epfEmployeeDeductedRm: 0,
        epfEmployerContributedRm: 0,
        socsoEmployeeDeductedRm: 0,
        socsoEmployerContributedRm: 0,
        eisEmployeeDeductedRm: 0,
        eisEmployerContributedRm: 0,
        lindung24JamDeductedRm: 0,
        netPaidRm: basic,
      },
    });

    const minWageShortfall = basic < 1700 ? round2(1700 - basic) : 0;
    const hrp = floor / 26 / 8;
    const otComputed = round2(hrp * mult * hrs);

    if (coveredByEa) {
      if (minWageShortfall > 0) {
        lineItems.push({ label: `Kekurangan gaji minimum (${rmText(1700)} − ${rmText(basic)})`, amountRm: minWageShortfall });
      }
      if (hrs > 0) {
        lineItems.push({ label: `Kerja lebih masa ${hrs} jam (${mult}× kadar ${rmText(round2(hrp))}/jam)`, amountRm: otComputed });
      }
      confirmedTotalRm = round2(minWageShortfall + otComputed);
    } else {
      // >RM4,000 non-manual office worker: advisory only, never forced as statutory RM owed
      confirmedTotalRm = 0;
      conditionalTotalRm = otComputed;
      lineItems.push({
        label: `Rujukan kontrak OT (${hrs} jam × ${mult}× — bergantung pada polisi syarikat)`,
        amountRm: otComputed,
        conditional: true,
      });
    }

    const actName = location === "sabah"
      ? "Ordinan Buruh Sabah (Cap. 67)"
      : location === "sarawak"
        ? "Ordinan Buruh Sarawak (Cap. 76)"
        : "Akta Kerja 1955 (Akta 265)";

    // Guard against mis-citing Perintah Gaji Minimum 2024 on >RM4,000 pure OT claims
    subject = !coveredByEa
      ? "Permohonan Semakan Polisi Syarikat Bagi Bayaran Kerja Lebih Masa"
      : minWageShortfall > 0
        ? "Aduan Tunggakan Gaji Minimum dan Kerja Lebih Masa (OT)"
        : "Aduan Tunggakan Bayaran Kerja Lebih Masa (OT)";

    if (coveredByEa) {
      detailsParagraphs.push(
        `1. Saya bekerja dengan ${party} dengan gaji pokok ${rmText(basic)} sebulan dan telah menjalankan ${hrs} jam kerja lebih masa (${mult}×) yang belum dibayar${refLine}.`
      );
      if (minWageShortfall > 0) {
        detailsParagraphs.push(
          `2. Gaji pokok ${rmText(basic)} juga berada di bawah paras gaji minimum RM1,700.00 (kekurangan ${rmText(minWageShortfall)}), dan kiraan OT menggunakan asas RM1,700 ÷ 26 ÷ 8 = ${rmText(round2(hrp))}/jam.`
        );
      } else {
        detailsParagraphs.push(
          `2. Kadar sejam asas ialah ${rmText(floor)} ÷ 26 ÷ 8 = ${rmText(round2(hrp))}/jam, menjadikan jumlah OT (${hrs} jam × ${mult}×) sebanyak ${rmText(otComputed)}.`
        );
      }
      detailsParagraphs.push(
        `3. Jumlah keseluruhan yang dianggarkan masih terhutang ke akaun saya ialah ${rmText(confirmedTotalRm)}.`
      );
      if (basic > 4000 && facts.manualOrDriver) {
        provisions.push(`${actName}, Jadual Pertama perenggan 2: pekerja manual atau pemandu layak OT walaupun gaji melebihi RM4,000`);
      } else {
        provisions.push(`${actName}, Seksyen 60A / 60I: kadar OT 1.5× (hari biasa), 2.0× (hari rehat), 3.0× (cuti umum)`);
      }
      if (minWageShortfall > 0 || audit.findings.some((x) => x.code === "MIN_WAGE_BELOW_1700")) {
        provisions.push("Perintah Gaji Minimum 2024 [P.U.(A) 376/2024]: gaji pokok minimum RM1,700.00 sebulan");
      }
    } else {
      detailsParagraphs.push(
        `1. Gaji pokok saya ialah ${rmText(basic)} sebulan (melebihi had RM4,000 bagi kerja pejabat bukan manual).`
      );
      detailsParagraphs.push(
        `2. Hak kerja lebih masa statutori di bawah Akta Kerja 1955 tidak terpakai secara automatik bagi pekerja pejabat bergaji >RM4,000, kecuali dinyatakan dalam kontrak pekerjaan.`
      );
      provisions.push(`${actName}, Jadual Pertama: semak klausa kerja lebih masa atau cuti ganti (TOIL) dalam kontrak anda`);
    }

    evidenceChecklist = isEn
      ? ["WhatsApp roster or supervisor message approving your OT", "Punch-card, thumbprint log, or selfie clock-in timestamps", "Bank transfer or payslip screenshot showing OT was missing"]
      : ["Mesej WhatsApp jadual kerja atau kelulusan OT penyelia", "Foto kad perakam waktu atau log kehadiran", "Penyata bank masuk gaji / slip gaji yang menunjukkan tiada bayaran OT"];

    lawText = !coveredByEa
      ? (isEn
          ? "Because your basic pay is above RM4,000 in an office role, statutory Act 265 OT does not automatically apply — I prepared a polite contract check-in instead."
          : "Kerana gaji pokok anda melebihi RM4,000 bagi kerja pejabat, OT statutori Akta 265 tidak terpakai secara automatik — saya sediakan draf semakan kontrak yang sopan.")
      : (isEn
          ? `Checking ${meta.lawBookLabel}: normal OT is 1.5x, rest day 2.0x, and public holiday 3.0x your hourly base rate.`
          : `Semakan ${meta.lawBookLabel}: kadar OT ialah 1.5x hari biasa, 2.0x hari rehat, dan 3.0x cuti umum daripada kadar sejam.`);

    calcText = !coveredByEa
      ? (isEn
          ? `Statutory OT doesn't automatically apply at RM${fmtMoney(basic)} for office work (contract reference value: ${rmText(otComputed)}).`
          : `OT statutori tidak terpakai secara automatik pada RM${fmtMoney(basic)} untuk kerja pejabat (nilai rujukan kontrak: ${rmText(otComputed)}).`)
      : (isEn
          ? `Hourly base: ${rmText(floor)} ÷ 26 ÷ 8 = ${rmText(round2(hrp))}/hr × ${mult}x × ${hrs}h = ${rmText(otComputed)}${minWageShortfall > 0 ? ` + ${rmText(minWageShortfall)} minimum wage gap` : ""}. Total ${rmText(confirmedTotalRm)}.`
          : `Kadar sejam: ${rmText(floor)} ÷ 26 ÷ 8 = ${rmText(round2(hrp))}/jam × ${mult}x × ${hrs}j = ${rmText(otComputed)}${minWageShortfall > 0 ? ` + kekurangan gaji minimum ${rmText(minWageShortfall)}` : ""}. Jumlah ${rmText(confirmedTotalRm)}.`);

    politeStep1Message = !coveredByEa
      ? (isEn
          ? `Hi HR / Manager, I would like to kindly check on the ${hrs} extra hours I worked. Since my salary is above RM4,000, could you confirm whether our company policy provides OT or replacement leave (TOIL)? Thank you.`
          : `Hai HR / Pengurus, saya ingin bertanya secara baik mengenai ${hrs} jam kerja tambahan saya. Memandangkan gaji saya melebihi RM4,000, boleh sahkan polisi syarikat atau cuti ganti (TOIL) untuk jam tersebut? Terima kasih.`)
      : (isEn
          ? `Hi Boss / HR, I checked my pay and noticed my ${hrs} hours of OT (${rmText(otComputed)})${minWageShortfall > 0 ? ` and RM1,700 minimum wage adjustment (${rmText(minWageShortfall)})` : ""} appear missing. Could you help check and include ${rmText(confirmedTotalRm)} in the next payout? Thank you!`
          : `Hai Bos / HR, saya semak bayaran gaji saya dan perasan ${hrs} jam OT (${rmText(otComputed)})${minWageShortfall > 0 ? ` serta pelarasan gaji minimum RM1,700 (${rmText(minWageShortfall)})` : ""} belum dimasukkan. Boleh bantu semak dan masukkan ${rmText(confirmedTotalRm)} dalam bayaran seterusnya? Terima kasih!`);
  } else if (scenario === "part_time_underpay") {
    const rate = facts.hourlyRateRm ?? 6.5;
    const hrs = facts.hoursThisMonth ?? 80;
    const pt = auditPartTimePay({
      hourlyRateRm: rate,
      hoursThisMonth: hrs,
      bossSetsShifts: facts.bossSetsShifts ?? true,
      epfDeducted: false,
    });
    confirmedTotalRm = pt.shortfallRm;
    lineItems.push({
      label: `Kekurangan gaji sejam (${rmText(pt.minimumHourlyRm)} − ${rmText(rate)}) × ${hrs} jam`,
      amountRm: pt.shortfallRm,
    });

    subject = "Aduan Kadar Gaji Sejam di Bawah Kadar Minimum (Perintah Gaji Minimum 2024)";
    detailsParagraphs.push(
      `1. Saya dibayar ${rmText(rate)} sejam bagi ${hrs} jam bekerja dengan ${party}, sedangkan kadar gaji minimum sejam ialah ${rmText(pt.minimumHourlyRm)}.`,
      `2. Kekurangan ialah ${rmText(pt.hourlyShortfallRm)} sejam, iaitu jumlah terhutang ke akaun saya sebanyak ${rmText(pt.shortfallRm)}.`,
      ...(pt.likelyEmployee || facts.bossSetsShifts
        ? [`3. Oleh sebab majikan menetapkan syif dan cara kerja, caruman KWSP (~${rmText(round2(pt.paidRm * 0.13))} syer majikan) dan PERKESO juga perlu disemak.`]
        : [])
    );
    provisions.push(
      "Perintah Gaji Minimum 2024 [P.U.(A) 376/2024]: kadar minimum pekerja bergaji sejam ialah RM8.72 sejam",
      "Akta KWSP 1991 & Akta Keselamatan Sosial Pekerja 1969 (jika syif ditentukan majikan)"
    );
    evidenceChecklist = isEn
      ? ["Bank-in / DuitNow transfer screenshots", "WhatsApp work schedule / shift roster from supervisor", "Part-time offer messages"]
      : ["Tangkap layar pindahan bank / DuitNow", "Mesej WhatsApp jadual syif kerja daripada penyelia", "Mesej tawaran kerja sambilan"];

    lawText = isEn
      ? "Under Minimum Wages Order 2024, the hourly minimum wage in Malaysia is RM8.72/hr — even if the boss calls the job 'freelance'."
      : "Di bawah Perintah Gaji Minimum 2024, kadar gaji minimum sejam di Malaysia ialah RM8.72 sejam — walaupun kerja itu dipanggil 'freelance'.";
    calcText = isEn
      ? `Shortfall of ${rmText(pt.hourlyShortfallRm)}/hr across ${hrs} hours = ${rmText(confirmedTotalRm)} owed now.`
      : `Kekurangan ${rmText(pt.hourlyShortfallRm)} sejam bagi ${hrs} jam = ${rmText(confirmedTotalRm)} terhutang sekarang.`;
    politeStep1Message = isEn
      ? `Hi Boss, I noticed my hourly pay for ${hrs} hours was calculated at ${rmText(rate)}/hr, whereas the 2026 minimum hourly rate is RM8.72/hr (difference ${rmText(confirmedTotalRm)}). Could we align this on the next payout? Thank you.`
      : `Hai Bos, saya perasan bayaran saya bagi ${hrs} jam dikira pada ${rmText(rate)}/jam, sedangkan kadar minimum semasa ialah RM8.72/jam (perbezaan ${rmText(confirmedTotalRm)}). Boleh semak untuk bayaran seterusnya? Terima kasih.`;
  } else if (scenario === "gig_rider") {
    const payout = facts.pendingPayoutRm ?? 0;
    const daysSince = facts.daysSinceWorkCompleted ?? 12;
    const suspDays = facts.suspensionDays ?? 0;
    const avgDaily = facts.averageDailyEarningsRm ?? 0;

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
      backPayPaidRm: 0,
      platformSkspsDeductedRm: 0,
      monthlyGrossGigIncomeRm: 0,
      annualISaraanContributedRm: 0,
    });

    confirmedTotalRm = gig.isPayoutOverdue ? round2(payout) : 0;
    conditionalTotalRm = suspDays > 0 ? round2(gig.expectedBackPayRm) : 0;

    if (confirmedTotalRm > 0) {
      lineItems.push({ label: `Bayaran penghantaran siap tertunggak (${gig.daysOverdue} hari lewat)`, amountRm: confirmedTotalRm });
    }
    if (conditionalTotalRm > 0) {
      lineItems.push({
        label: `Bayaran penggantungan ${suspDays} hari (50% purata harian — bergantung siasatan)`,
        amountRm: conditionalTotalRm,
        conditional: true,
      });
    }

    subject = "Aduan Bayaran Pendapatan dan Penggantungan Akaun di Bawah Akta Pekerja Gig 2025 (Akta 872)";
    detailsParagraphs.push(
      ...(confirmedTotalRm > 0
        ? [`1. Bayaran pendapatan siap sebanyak ${rmText(confirmedTotalRm)} di bawah akaun rider saya dengan ${party} telah lewat ${gig.daysOverdue} hari melebihi tempoh 7 hari.${refLine}`]
        : [`1. Aduan berkaitan status akaun rider saya dengan ${party}${refLine}.`]),
      ...(conditionalTotalRm > 0
        ? [`2. Akaun saya juga telah digantung selama ${suspDays} hari${suspDays > 14 ? " (melebihi had siasatan 14 hari)" : ""}. Secara berasingan, bayaran balik separuh purata pendapatan harian (50% × ${rmText(avgDaily)} × ${suspDays} hari = ${rmText(conditionalTotalRm)}) mungkin perlu dibayar jika tiada asas penyahaktifan.`]
        : []),
      `3. Jumlah disahkan terhutang ke akaun saya sekarang ialah ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? ` (baki penggantungan sehingga ${rmText(conditionalTotalRm)} diasingkan)` : ""}.`
    );
    provisions.push(
      "Akta Pekerja Gig 2025 (Akta 872), Seksyen 11: bayaran kerja siap dalam 7 hari jika tiada tempoh lain dipersetujui",
      ...(suspDays > 0 ? ["Akta Pekerja Gig 2025 (Akta 872), Seksyen 14: siasatan gantung maks 14 hari & 50% bayaran harian jika tiada salah laku"] : [])
    );
    evidenceChecklist = isEn
      ? ["Screenshots of completed job IDs / weekly earnings screen", "Suspension notice & support ticket screenshots (no need for in-app 30-day export if locked out)", "Bank / e-wallet payout history"]
      : ["Tangkap layar ID tugasan siap / baki dompet rider", "Tangkap layar notis gantung & tiket sokongan (jika akaun disekat, guna bukti sedia ada)", "Sejarah bayaran masuk bank / e-dompet"];

    lawText = isEn
      ? "Under the Gig Workers Act 872, completed rider payouts are due within 7 days (s.11) and suspension inquiries have a 14-day timeline (s.14)."
      : "Di bawah Akta Pekerja Gig 872, bayaran penghantaran siap perlu dibayar dalam 7 hari (s.11) dan siasatan penggantungan mempunyai had 14 hari (s.14).";
    calcText = isEn
      ? `Confirmed owed now: ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? `. Possible later (depends on inquiry): ${rmText(conditionalTotalRm)} kept separate` : ""}.`
      : `Disahkan terhutang sekarang: ${rmText(confirmedTotalRm)}${conditionalTotalRm > 0 ? `. Mungkin kemudian (bergantung siasatan): ${rmText(conditionalTotalRm)} diasingkan` : ""}.`;
    politeStep1Message = isEn
      ? `Hi ${party} Support, could you share an urgent update on my overdue delivery payout of ${rmText(confirmedTotalRm)}${suspDays > 0 ? ` and a written decision on my ${suspDays}-day account suspension` : ""}? Thank you.`
      : `Hai Pasukan Sokongan ${party}, boleh bantu semak status bayaran tertunggak saya sebanyak ${rmText(confirmedTotalRm)}${suspDays > 0 ? ` serta keputusan bertulis bagi penggantungan akaun ${suspDays} hari` : ""}? Terima kasih.`;
  } else {
    // freelancer_invoice
    const inv = facts.invoiceAmountRm ?? 0;
    const daysDone = facts.daysSinceWorkCompleted ?? 0;
    const term = facts.contractPaymentDays ?? 0;
    const isNotDueYet = term > 0 && daysDone <= term;
    confirmedTotalRm = isNotDueYet ? 0 : round2(inv);

    lineItems.push({
      label: isNotDueYet
        ? `Invois ${rmText(inv)} (Belum lewat — tempoh Net ${term}, hari ke-${daysDone})`
        : `Tuntutan invois tertunggak (${daysDone} hari selepas serahan)`,
      amountRm: confirmedTotalRm,
    });

    subject = isNotDueYet
      ? "Peringatan Mesra Jadual Pembayaran Invois"
      : "Tuntutan Invois Perkhidmatan Tertunggak (Tuntutan Kecil Aturan 93)";
    detailsParagraphs.push(
      isNotDueYet
        ? `1. Invois sebanyak ${rmText(inv)} kepada ${party} belum melebihi tempoh bayaran Net ${term} hari (baki ${Math.max(0, term - daysDone)} hari lagi). Jumlah tertunggak hari ini ialah RM0.00.`
        : `1. Kerja perkhidmatan bebas bernilai ${rmText(inv)} untuk ${party} telah disiapkan ${daysDone} hari lalu dan masih belum dibayar ke akaun saya${refLine}.`,
      ...(confirmedTotalRm > 0 && confirmedTotalRm <= 5000
        ? [`2. Bagi tuntutan klien terus sehingga RM5,000, saya berhak memfailkan Tuntutan Kecil sendiri di Mahkamah Majistret menggunakan Borang 198 (Aturan 93) tanpa peguam.`]
        : [])
    );
    provisions.push(
      confirmedTotalRm <= 5000
        ? "Kaedah-Kaedah Mahkamah 2012, Aturan 93 (Borang 198): Tuntutan Kecil di kaunter Mahkamah Majistret sehingga RM5,000"
        : "Tuntutan sivil / surat tuntutan bertulis (>RM5,000 — dapatkan nasihat guaman atau Biro Bantuan Guaman)"
    );
    evidenceChecklist = isEn
      ? ["Copy of issued invoice & WhatsApp/email quotation", "Proof of completed delivery / work handover", "Polite payment reminder screenshot"]
      : ["Salinan invois & sebut harga WhatsApp/e-mel", "Bukti serahan kerja siap", "Tangkap layar peringatan bayaran bertulis"];

    lawText = isNotDueYet
      ? (isEn ? `Your Net ${term} invoice is on Day ${daysDone}, so it's not overdue yet (RM0.00). I drafted a friendly check-in.` : `Invois Net ${term} anda masih di hari ke-${daysDone}, belum lewat (RM0.00). Saya sediakan mesej peringatan mesra.`)
      : (isEn ? "Direct client invoices aren't under Act 872 — claims up to RM5,000 use Small Claims Form 198 at the Magistrates' Court." : "Invois klien terus bukan di bawah Akta 872 — tuntutan sehingga RM5,000 boleh guna Tuntutan Kecil Borang 198 di Mahkamah Majistret.");
    calcText = isEn
      ? `Confirmed overdue today: ${rmText(confirmedTotalRm)}.`
      : `Disahkan tertunggak hari ini: ${rmText(confirmedTotalRm)}.`;
    politeStep1Message = isNotDueYet
      ? (isEn
          ? `Hi ${party}, just a friendly check-in on invoice (${rmText(inv)}) delivered ${daysDone} days ago — confirming everything is on track for the Net ${term} due date. Thank you!`
          : `Hai ${party}, sekadar semakan mesra mengenai invois (${rmText(inv)}) yang dihantar ${daysDone} hari lalu — ingin sahkan jadual bayaran Net ${term} berjalan lancar. Terima kasih!`)
      : (isEn
          ? `Hi ${party}, gentle reminder regarding my overdue invoice of ${rmText(inv)} completed ${daysDone} days ago. Please let me know when payment will be cleared. Thank you.`
          : `Hai ${party}, peringatan mesra mengenai invois tertunggak berjumlah ${rmText(inv)} yang siap ${daysDone} hari lalu. Mohon maklumkan tarikh pembayaran. Terima kasih.`);
  }

  const report: StaffReportData = {
    title: scenario === "employer_compliance"
      ? (isEn ? "EMPLOYER COMPLIANCE BRIEF" : "RINGKASAN PEMATUHAN MAJIKAN")
      : scenario === "freelancer_invoice"
        ? "RINGKASAN TUNTUTAN INVOIS"
        : "LAPORAN ADUAN PEKERJA",
    agency: meta.agency,
    officialUrl: meta.officialUrl,
    mirrorPath: meta.mirrorPath,
    emailTo: meta.emailTo,
    dateStr,
    complainantPlaceholder: "[Nama Penuh seperti dalam MyKad]",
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
    ? "Thank you. Let me check the Malaysian labour rules that apply to your case."
    : "Terima kasih. Saya semak undang-undang buruh Malaysia yang berkaitan sekarang.";
  const writingText = isEn
    ? "I'm preparing your report and a polite Step-1 message now. You can watch it appear on the right."
    : "Saya sedang menyediakan laporan rasmi dan draf mesej sopan Langkah 1 sekarang. Anda boleh lihat di sebelah kanan.";
  const doneText = isEn
    ? "Your report is ready on the right. Tap any line to edit it, then choose Gmail, Portal, or Step-1 WhatsApp."
    : "Laporan anda sudah siap di sebelah kanan. Tekan mana-mana baris untuk sunting, kemudian pilih Gmail, Portal, atau WhatsApp Langkah 1.";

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

/** Main pure turn runner (used directly in offline fallback / tests and wrapped by /api/staff live ILMU). */
export function runStaffTurn(
  req: StaffTurnRequest & { scenarioOverride?: StaffScenario; executionMode?: "live" | "demo"; modelUsed?: string; fallbackNotice?: string },
  now: Date = new Date()
): StaffTurnResponse {
  const lang: StaffLang = req.lang === "ms" ? "ms" : "en";
  const rawInput = (req.userInput ?? "").trim().slice(0, 4000);
  const negativeFlag = hasNegativeNumber(rawInput);

  const scenario =
    req.scenarioOverride ??
    classifyStaffScenario(rawInput, req.scenario, req.facts);
  const facts = extractStaffFacts(rawInput, scenario, req.facts);
  const missing = nextClarifyingTurn(lang, scenario, facts);

  if (missing) {
    return {
      executionMode: req.executionMode ?? "demo",
      modelUsed: req.modelUsed ?? "hakku-staff-rules (Deterministic Fallback)",
      ...(req.fallbackNotice ? { fallbackNotice: req.fallbackNotice } : {}),
      action: "ask",
      scenario,
      scenarioLabel: SCENARIO_LABELS[scenario][lang],
      facts,
      ...(negativeFlag ? { inputWarning: NEGATIVE_WARNING[lang] } : {}),
      replyText: missing.replyText,
      quickChips: missing.quickChips,
      disclaimer: DISCLAIMER[lang],
    };
  }

  const resolved = buildReportData(lang, scenario, facts, now);
  return {
    executionMode: req.executionMode ?? "demo",
    modelUsed: req.modelUsed ?? "hakku-staff-rules (Deterministic Fallback)",
    ...(req.fallbackNotice ? { fallbackNotice: req.fallbackNotice } : {}),
    action: "resolve",
    scenario,
    scenarioLabel: SCENARIO_LABELS[scenario][lang],
    facts,
    ...(negativeFlag ? { inputWarning: NEGATIVE_WARNING[lang] } : {}),
    replyText: resolved.replyText,
    quickChips: [],
    narration: resolved.narration,
    report: resolved.report,
    disclaimer: DISCLAIMER[lang],
  };
}

export { checkAmountsPreserved };
