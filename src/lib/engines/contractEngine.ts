// Contract check engine: reads the facts found in an employment contract and compares each one
// with the Malaysian legal minimums for a new employee (under 2 years of service).
// Pure functions. The AI may help find the facts; every judgement here is a fixed rule.

import { STATUTORY_CONSTANTS_2026 } from "@/data/statutory-2026/rules";
import { MIN_HOURLY_WAGE_2026_RM } from "./partTimeEngine";

export type ContractEmploymentType = "full_time" | "part_time" | "freelance" | "intern" | "contract";

export interface ContractFacts {
  employmentType?: ContractEmploymentType;
  monthlySalaryRm?: number;
  hourlyRateRm?: number;
  hoursPerDay?: number;
  hoursPerWeek?: number;
  daysPerWeek?: number;
  /** Contract says no OT pay, or that salary already includes OT. */
  otNotPaid?: boolean;
  otRateMultiplier?: number;
  annualLeaveDays?: number;
  sickLeaveDays?: number;
  probationMonths?: number;
  /** Every notice period written in the contract, in weeks. Two different values = unequal notice. */
  noticeWeeks?: number[];
  /** Day of the following month the salary is paid. */
  paymentDay?: number;
  /** Fines or salary cuts for lateness, mistakes, damage, resigning, etc. */
  penaltyDeduction?: boolean;
  trainingBondRm?: number;
  nonCompeteMonths?: number;
  epfMentioned?: boolean;
  socsoMentioned?: boolean;
}

export type ContractLevel = "risk" | "ask" | "ok";

export interface ContractFinding {
  id: string;
  level: ContractLevel;
  titleEn: string;
  titleMs: string;
  explainEn: string;
  explainMs: string;
  citation?: string;
  /** What to ask HR, when there is something to ask. */
  askEn?: string;
  askMs?: string;
}

export interface ContractCheck {
  findings: ContractFinding[];
  counts: Record<ContractLevel, number>;
  verdict: ContractLevel;
}

const C = STATUTORY_CONSTANTS_2026;
const NEW_EMPLOYEE_ANNUAL_LEAVE = 8; // EA s.60E, under 2 years of service
const NEW_EMPLOYEE_SICK_LEAVE = 14; // EA s.60F, under 2 years of service
const MAX_PAY_DAY = 7; // EA s.19: within 7 days after the wage period
const rm = (n: number) => "RM" + n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function weeklyHours(f: ContractFacts): number | undefined {
  if (f.hoursPerWeek !== undefined) return f.hoursPerWeek;
  if (f.hoursPerDay !== undefined && f.daysPerWeek !== undefined) return Math.round(f.hoursPerDay * f.daysPerWeek * 10) / 10;
  return undefined;
}

export function checkContract(f: ContractFacts): ContractCheck {
  const out: ContractFinding[] = [];
  const type = f.employmentType ?? "full_time";
  const salary = f.monthlySalaryRm;
  const otCovered = salary === undefined || salary <= C.ea1955OtWageCeilingRm;

  // 0. Freelance / intern labels change which law applies, so say so first.
  if (type === "freelance") {
    out.push({
      id: "type_freelance", level: "ask",
      titleEn: "Called \"freelance\"", titleMs: "Dipanggil \"pekerja bebas\"",
      explainEn: "If the company sets your hours, place of work and tools, you may legally be an employee, with EPF, SOCSO, leave and minimum wage.",
      explainMs: "Jika syarikat menetapkan waktu, tempat kerja dan peralatan anda, anda mungkin sebenarnya pekerja di sisi undang-undang, dengan KWSP, PERKESO, cuti dan gaji minimum.",
      citation: "Employment Act 1955 s.2 & s.101C",
      askEn: "Will I set my own hours and work for other clients, or will you set my shifts?",
      askMs: "Adakah saya menetapkan waktu sendiri dan boleh bekerja untuk pelanggan lain, atau syarikat yang menetapkan syif saya?",
    });
  }
  if (type === "intern") {
    out.push({
      id: "type_intern", level: "ask",
      titleEn: "Internship", titleMs: "Latihan industri",
      explainEn: "Interns on a university placement are often not paid the minimum wage. Check the allowance, hours and who covers accidents (SOCSO).",
      explainMs: "Pelatih latihan industri selalunya tidak dibayar gaji minimum. Semak elaun, waktu kerja dan siapa menanggung kemalangan (PERKESO).",
      askEn: "What is the monthly allowance, and am I registered with SOCSO during the internship?",
      askMs: "Berapakah elaun bulanan, dan adakah saya didaftarkan dengan PERKESO sepanjang latihan?",
    });
  }

  // 1. Pay
  if (f.hourlyRateRm !== undefined && (type === "part_time" || salary === undefined)) {
    out.push(
      f.hourlyRateRm < MIN_HOURLY_WAGE_2026_RM
        ? {
            id: "pay_hourly", level: "risk",
            titleEn: `Hourly pay ${rm(f.hourlyRateRm)} is below the minimum`, titleMs: `Gaji sejam ${rm(f.hourlyRateRm)} di bawah minimum`,
            explainEn: `The minimum for hourly-paid work is ${rm(MIN_HOURLY_WAGE_2026_RM)} an hour.`,
            explainMs: `Kadar minimum bagi kerja bergaji sejam ialah ${rm(MIN_HOURLY_WAGE_2026_RM)} sejam.`,
            citation: "Minimum Wages Order 2024 [P.U.(A) 376/2024]",
            askEn: `Can the hourly rate be raised to at least ${rm(MIN_HOURLY_WAGE_2026_RM)}?`,
            askMs: `Bolehkah kadar sejam dinaikkan kepada sekurang-kurangnya ${rm(MIN_HOURLY_WAGE_2026_RM)}?`,
          }
        : {
            id: "pay_hourly", level: "ok",
            titleEn: `Hourly pay ${rm(f.hourlyRateRm)}`, titleMs: `Gaji sejam ${rm(f.hourlyRateRm)}`,
            explainEn: `At or above the ${rm(MIN_HOURLY_WAGE_2026_RM)} hourly minimum.`, explainMs: `Sama atau melebihi minimum ${rm(MIN_HOURLY_WAGE_2026_RM)} sejam.`,
          }
    );
  } else if (salary !== undefined) {
    if (salary < C.minimumWageRm && type !== "intern" && type !== "part_time") {
      out.push({
        id: "pay_min", level: "risk",
        titleEn: `Salary ${rm(salary)} is below the minimum wage`, titleMs: `Gaji ${rm(salary)} di bawah gaji minimum`,
        explainEn: `Full-time basic pay must be at least ${rm(C.minimumWageRm)} a month. The gap is ${rm(C.minimumWageRm - salary)} every month.`,
        explainMs: `Gaji pokok sepenuh masa mesti sekurang-kurangnya ${rm(C.minimumWageRm)} sebulan. Kekurangannya ${rm(C.minimumWageRm - salary)} setiap bulan.`,
        citation: "Minimum Wages Order (RM1,700)",
        askEn: `The contract lists a basic salary of ${rm(salary)}. Could it be adjusted to at least ${rm(C.minimumWageRm)}?`,
        askMs: `Kontrak menyatakan gaji pokok ${rm(salary)}. Bolehkah ia diselaraskan kepada sekurang-kurangnya ${rm(C.minimumWageRm)}?`,
      });
    } else if (salary < C.minimumWageRm && type === "intern") {
      out.push({
        id: "pay_min", level: "ask",
        titleEn: `Allowance ${rm(salary)} a month`, titleMs: `Elaun ${rm(salary)} sebulan`,
        explainEn: `The ${rm(C.minimumWageRm)} minimum wage usually doesn't cover student internships, so a lower allowance can be legal. If this is a normal job and not a university placement, the minimum wage applies.`,
        explainMs: `Gaji minimum ${rm(C.minimumWageRm)} biasanya tidak meliputi latihan industri pelajar, jadi elaun yang lebih rendah boleh sah. Jika ini kerja biasa dan bukan penempatan universiti, gaji minimum terpakai.`,
        citation: "Minimum Wages Order 2024",
        askEn: "Is this a university internship placement? If it's a normal job, can the pay be at least the minimum wage?",
        askMs: "Adakah ini penempatan latihan industri universiti? Jika kerja biasa, bolehkah gaji sekurang-kurangnya gaji minimum?",
      });
    } else if (salary < C.minimumWageRm && type === "part_time") {
      const wk = weeklyHours(f);
      const hourly = wk ? Math.round(((salary * 12) / 52 / wk) * 100) / 100 : undefined;
      const low = hourly !== undefined && hourly < MIN_HOURLY_WAGE_2026_RM;
      out.push({
        id: "pay_hourly", level: hourly === undefined ? "ask" : low ? "risk" : "ok",
        titleEn: hourly === undefined ? `Part-time pay ${rm(salary)} a month` : `Part-time pay works out to ${rm(hourly)} an hour`,
        titleMs: hourly === undefined ? `Gaji separuh masa ${rm(salary)} sebulan` : `Gaji separuh masa bersamaan ${rm(hourly)} sejam`,
        explainEn: hourly === undefined ? `Part-time pay must be at least ${rm(MIN_HOURLY_WAGE_2026_RM)} for every hour you work. The contract doesn't say your hours, so this can't be checked.` : low ? `That's below the ${rm(MIN_HOURLY_WAGE_2026_RM)} hourly minimum (${rm(salary)} × 12 ÷ 52 ÷ ${wk} hours a week).` : `At or above the ${rm(MIN_HOURLY_WAGE_2026_RM)} hourly minimum.`,
        explainMs: hourly === undefined ? `Gaji separuh masa mesti sekurang-kurangnya ${rm(MIN_HOURLY_WAGE_2026_RM)} bagi setiap jam bekerja. Kontrak tidak menyatakan jam kerja, jadi ini tidak dapat disemak.` : low ? `Ini di bawah minimum ${rm(MIN_HOURLY_WAGE_2026_RM)} sejam (${rm(salary)} × 12 ÷ 52 ÷ ${wk} jam seminggu).` : `Sama atau melebihi minimum ${rm(MIN_HOURLY_WAGE_2026_RM)} sejam.`,
        citation: "Minimum Wages Order 2024 [P.U.(A) 376/2024]",
        ...(hourly === undefined || low ? { askEn: `How many hours a week will I work? The pay must work out to at least ${rm(MIN_HOURLY_WAGE_2026_RM)} an hour.`, askMs: `Berapa jam seminggu saya akan bekerja? Gaji mesti bersamaan sekurang-kurangnya ${rm(MIN_HOURLY_WAGE_2026_RM)} sejam.` } : {}),
      });
    } else {
      out.push({
        id: "pay_min", level: "ok",
        titleEn: `Basic salary ${rm(salary)}`, titleMs: `Gaji pokok ${rm(salary)}`,
        explainEn: `At or above the ${rm(C.minimumWageRm)} minimum wage.`, explainMs: `Sama atau melebihi gaji minimum ${rm(C.minimumWageRm)}.`,
      });
    }
  } else if (type !== "freelance") {
    out.push({
      id: "pay_missing", level: "ask",
      titleEn: "Salary not clearly written", titleMs: "Gaji tidak dinyatakan dengan jelas",
      explainEn: "Your basic pay should be written in the contract so you can claim it later.",
      explainMs: "Gaji pokok anda patut ditulis dalam kontrak supaya boleh dituntut kemudian.",
      askEn: "Could you write my basic monthly salary in the contract?", askMs: "Bolehkah gaji pokok bulanan saya ditulis dalam kontrak?",
    });
  }

  // 2. Hours and rest day
  const wk = weeklyHours(f);
  if (wk !== undefined || f.hoursPerDay !== undefined) {
    const overWeek = wk !== undefined && wk > C.ea1955MaxWeeklyHours;
    const overDay = f.hoursPerDay !== undefined && f.hoursPerDay > C.ea1955MaxDailyHours;
    out.push(
      overWeek || overDay
        ? {
            id: "hours", level: "risk",
            titleEn: `Normal hours too long${wk !== undefined ? ` (${wk} hours a week)` : ""}`, titleMs: `Waktu kerja biasa terlalu panjang${wk !== undefined ? ` (${wk} jam seminggu)` : ""}`,
            explainEn: `Normal hours can't go over ${C.ea1955MaxDailyHours} a day or ${C.ea1955MaxWeeklyHours} a week. Anything above that is overtime and must be paid.`,
            explainMs: `Waktu kerja biasa tidak boleh melebihi ${C.ea1955MaxDailyHours} jam sehari atau ${C.ea1955MaxWeeklyHours} jam seminggu. Lebihannya ialah kerja lebih masa dan mesti dibayar.`,
            citation: "Employment Act 1955 s.60A(1)",
            askEn: `Are the extra hours above ${C.ea1955MaxWeeklyHours} a week paid as overtime?`, askMs: `Adakah jam melebihi ${C.ea1955MaxWeeklyHours} seminggu dibayar sebagai kerja lebih masa?`,
          }
        : {
            id: "hours", level: "ok",
            titleEn: `Working hours${wk !== undefined ? ` (${wk} a week)` : ""}`, titleMs: `Waktu kerja${wk !== undefined ? ` (${wk} jam seminggu)` : ""}`,
            explainEn: `Within ${C.ea1955MaxDailyHours} hours a day and ${C.ea1955MaxWeeklyHours} a week.`, explainMs: `Dalam had ${C.ea1955MaxDailyHours} jam sehari dan ${C.ea1955MaxWeeklyHours} jam seminggu.`,
          }
    );
  }
  if (f.daysPerWeek !== undefined && f.daysPerWeek >= 7) {
    out.push({
      id: "rest_day", level: "risk",
      titleEn: "No rest day", titleMs: "Tiada hari rehat",
      explainEn: "You are entitled to one rest day every week.", explainMs: "Anda berhak kepada satu hari rehat setiap minggu.",
      citation: "Employment Act 1955 s.59",
      askEn: "Which day of the week is my rest day?", askMs: "Hari apakah hari rehat mingguan saya?",
    });
  }

  // 3. Overtime
  if (f.otNotPaid || (f.otRateMultiplier !== undefined && f.otRateMultiplier < 1.5)) {
    out.push({
      id: "ot", level: otCovered ? "risk" : "ask",
      titleEn: f.otNotPaid ? "Overtime is not paid" : `Overtime at ${f.otRateMultiplier}× only`,
      titleMs: f.otNotPaid ? "Kerja lebih masa tidak dibayar" : `Kerja lebih masa hanya ${f.otRateMultiplier}×`,
      explainEn: otCovered
        ? "For pay up to RM4,000, overtime must be paid at least 1.5× your hourly rate (2× on rest days, 3× on public holidays). A contract can't remove this."
        : "Your pay is above RM4,000, so the overtime rate usually follows your contract. Make sure it is written clearly.",
      explainMs: otCovered
        ? "Bagi gaji sehingga RM4,000, kerja lebih masa mesti dibayar sekurang-kurangnya 1.5× kadar sejam (2× hari rehat, 3× cuti umum). Kontrak tidak boleh menghapuskannya."
        : "Gaji anda melebihi RM4,000, jadi kadar kerja lebih masa biasanya ikut kontrak. Pastikan ia ditulis dengan jelas.",
      citation: "Employment Act 1955 s.60A(3) & First Schedule",
      askEn: "How will overtime be paid? The law sets at least 1.5× the hourly rate.", askMs: "Bagaimanakah kerja lebih masa dibayar? Undang-undang menetapkan sekurang-kurangnya 1.5× kadar sejam.",
    });
  } else if (f.otRateMultiplier !== undefined) {
    out.push({
      id: "ot", level: "ok", titleEn: `Overtime at ${f.otRateMultiplier}×`, titleMs: `Kerja lebih masa ${f.otRateMultiplier}×`,
      explainEn: "Meets the 1.5× minimum.", explainMs: "Memenuhi minimum 1.5×.",
    });
  }

  // 4. Leave
  const leave = (id: string, days: number | undefined, min: number, en: string, ms: string, cite: string) => {
    if (days === undefined) {
      out.push({
        id, level: "ask", titleEn: `${en} not stated`, titleMs: `${ms} tidak dinyatakan`,
        explainEn: `The law gives at least ${min} days a year in your first 2 years.`, explainMs: `Undang-undang memberi sekurang-kurangnya ${min} hari setahun dalam 2 tahun pertama.`,
        citation: cite, askEn: `How many days of ${en.toLowerCase()} do I get each year?`, askMs: `Berapa hari ${ms.toLowerCase()} yang saya dapat setahun?`,
      });
    } else if (days < min) {
      out.push({
        id, level: "risk", titleEn: `${en}: only ${days} days`, titleMs: `${ms}: hanya ${days} hari`,
        explainEn: `The minimum is ${min} days a year in your first 2 years of service.`, explainMs: `Minimumnya ${min} hari setahun dalam 2 tahun pertama perkhidmatan.`,
        citation: cite, askEn: `Can ${en.toLowerCase()} be at least ${min} days, as the Employment Act requires?`, askMs: `Bolehkah ${ms.toLowerCase()} sekurang-kurangnya ${min} hari, seperti dikehendaki Akta Kerja?`,
      });
    } else {
      out.push({ id, level: "ok", titleEn: `${en}: ${days} days`, titleMs: `${ms}: ${days} hari`, explainEn: `At or above the ${min}-day minimum.`, explainMs: `Sama atau melebihi minimum ${min} hari.` });
    }
  };
  if (type !== "freelance") {
    leave("annual_leave", f.annualLeaveDays, NEW_EMPLOYEE_ANNUAL_LEAVE, "Annual leave", "Cuti tahunan", "Employment Act 1955 s.60E");
    leave("sick_leave", f.sickLeaveDays, NEW_EMPLOYEE_SICK_LEAVE, "Sick leave", "Cuti sakit", "Employment Act 1955 s.60F");
  }

  // 5. Pay date
  if (f.paymentDay !== undefined) {
    out.push(
      f.paymentDay > MAX_PAY_DAY
        ? {
            id: "pay_day", level: "risk",
            titleEn: `Salary paid on day ${f.paymentDay}`, titleMs: `Gaji dibayar pada hari ke-${f.paymentDay}`,
            explainEn: `Wages must be paid within ${MAX_PAY_DAY} days after each wage period ends.`, explainMs: `Gaji mesti dibayar dalam tempoh ${MAX_PAY_DAY} hari selepas setiap tempoh gaji berakhir.`,
            citation: "Employment Act 1955 s.19", askEn: `Can salary be paid by the ${MAX_PAY_DAY}th of the following month?`, askMs: `Bolehkah gaji dibayar sebelum ${MAX_PAY_DAY} haribulan bulan berikutnya?`,
          }
        : { id: "pay_day", level: "ok", titleEn: `Salary paid by day ${f.paymentDay}`, titleMs: `Gaji dibayar sebelum hari ke-${f.paymentDay}`, explainEn: "Within the 7-day rule.", explainMs: "Dalam had 7 hari." }
    );
  }

  // 6. Notice
  const notices = (f.noticeWeeks ?? []).filter((n) => n > 0);
  if (notices.length >= 2 && Math.max(...notices) - Math.min(...notices) > 0.5) {
    out.push({
      id: "notice", level: "risk",
      titleEn: "Notice period is not the same for both sides", titleMs: "Tempoh notis tidak sama bagi kedua-dua pihak",
      explainEn: "You and the company must give the same length of notice to end the contract.", explainMs: "Anda dan syarikat mesti memberi tempoh notis yang sama untuk menamatkan kontrak.",
      citation: "Employment Act 1955 s.12(2)",
      askEn: "Can the notice period be the same for me and for the company?", askMs: "Bolehkah tempoh notis sama untuk saya dan untuk syarikat?",
    });
  }

  // 7. Deductions, bonds, restraints
  if (f.penaltyDeduction) {
    out.push({
      id: "deduction", level: "risk",
      titleEn: "Fines or salary cuts", titleMs: "Denda atau potongan gaji",
      explainEn: "An employer may only deduct what the law allows (EPF, SOCSO, tax, advances, overpayment, or what you agreed in writing for your benefit). Fines for lateness or mistakes are generally not allowed.",
      explainMs: "Majikan hanya boleh membuat potongan yang dibenarkan undang-undang (KWSP, PERKESO, cukai, pendahuluan, lebihan bayaran, atau yang anda setuju secara bertulis untuk faedah anda). Denda kerana lewat atau kesilapan secara amnya tidak dibenarkan.",
      citation: "Employment Act 1955 s.24",
      askEn: "Can the clause on fines or salary deductions be removed?", askMs: "Bolehkah klausa denda atau potongan gaji dibuang?",
    });
  }
  if (f.trainingBondRm !== undefined && f.trainingBondRm > 0) {
    out.push({
      id: "bond", level: "ask",
      titleEn: `Training bond ${rm(f.trainingBondRm)}`, titleMs: `Bon latihan ${rm(f.trainingBondRm)}`,
      explainEn: "You may have to pay this if you leave early. Check what training it covers and whether it goes down each month you stay.",
      explainMs: "Anda mungkin perlu membayarnya jika berhenti awal. Semak latihan apa yang dilindungi dan sama ada jumlahnya berkurang setiap bulan anda kekal.",
      askEn: `What training does the ${rm(f.trainingBondRm)} bond cover, and does the amount reduce over time?`,
      askMs: `Latihan apakah yang dilindungi bon ${rm(f.trainingBondRm)} ini, dan adakah jumlahnya berkurang dari semasa ke semasa?`,
    });
  }
  if (f.nonCompeteMonths !== undefined && f.nonCompeteMonths > 0) {
    out.push({
      id: "non_compete", level: "ask",
      titleEn: `Can't join a competitor for ${f.nonCompeteMonths} months`, titleMs: `Tidak boleh bekerja dengan pesaing selama ${f.nonCompeteMonths} bulan`,
      explainEn: "In Malaysia, a promise not to work in your trade after you leave is generally void. It still helps to ask for it to be removed.",
      explainMs: "Di Malaysia, janji untuk tidak bekerja dalam bidang anda selepas berhenti secara amnya tidak sah. Namun elok minta ia dibuang.",
      citation: "Contracts Act 1950 s.28",
      askEn: "Can the non-compete clause after I leave be removed?", askMs: "Bolehkah klausa larangan bersaing selepas saya berhenti dibuang?",
    });
  }
  if (f.probationMonths !== undefined && f.probationMonths > 6) {
    out.push({
      id: "probation", level: "ask",
      titleEn: `Long probation (${f.probationMonths} months)`, titleMs: `Tempoh percubaan panjang (${f.probationMonths} bulan)`,
      explainEn: "The law sets no limit, but 3 to 6 months is common. Your leave, overtime and EPF rights still apply during probation.",
      explainMs: "Undang-undang tidak menetapkan had, tetapi 3 hingga 6 bulan adalah biasa. Hak cuti, kerja lebih masa dan KWSP anda tetap terpakai semasa percubaan.",
      askEn: "When and how will I be confirmed after probation?", askMs: "Bila dan bagaimana saya akan disahkan jawatan selepas percubaan?",
    });
  }

  // 8. EPF / SOCSO
  if (type !== "freelance" && (!f.epfMentioned || !f.socsoMentioned)) {
    out.push({
      id: "epf_socso", level: "ask",
      titleEn: `${!f.epfMentioned ? "EPF" : ""}${!f.epfMentioned && !f.socsoMentioned ? " and " : ""}${!f.socsoMentioned ? "SOCSO" : ""} not mentioned`,
      titleMs: `${!f.epfMentioned ? "KWSP" : ""}${!f.epfMentioned && !f.socsoMentioned ? " dan " : ""}${!f.socsoMentioned ? "PERKESO" : ""} tidak disebut`,
      explainEn: "Employers must register employees and pay their share every month. Ask to have it written down.",
      explainMs: "Majikan mesti mendaftar pekerja dan membayar caruman setiap bulan. Minta ia ditulis dalam kontrak.",
      citation: "EPF Act 1991; SOCSO Act 1969",
      askEn: "Will I be registered for EPF and SOCSO from my first month?", askMs: "Adakah saya didaftarkan dengan KWSP dan PERKESO dari bulan pertama?",
    });
  }

  const order: Record<ContractLevel, number> = { risk: 0, ask: 1, ok: 2 };
  const findings = out.sort((a, b) => order[a.level] - order[b.level]);
  const counts = { risk: 0, ask: 0, ok: 0 } as Record<ContractLevel, number>;
  findings.forEach((x) => counts[x.level]++);
  return { findings, counts, verdict: counts.risk ? "risk" : counts.ask ? "ask" : "ok" };
}

// ---------------- text → facts (works offline; the live route lets ILMU fill the gaps) ----------------

const NUM = String.raw`(?<![\d.,+\-])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\da-z]|[.,]\d|[.,]{2})`;
const toNum = (s?: string) => (s === undefined ? undefined : Number(s.replace(/,/g, "")));
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, lapan: 8, sembilan: 9, sepuluh: 10 };
const n = (s?: string) => (s === undefined ? undefined : WORD_NUM[s.toLowerCase()] ?? toNum(s));
const NW = "(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|satu|dua|tiga|empat|lima|enam|tujuh|lapan|sembilan|sepuluh)";

function first(text: string, patterns: RegExp[]): RegExpExecArray | null {
  for (const p of patterns) {
    const m = p.exec(text);
    if (m) return m;
  }
  return null;
}

/** Hours between e.g. "9.00 a.m. to 7.00 p.m.", minus a stated 1-hour break. */
function hoursFromRange(t: string): number | undefined {
  const m = /(\d{1,2})(?:[.:](\d{2}))?\s*(a\.?m\.?|pagi)\s*(?:to|until|till|-|–|hingga|sehingga|sampai)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(p\.?m\.?|petang|malam)/i.exec(t);
  if (!m) return undefined;
  const start = Number(m[1]) % 12 + Number(m[2] ?? 0) / 60;
  const end = (Number(m[4]) % 12) + 12 + Number(m[5] ?? 0) / 60;
  let h = end - start;
  const brk = /(1|one|satu)\s*(?:-|\s)?(hour|jam)\s*(?:of\s*)?(lunch|break|meal|rehat|makan)/i.test(t) || /(lunch|rehat)[^.]{0,30}(1|one|satu)\s*(hour|jam)/i.test(t);
  if (brk) h -= 1;
  return h > 0 && h < 24 ? Math.round(h * 10) / 10 : undefined;
}

/** Chinese numerals in contracts: 五, 六, 十, 十二, 两 … (digits pass through). */
const ZH_DIGIT: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const ZN = "(\\d{1,3}(?:\\.\\d)?|[一二两兩三四五六七八九十]{1,3})";
function zhNum(s?: string): number | undefined {
  if (s === undefined) return undefined;
  if (/^\d/.test(s)) return Number(s);
  if (s === "十") return 10;
  const m = /^([一二两兩三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? ZH_DIGIT[m[1]] : 1) * 10 + (m[2] ? ZH_DIGIT[m[2]] : 0);
  return s.length === 1 ? ZH_DIGIT[s] : undefined;
}

/** Facts from a contract written in Chinese (fills only what the English/Malay rules missed). */
function extractChineseFacts(t: string, f: ContractFacts) {
  if (!/[\u4e00-\u9fff]/.test(t)) return;
  if (!f.employmentType) {
    if (/兼职|兼職|散工|临时工/.test(t)) f.employmentType = "part_time";
    else if (/自由职业|自由職業|承包/.test(t)) f.employmentType = "freelance";
    else if (/实习|實習/.test(t)) f.employmentType = "intern";
  }
  const num = (re: RegExp) => toNum(re.exec(t)?.[1]);
  f.hourlyRateRm ??= num(new RegExp(`(?:时薪|時薪|每小时|每小時|一小时)[^0-9.,+\\-]{0,8}?(?:RM|令吉)?\\s*${NUM}`, "i")) ?? num(new RegExp(`(?:RM|令吉)\\s*${NUM}\\s*(?:/|每)\\s*(?:小时|小時)`, "i"));
  f.monthlySalaryRm ??= num(new RegExp(`(?:底薪|月薪|基本薪金|基本工资|基本薪水|薪水|薪金|工资|工資)[^0-9]{0,12}?(?:RM|令吉)\\s?${NUM}`)) ?? num(new RegExp(`(?:每月|每个月)\\s*(?:RM|令吉)\\s?${NUM}`));
  if (f.hourlyRateRm !== undefined && f.monthlySalaryRm === f.hourlyRateRm) f.monthlySalaryRm = undefined;
  f.hoursPerDay ??= zhNum(new RegExp(`(?:每天|每日|一天)(?:工作)?\\s*${ZN}\\s*(?:个)?(?:小时|小時)`).exec(t)?.[1]) ?? zhNum(new RegExp(`${ZN}\\s*(?:小时|小時)\\s*/\\s*天`).exec(t)?.[1]);
  f.hoursPerWeek ??= zhNum(new RegExp(`(?:每周|每週|每星期|一周)(?:工作)?\\s*${ZN}\\s*(?:个)?(?:小时|小時)`).exec(t)?.[1]);
  f.daysPerWeek ??= zhNum(new RegExp(`(?:每周|每週|每星期|一周|一星期)(?:工作)?\\s*${ZN}\\s*天`).exec(t)?.[1]);
  if (/加班费?(?:已)?(?:包含|包括)在|(?:薪水|工资|底薪|月薪)(?:已)?(?:包含|包括)加班|不(?:另)?(?:付|支付|给)加班费|没有加班费|无加班费|加班(?:费)?(?:将)?不(?:会)?(?:另外)?(?:支)?付/.test(t)) f.otNotPaid = true;
  f.otRateMultiplier ??= toNum(/加班[^。]{0,20}?(\d(?:\.\d)?)\s*倍/.exec(t)?.[1]);
  f.annualLeaveDays ??= zhNum(new RegExp(`年假[^0-9一二两三四五六七八九十。]{0,6}${ZN}\\s*天`).exec(t)?.[1]);
  f.sickLeaveDays ??= zhNum(new RegExp(`病假[^0-9一二两三四五六七八九十。]{0,6}${ZN}\\s*天`).exec(t)?.[1]);
  f.probationMonths ??= zhNum(new RegExp(`试用期[^0-9一二两三四五六七八九十。]{0,6}${ZN}\\s*个?月`).exec(t)?.[1]);
  const pay = /(?:每月|下个月|下個月|次月)\s*(\d{1,2})\s*(?:号|號|日)/.exec(t);
  if (pay && f.paymentDay === undefined) f.paymentDay = Number(pay[1]);
  if (!f.noticeWeeks) {
    const out: number[] = [];
    for (const m of t.matchAll(new RegExp(`${ZN}\\s*(个月|個月|星期|周|週|天)(?:的)?(?:书面|書面)?(?:通知|通知期)`, "g"))) {
      const v = zhNum(m[1]);
      if (v === undefined) continue;
      out.push(Math.round((/月/.test(m[2]) ? v * 4.33 : m[2] === "天" ? v / 7 : v) * 10) / 10);
    }
    if (out.length) f.noticeWeeks = out;
  }
  if (/(?:迟到|遲到|犯错|犯錯|弄坏|损坏|損壞|旷工)[^。]{0,20}扣|罚款|罰款/.test(t)) f.penaltyDeduction = true;
  const nc = new RegExp(`(?:竞争对手|競爭對手|同行|同类公司)[^。]{0,40}?${ZN}\\s*(个月|個月|年)`).exec(t);
  if (nc && /离职|離職|辞职|辭職|终止|終止/.test(t)) {
    const v = zhNum(nc[1]);
    if (v !== undefined) f.nonCompeteMonths = /年/.test(nc[2]) ? v * 12 : v;
  }
  if (/公积金|公積金/.test(t)) f.epfMentioned = true;
  if (/社险|社險|社会保险|社會保險|社保/.test(t)) f.socsoMentioned = true;
}

export function extractContractFacts(raw: string): ContractFacts {
  const t = raw.replace(/\s+/g, " ");
  const f: ContractFacts = {};

  if (/part[- ]?time|separuh masa|sambilan/i.test(t)) f.employmentType = "part_time";
  else if (/freelanc|independent contractor|pekerja bebas|kontraktor bebas/i.test(t)) f.employmentType = "freelance";
  else if (/\bintern(ship)?\b|latihan industri|praktikal|pelatih/i.test(t)) f.employmentType = "intern";
  else if (/\bfull[- ]time\b|sepenuh masa|全职|全職/i.test(t)) f.employmentType = "full_time";

  f.monthlySalaryRm = toNum(
    first(t, [
      new RegExp(`(?:basic (?:monthly )?salary|monthly salary|gaji pokok|gaji bulanan|basic pay)[^0-9]{0,40}?RM\\s?${NUM}`, "i"),
      new RegExp(`RM\\s?${NUM}\\s*(?:per month|a month|monthly|sebulan)`, "i"),
      new RegExp(`(?:salary|gaji|remuneration|allowance|elaun)[^0-9]{0,40}?RM\\s?${NUM}`, "i"),
    ])?.[1]
  );
  f.hourlyRateRm = toNum(first(t, [new RegExp(`RM\\s?${NUM}\\s*(?:per hour|an hour|/\\s?(?:hr|hour|jam)|sejam)`, "i")])?.[1]);
  if (f.hourlyRateRm !== undefined && f.monthlySalaryRm === f.hourlyRateRm) f.monthlySalaryRm = undefined;

  f.hoursPerDay = n(first(t, [new RegExp(`${NW}\\s*(?:working\\s*)?(?:hours|hrs|jam)\\s*(?:per day|a day|daily|sehari)`, "i")])?.[1]) ?? hoursFromRange(t);
  f.hoursPerWeek = n(first(t, [new RegExp(`${NW}\\s*(?:working\\s*)?(?:hours|hrs|jam)\\s*(?:per week|a week|weekly|seminggu)`, "i")])?.[1]);
  f.daysPerWeek = n(first(t, [new RegExp(`${NW}\\s*(?:working\\s*)?(?:days|hari)\\s*(?:per week|a week|weekly|seminggu|in a week)`, "i")])?.[1]);
  if (f.daysPerWeek === undefined || Number.isNaN(f.daysPerWeek)) {
    f.daysPerWeek = /(monday|isnin)\s*(?:to|-|–|hingga|sehingga)\s*(sunday|ahad)/i.test(t) ? 7 : /(monday|isnin)\s*(?:to|-|–|hingga|sehingga)\s*(saturday|sabtu)/i.test(t) ? 6 : /(monday|isnin)\s*(?:to|-|–|hingga|sehingga)\s*(friday|jumaat)/i.test(t) ? 5 : undefined;
  }

  if (
    /(not|no|tidak|tiada)\s+(?:be\s+)?(?:entitled to\s+|eligible for\s+|paid\s+(?:for\s+)?|dibayar\s+)?(?:any\s+)?(overtime|OT\b|kerja lebih masa)/i.test(t) ||
    /(salary|gaji|pay)[^.]{0,60}(inclusive of|includes?|termasuk)[^.]{0,30}(overtime|OT\b|kerja lebih masa)/i.test(t) ||
    /(overtime|OT\b|kerja lebih masa)[^.]{0,40}(will not|shall not|tidak akan|tidak)\s*(be\s*)?(paid|compensated|dibayar)/i.test(t)
  )
    f.otNotPaid = true;
  f.otRateMultiplier = toNum(first(t, [/(?:overtime|OT|kerja lebih masa)[^.]{0,60}?(\d(?:\.\d{1,2})?)\s*(?:x|×|times|kali)/i, /(\d(?:\.\d{1,2})?)\s*(?:x|×|times|kali)[^.]{0,40}(?:overtime|OT|kerja lebih masa)/i])?.[1]);

  f.annualLeaveDays = n(first(t, [new RegExp(`${NW}\\s*\\(?\\d*\\)?\\s*(?:working\\s*)?days?['’]?\\s*(?:of\\s*)?(?:paid\\s*)?annual leave`, "i"), new RegExp(`${NW}\\s*hari\\s*cuti tahunan`, "i"), new RegExp(`(?:annual leave|cuti tahunan)(?:(?!\\b(?:and|dan|sick|sakit)\\b)[^0-9.]){0,40}${NW}\\s*(?:working\\s*)?(?:days|hari)`, "i")])?.[1]);
  f.sickLeaveDays = n(first(t, [new RegExp(`${NW}\\s*\\(?\\d*\\)?\\s*days?['’]?\\s*(?:of\\s*)?(?:paid\\s*)?(?:sick|medical) leave`, "i"), new RegExp(`${NW}\\s*hari\\s*cuti sakit`, "i"), new RegExp(`(?:sick leave|medical leave|cuti sakit)(?:(?!\\b(?:and|dan|annual|tahunan)\\b)[^0-9.]){0,40}${NW}\\s*(?:working\\s*)?(?:days|hari)`, "i")])?.[1]);
  f.probationMonths = n(first(t, [new RegExp(`(?:probation(?:ary)?|percubaan)[^0-9.]{0,40}${NW}\\s*(?:\\(\\d+\\)\\s*)?(?:months|bulan)`, "i"), new RegExp(`${NW}\\s*(?:\\(\\d+\\)\\s*)?(?:months|bulan)['’]?\\s*(?:probation|percubaan)`, "i")])?.[1]);

  const notice: number[] = [];
  const nre = new RegExp(`${NW}\\s*(?:\\(\\d+\\)\\s*)?(weeks?|months?|minggu|bulan|days?|hari)['’]?\\s*(?:written\\s*|prior\\s*)?(?:notice|notis)`, "gi");
  for (const m of t.matchAll(nre)) {
    const v = n(m[1]);
    if (v === undefined) continue;
    const unit = m[2].toLowerCase();
    notice.push(Math.round((unit.startsWith("month") || unit === "bulan" ? v * 4.33 : unit.startsWith("day") || unit === "hari" ? v / 7 : v) * 10) / 10);
  }
  if (notice.length) f.noticeWeeks = notice;

  const pd = first(t, [
    /(?:salary|wages?|gaji)[^.]{0,80}?(?:on or before|before|by|not later than|on|pada|sebelum|selewat-lewatnya)\s*(?:the\s*)?(\d{1,2})(?:st|nd|rd|th|hb|haribulan)?\s*(?:day\s*)?(?:of\s*)?(?:the\s*)?(?:following|next|subsequent|bulan berikutnya|bulan)/i,
  ]);
  f.paymentDay = toNum(pd?.[1]);

  if (
    /(deduct|deduction|potong|potongan)[^.]{0,80}(late|lateness|mistake|error|damage|loss|absence|lewat|kesilapan|kerosakan|kerugian)/i.test(t) ||
    /\b(fine|fined|penalty of RM|denda)\b/i.test(t) ||
    /(forfeit|lucut)[^.]{0,40}(salary|wages|gaji)/i.test(t)
  )
    f.penaltyDeduction = true;
  f.trainingBondRm = toNum(first(t, [new RegExp(`(?:training bond|bond|bon latihan|bon)[^0-9]{0,60}?RM\\s?${NUM}`, "i")])?.[1]);
  const nc = first(t, [
    new RegExp(`(?:compet|competitor|similar business|rival|pesaing|perniagaan yang sama)[^.]{0,120}?${NW}\\s*(?:\\(\\d+\\)\\s*)?(months?|years?|bulan|tahun)`, "i"),
  ]);
  if (nc && /(after|upon|following|selepas)[^.]{0,40}(termination|leav|resign|berhenti|tamat)/i.test(t)) {
    const v = n(nc[1]);
    if (v !== undefined) f.nonCompeteMonths = /year|tahun/i.test(nc[2]) ? v * 12 : v;
  }
  f.epfMentioned = /\b(EPF|KWSP|Employees Provident Fund|Kumpulan Wang Simpanan Pekerja)\b/i.test(t);
  f.socsoMentioned = /\b(SOCSO|PERKESO|EIS|SIP|Social Security)\b/i.test(t);
  extractChineseFacts(t, f);

  for (const key of Object.keys(f) as (keyof ContractFacts)[]) {
    if (!validContractFact(key, f[key])) delete f[key];
  }
  return f;
}

const CONTRACT_FACT_LIMITS = {
  monthlySalaryRm: 10_000_000, hourlyRateRm: 100_000, hoursPerDay: 24, hoursPerWeek: 168,
  daysPerWeek: 7, otRateMultiplier: 100, annualLeaveDays: 366, sickLeaveDays: 366,
  probationMonths: 120, paymentDay: 31, trainingBondRm: 10_000_000, nonCompeteMonths: 1_200,
} satisfies Partial<Record<keyof ContractFacts, number>>;

function validContractFact(key: string, value: unknown): boolean {
  if (Object.hasOwn(CONTRACT_FACT_LIMITS, key)) {
    const max = CONTRACT_FACT_LIMITS[key as keyof typeof CONTRACT_FACT_LIMITS];
    return typeof value === "number" && Number.isFinite(value) && value >= (key === "paymentDay" ? 1 : 0) && value <= max
      && (!(key === "paymentDay" || key === "daysPerWeek") || Number.isInteger(value));
  }
  switch (key) {
    case "employmentType":
      return ["full_time", "part_time", "freelance", "intern", "contract"].some((type) => type === value);
    case "noticeWeeks":
      return Array.isArray(value) && value.length > 0 && value.length <= 40
        && value.every((weeks) => typeof weeks === "number" && Number.isFinite(weeks) && weeks >= 0 && weeks <= 520);
    case "otNotPaid":
    case "penaltyDeduction":
    case "epfMentioned":
    case "socsoMentioned":
      return typeof value === "boolean";
    default:
      return false;
  }
}

/** Only pass model facts corroborated for the same field by the contract reader. */
export function guardContractFacts(facts: Record<string, unknown>, text: string): ContractFacts {
  const evidence = extractContractFacts(text);
  const out: ContractFacts = {};
  for (const [key, value] of Object.entries(facts)) {
    if (!validContractFact(key, value) || !Object.hasOwn(evidence, key)) continue;
    const found = evidence[key as keyof ContractFacts];
    if (Array.isArray(found) && Array.isArray(value)) {
      if (found.length === value.length && found.every((period, index) => period === value[index])) out.noticeWeeks = found;
    } else if (found === value) {
      (out as Record<string, unknown>)[key] = found;
    }
  }
  return out;
}
