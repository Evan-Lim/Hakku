// One-prompt agent orchestrator (pure, no network): understand → clarify → calculate →
// route → draft formal BM → prefill plan → hand off to the user for login/review/submit.
// Used directly by /api/agent (demo + as the base for live) and by browserBridge on the
// static Netlify export, so the demo works with or without a server.
//
// Money rules (QA 28 Nov):
// - totalRm only counts what is confirmed or likely. Anything that depends on an outcome
//   (a suspension inquiry, an opt-out we haven't seen) is "conditional" and kept in conditionalRm.
// - The 7-day Act 872 rule only applies when no payment period was agreed.
// - A suspended rider is never told "nothing looks underpaid".

import { STATUTORY_CONSTANTS_2026 } from "@/data/statutory-2026/rules";
import { auditEmployeePayroll } from "@/lib/engines/payrollEngine";
import { auditGigCase } from "@/lib/engines/gigEngine";
import { auditPartTimePay, MIN_HOURLY_WAGE_2026_RM } from "@/lib/engines/partTimeEngine";
import { calculateStampDuty2026 } from "@/lib/engines/stampDutyEngine";
import type { GigCaseInput, PayrollEmployeeInput } from "@/lib/engines/types";
import type { AgentCaseType, AgentFacts, AgentFinding, AgentLanguage, AgentRequest, AgentResponse, AgentStep, PortalId } from "./types";
import { applyAnswers, buildQuestions, classifyCase, detectLanguage, extractFacts, hasNegativeNumber, invalidAnswerKeys, missingFacts, OT } from "./understand";
import { buildFillPlan, rmText, routeAgencies } from "./portals";
import { buildFormalBmReport, partyOrPlaceholder } from "./report";
import { readPartTimeUpdate } from "./answers";

export const AGENT_DISCLAIMER_MS =
  "Kiraan dibuat oleh enjin Hakku berdasarkan maklumat anda, bukan oleh AI. Ini panduan, bukan nasihat undang-undang. Anda sendiri yang log masuk, menyemak dan menghantar aduan.";

const round2 = (n: number) => Math.round(n * 100) / 100;

const NEGATIVE_WARNING: Record<AgentLanguage, string> = {
  en: "Amounts and hours can't be negative, so we left that number out. Please type it again as 0 or more.",
  ms: "Jumlah dan jam tidak boleh negatif, jadi nombor itu tidak digunakan. Sila taip semula sebagai 0 atau lebih.",
  zh: "金额和时数不能是负数，所以那个数字没有被采用。请重新输入 0 或以上的数字。",
  ta: "தொகையும் மணி நேரமும் எதிர்மறையாக இருக்க முடியாது, எனவே அந்த எண் பயன்படுத்தப்படவில்லை. 0 அல்லது அதற்கு மேல் மீண்டும் உள்ளிடவும்.",
};

function steps(stage: "clarify" | "handoff"): AgentStep[] {
  const ids: AgentStep["id"][] = ["understand", "clarify", "calculate", "route", "draft", "prefill", "handoff"];
  if (stage === "clarify") return ids.map((id) => ({ id, status: id === "understand" ? "done" : id === "clarify" ? "needs_input" : "pending" }));
  return ids.map((id) => ({ id, status: id === "handoff" ? "needs_input" : "done" }));
}

function labourOrdinanceName(j?: AgentFacts["jurisdiction"], bm = false): string {
  if (j === "sabah") return bm ? "Ordinan Buruh (Sabah Bab 67)" : "Sabah Labour Ordinance (Cap. 67)";
  if (j === "sarawak") return bm ? "Ordinan Buruh (Sarawak Bab 76)" : "Sarawak Labour Ordinance (Cap. 76)";
  return bm ? "Akta Kerja 1955" : "Employment Act 1955 (Act 265)";
}

function employeeFindings(f: AgentFacts): AgentFinding[] {
  const out: AgentFinding[] = [];
  const ordEn = labourOrdinanceName(f.jurisdiction, false);
  const ordMs = labourOrdinanceName(f.jurisdiction, true);
  if ((f.unpaidSalaryMonths ?? 0) > 0 && (f.basicSalaryRm ?? 0) > 0) {
    const months = f.unpaidSalaryMonths!;
    const monthly = (f.basicSalaryRm ?? 0) + (f.fixedAllowanceRm ?? 0);
    const owed = round2(monthly * months);
    const sec = f.jurisdiction === "sabah" ? "s.108" : f.jurisdiction === "sarawak" ? "s.109" : "s.19";
    out.push({
      level: "verified",
      titleMs: `Gaji tidak dibayar (${months} bulan)`,
      titleEn: `Unpaid salary (${months} ${months === 1 ? "month" : "months"})`,
      amountRm: owed,
      workingMs: `Gaji bulanan anda ialah ${rmText(monthly)} dan belum dibayar bagi ${months} bulan (${rmText(monthly)} × ${months} = ${rmText(owed)}). Di bawah ${sec} ${ordMs}, gaji mesti dibayar tidak lewat daripada hari ke-7 selepas tempoh gaji berakhir.`,
      workingEn: `Your monthly pay is ${rmText(monthly)} and ${months} ${months === 1 ? "month has" : "months have"} not been paid (${rmText(monthly)} × ${months} = ${rmText(owed)}). Under ${sec} of the ${ordEn}, wages must be paid within 7 days after the wage period ends.`,
      citation: `${ordEn}, ${sec}`,
    });
  } else if ((f.unpaidSalaryRm ?? 0) > 0) {
    const owed = round2(f.unpaidSalaryRm!);
    const sec = f.jurisdiction === "sabah" ? "s.108" : f.jurisdiction === "sarawak" ? "s.109" : "s.19";
    out.push({
      level: "verified",
      titleMs: "Gaji tidak dibayar",
      titleEn: "Unpaid salary",
      amountRm: owed,
      workingMs: `Anda menyatakan majikan belum membayar gaji berjumlah ${rmText(owed)}. Di bawah ${sec} ${ordMs}, gaji mesti dibayar tidak lewat daripada hari ke-7 selepas tempoh gaji berakhir.`,
      workingEn: `You reported unpaid wages of ${rmText(owed)}. Under ${sec} of the ${ordEn}, wages must be paid within 7 days after the wage period ends.`,
      citation: `${ordEn}, ${sec}`,
    });
  }

  if ((f.firedWithoutNotice) && (f.basicSalaryRm ?? 0) > 0) {
    const yrs = f.yearsOfService ?? 0;
    const weeks = yrs >= 5 ? 8 : yrs >= 2 ? 6 : 4;
    const monthly = (f.basicSalaryRm ?? 0) + (f.fixedAllowanceRm ?? 0);
    const noticePay = round2(((monthly * 12) / 52) * weeks);
    const sec = f.jurisdiction === "sabah" ? "s.10" : f.jurisdiction === "sarawak" ? "s.11" : "s.12";
    out.push({
      level: "verified",
      titleMs: `Ganti notis pemberhentian tanpa notis (${weeks} minggu)`,
      titleEn: `Termination notice pay in lieu (${weeks} weeks)`,
      amountRm: noticePay,
      workingMs: `Dengan tempoh perkhidmatan ${yrs} tahun, tempoh notis statutori ialah ${weeks} minggu (${rmText(monthly)} × 12 ÷ 52 × ${weeks} minggu = ${rmText(noticePay)}) di bawah ${sec} ${ordMs}.`,
      workingEn: `With ${yrs} years of service, the statutory notice period is ${weeks} weeks (${rmText(monthly)} × 12 ÷ 52 × ${weeks} weeks = ${rmText(noticePay)}) under ${sec} of the ${ordEn}.`,
      citation: `${ordEn}, ${sec}`,
    });
    // Termination benefits (Employment (Termination and Lay-Off Benefits) Regulations 1980):
    // 12+ months' service and not dismissed for misconduct. 10 / 15 / 20 days' pay per year of service.
    const covered = monthly <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm || f.manualOrDriver === true;
    if (yrs >= 1 && covered) {
      const perYear = yrs >= 5 ? 20 : yrs >= 2 ? 15 : 10;
      const orp = round2((f.basicSalaryRm ?? 0) / 26);
      const tb = round2(orp * perYear * yrs);
      out.push({
        level: "conditional",
        titleMs: `Faedah penamatan (${perYear} hari gaji bagi setiap tahun)`,
        titleEn: `Termination benefits (${perYear} days' pay per year)`,
        amountRm: tb,
        workingMs: `Jika anda diberhentikan bukan kerana salah laku (contohnya lebihan pekerja atau tanpa sebab), anda berhak ${perYear} hari gaji bagi setiap tahun perkhidmatan: ${rmText(orp)} × ${perYear} hari × ${yrs} tahun = ${rmText(tb)}. Ini tidak dikira dalam jumlah sehingga sebab pemberhentian disahkan.`,
        workingEn: `If you were let go for a reason other than misconduct (for example redundancy, or no reason given), you're owed ${perYear} days' pay for each year of service: ${rmText(orp)} × ${perYear} days × ${yrs} years = ${rmText(tb)}. It's kept out of the total until the reason for dismissal is clear.`,
        citation: "Employment (Termination and Lay-Off Benefits) Regulations 1980, reg. 6; Employment Act 1955 s.60J",
      });
    }
  }
  if ((f.basicSalaryRm ?? 0) > 0) {
    const otCovered = (f.basicSalaryRm ?? 0) <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm || f.manualOrDriver === true;
    const base: PayrollEmployeeInput = {
      id: "agent", name: "Pengadu", citizenship: "citizen", ageGroup: "under_60",
      basicSalaryRm: f.basicSalaryRm ?? 0, fixedAllowanceRm: f.fixedAllowanceRm ?? 0, commissionOrBonusRm: 0,
      // Rest-day and public-holiday hours are paid by the day under s.60(3) and s.60D(3), not at 1.5×,
      // so they're never folded into the normal-day OT figure.
      normalDailyHours: 8, normalOtHours: f.otHours ?? 0, restDayHours: 0, publicHolidayHours: 0,
      lindung24JamOptOut: f.optedOutLindung ?? false,
    };
    // Pass 1: what the law expects. Pass 2: compare against what the user says was paid;
    // anything the user didn't mention is assumed correct so we never invent a shortfall.
    const expected = auditEmployeePayroll(base).expected;
    const lindungIfEnrolled = auditEmployeePayroll({ ...base, lindung24JamOptOut: false }).expected.lindung24JamEmployeeRm;
    const declared = {
      basicPaidRm: base.basicSalaryRm, allowancePaidRm: base.fixedAllowanceRm,
      otPaidRm: f.otPaidRm ?? expected.otPayRm,
      epfEmployeeDeductedRm: expected.epfEmployeeRm, epfEmployerContributedRm: expected.epfEmployerRm,
      socsoEmployeeDeductedRm: expected.socsoEmployeeRm, socsoEmployerContributedRm: expected.socsoEmployerRm,
      eisEmployeeDeductedRm: expected.eisEmployeeRm, eisEmployerContributedRm: expected.eisEmployerRm,
      lindung24JamDeductedRm: f.optedOutLindung ? f.lindungDeductedRm ?? lindungIfEnrolled : expected.lindung24JamEmployeeRm,
      netPaidRm: expected.netPayRm,
    };
    const audit = auditEmployeePayroll({ ...base, declaredPayslip: declared });
    const POTENTIAL = new Set(["MIN_WAGE_BELOW_1700", "LINDUNG_24JAM_MISMATCH"]);
    for (const x of audit.findings.filter((item) => item.severity !== "pass" && item.varianceRm > 0)) {
      const isOt = x.code === "OT_VARIANCE";
      if (isOt && !otCovered) {
        out.push({
          level: "conditional" as const,
          titleMs: "Kerja lebih masa: semak sama ada Akta Kerja terpakai", titleEn: "Overtime: check whether the Employment Act applies",
          amountRm: round2(x.varianceRm),
          workingMs: `Gaji pokok anda ${rmText(f.basicSalaryRm ?? 0)} melebihi RM4,000. Kadar OT statutori hanya terpakai di atas RM4,000 jika anda pekerja manual atau pemandu (Jadual Pertama, perenggan 2). Jika tidak, kadar OT ikut kontrak anda. Kiraan statutori ialah ${rmText(x.varianceRm)} lebih daripada yang dibayar.`,
          workingEn: `Your basic pay of ${rmText(f.basicSalaryRm ?? 0)} is above RM4,000. The statutory OT rate only applies above RM4,000 if you do manual work or drive (First Schedule, para 2). Otherwise your contract sets the OT rate. The statutory figure would be ${rmText(x.varianceRm)} more than you were paid.`,
          citation: `${ordEn}, First Schedule para 2 & s.60A`,
        });
      } else {
        out.push({
          level: POTENTIAL.has(x.code) ? ("potential" as const) : ("verified" as const),
          titleMs: isOt ? "Kerja lebih masa tidak dibayar sepenuhnya" : x.titleBm,
          titleEn: isOt ? "Overtime not paid in full" : x.titleEn,
          amountRm: round2(x.varianceRm),
          workingMs: x.detailBm, workingEn: x.detailEn, citation: `${x.citation.act}, ${x.citation.section}`,
        });
      }
    }
  }
  // Rest-day (s.60(3)) and public-holiday (s.60D(3)) work, monthly-rated, normal day = 8 hours.
  // Hours are split into days of up to 8; a single day is the usual case ("8 hours on my rest day").
  if (((f.restDayHours ?? 0) > 0 || (f.publicHolidayHours ?? 0) > 0) && (f.basicSalaryRm ?? 0) > 0) {
    const monthly = f.basicSalaryRm ?? 0;
    const covered = monthly <= STATUTORY_CONSTANTS_2026.ea1955OtWageCeilingRm || f.manualOrDriver === true;
    const orp = round2(monthly / 26);
    const hrp = round2(orp / 8);
    const days = (h: number) => {
      const out: number[] = [];
      let left = h;
      while (left > 0 && out.length < 31) {
        out.push(Math.min(left, 8));
        left -= 8;
      }
      return out;
    };
    const parts: { en: string; ms: string; amt: number }[] = [];
    const rd = f.restDayHours ?? 0;
    if (rd > 0) {
      let amt = 0;
      for (const h of days(rd)) amt += h <= 4 ? orp / 2 : orp;
      amt = round2(amt);
      const nd = days(rd).length;
      parts.push({
        amt,
        en: `Rest day: ${rd} hours${nd > 1 ? ` (counted as ${nd} days of up to 8 hours)` : ""}. Up to 4 hours a day is half a day's pay, more than 4 hours is one day's pay (ORP ${rmText(orp)}): ${rmText(amt)}.`,
        ms: `Hari rehat: ${rd} jam${nd > 1 ? ` (dikira sebagai ${nd} hari, sehingga 8 jam sehari)` : ""}. Sehingga 4 jam sehari dibayar ½ hari gaji, lebih 4 jam dibayar 1 hari gaji (KGB ${rmText(orp)}): ${rmText(amt)}.`,
      });
    }
    const ph = f.publicHolidayHours ?? 0;
    if (ph > 0) {
      const nd = days(ph).length;
      const amt = round2(nd * 2 * orp);
      parts.push({
        amt,
        en: `Public holiday: ${ph} hours${nd > 1 ? ` (${nd} days)` : ""}. Each holiday worked is paid 2 extra days' pay on top of your salary (2 × ${rmText(orp)}): ${rmText(amt)}.`,
        ms: `Cuti umum: ${ph} jam${nd > 1 ? ` (${nd} hari)` : ""}. Setiap hari cuti umum yang bekerja dibayar 2 hari gaji tambahan selain gaji bulanan (2 × ${rmText(orp)}): ${rmText(amt)}.`,
      });
    }
    const total = round2(parts.reduce((a, x) => a + x.amt, 0));
    const sure = covered && f.specialDayUnpaid === true;
    out.push({
      level: sure ? "verified" : "conditional",
      titleMs: "Bayaran kerja hari rehat / cuti umum",
      titleEn: "Rest-day / public-holiday pay",
      amountRm: total,
      workingMs: `${parts.map((x) => x.ms).join(" ")} Kadar sejam (KBJ) ialah ${rmText(hrp)}; jam melebihi 8 sehari dibayar 2× (hari rehat) atau 3× (cuti umum) kadar ini.${covered ? (sure ? "" : " Jumlah ini dikira jika anda belum dibayar untuk hari tersebut.") : " Gaji anda melebihi RM4,000, jadi kadar ini terpakai hanya jika anda pekerja manual atau pemandu; jika tidak, ikut kontrak."}`,
      workingEn: `${parts.map((x) => x.en).join(" ")} Your hourly rate (HRP) is ${rmText(hrp)}; hours beyond 8 in a day are paid at 2× (rest day) or 3× (public holiday) this rate.${covered ? (sure ? "" : " This applies if you weren't paid for these days.") : " Your pay is above RM4,000, so these rates only apply if you do manual work or drive; otherwise your contract decides."}`,
      citation: "Employment Act 1955 (Act 265), s.60(3) & s.60D(3)",
    });
  }
  // Fines or cuts from wages (lateness, mistakes, damage) are not lawful deductions (s.24).
  if ((f.penaltyDeductionRm ?? 0) > 0) {
    const pen = round2(f.penaltyDeductionRm!);
    out.push({
      level: "verified",
      titleMs: "Potongan gaji yang tidak dibenarkan",
      titleEn: "Deduction from wages not allowed",
      amountRm: pen,
      workingMs: `Majikan memotong ${rmText(pen)} daripada gaji anda sebagai denda atau penalti. Di bawah s.24 ${ordMs}, majikan hanya boleh membuat potongan yang dibenarkan undang-undang (KWSP, PERKESO, SIP, cukai, pendahuluan gaji, lebihan bayaran, atau potongan bertulis untuk faedah anda). Denda kerana lewat, silap atau kerosakan tidak termasuk, jadi ${rmText(pen)} patut dipulangkan.`,
      workingEn: `Your employer took ${rmText(pen)} from your wages as a fine or penalty. Under s.24 of the ${ordEn}, an employer may only make lawful deductions (EPF, SOCSO, EIS, tax, salary advances, overpayments, or written-consent deductions for your benefit). Fines for lateness, mistakes or damage aren't on that list, so ${rmText(pen)} should be paid back.`,
      citation: `${ordEn}, s.24`,
    });
  }
  if (f.epfNotDeducted) {
    const epfBase = (f.basicSalaryRm ?? 0) + (f.fixedAllowanceRm ?? 0);
    const ee = Math.ceil(Math.ceil(epfBase / 20) * 20 * 0.11);
    const er = Math.ceil(Math.ceil(epfBase / 20) * 20 * (epfBase <= 5000 ? 0.13 : 0.12));
    out.push({
      level: "info", titleMs: "KWSP tidak dicarum", titleEn: "EPF is not being paid", amountRm: 0,
      workingMs: `Bagi gaji ${rmText(epfBase)}, caruman KWSP bulanan ialah lebih kurang ${rmText(ee)} (pekerja) dan ${rmText(er)} (majikan). Wang ini masuk ke akaun KWSP anda, bukan dibayar tunai, jadi ia tidak dikira dalam jumlah. Semak penyata KWSP anda dan laporkan kepada KWSP jika tiada caruman.`,
      workingEn: `On wages of ${rmText(epfBase)}, monthly EPF is about ${rmText(ee)} from you and ${rmText(er)} from your employer. This goes into your EPF account rather than being paid to you, so it isn't in the total. Check your EPF statement and report it to KWSP if nothing is there.`,
      citation: "EPF Act 1991 (Act 452), Third Schedule",
    });
  }
  return out;
}

function partTimeFindings(f: AgentFacts): AgentFinding[] {
  const r = auditPartTimePay({ hourlyRateRm: f.hourlyRateRm ?? 0, hoursThisMonth: f.hoursThisMonth ?? 0, bossSetsShifts: f.bossSetsShifts ?? false, epfDeducted: false });
  const out: AgentFinding[] = [];
  const ordEn = labourOrdinanceName(f.jurisdiction, false);
  const ordMs = labourOrdinanceName(f.jurisdiction, true);
  if ((f.hoursThisMonth ?? 0) > 0 && r.isBelowMinimum) out.push({
    level: "verified", titleMs: "Gaji sejam di bawah kadar minimum", titleEn: "Hourly pay below the minimum", amountRm: r.shortfallRm,
    workingMs: `Kadar bayaran ialah ${rmText(f.hourlyRateRm ?? 0)} sejam, sedangkan kadar minimum ialah ${rmText(r.minimumHourlyRm)}. Ini bermakna terdapat kekurangan ${rmText(r.hourlyShortfallRm)} bagi setiap jam, iaitu ${rmText(r.shortfallRm)} bagi ${f.hoursThisMonth} jam bekerja bulan ini.`,
    workingEn: `You are paid ${rmText(f.hourlyRateRm ?? 0)} an hour, but the minimum is ${rmText(r.minimumHourlyRm)}. That is ${rmText(r.hourlyShortfallRm)} too little for every hour, which comes to ${rmText(r.shortfallRm)} for the ${f.hoursThisMonth} hours you worked this month.`,
    citation: "Perintah Gaji Minimum 2024, P.U.(A) 376/2024",
  });
  if ((f.otHours ?? 0) > 0) {
    const floor = MIN_HOURLY_WAGE_2026_RM;
    const rate = Math.max(f.hourlyRateRm ?? 0, floor);
    const usedFloor = (f.hourlyRateRm ?? 0) < floor;
    const expectedOt = round2(rate * 1.5 * f.otHours!);
    const paidOt = Math.max(0, f.otPaidRm ?? 0);
    const shortfall = round2(Math.max(0, expectedOt - paidOt));
    if (shortfall > 0) {
      const otCite =
        f.jurisdiction === "sabah"
          ? "Sabah Labour Ordinance (Cap. 67), s.104"
          : f.jurisdiction === "sarawak"
            ? "Sarawak Labour Ordinance (Cap. 76), s.105"
            : "Employment (Part-Time Employees) Regulations 2010 & Employment Act 1955 (Act 265), s.60A";
      out.push({
        level: "verified",
        titleMs: "Bayaran kerja lebih masa (OT) pekerja sambilan tidak dibayar",
        titleEn: "Part-time overtime (1.5×) underpaid or unpaid",
        amountRm: shortfall,
        workingMs: `Kerja lebih daripada 8 jam sehari dibayar pada kadar 1.5× gaji sejam${usedFloor ? ` (menggunakan kadar minimum ${rmText(floor)}/jam)` : ` (${rmText(rate)}/jam)`}: ${rmText(rate)} × 1.5 × ${f.otHours} jam = ${rmText(expectedOt)}${paidOt > 0 ? `, ditolak ${rmText(paidOt)} yang dibayar = ${rmText(shortfall)}` : ""}.`,
        workingEn: `Hours beyond 8 hours/day are paid at 1.5× your hourly rate${usedFloor ? ` (using the ${rmText(floor)}/hr legal minimum)` : ` (${rmText(rate)}/hr)`}: ${rmText(rate)} × 1.5 × ${f.otHours} hrs = ${rmText(expectedOt)}${paidOt > 0 ? ` minus ${rmText(paidOt)} paid = ${rmText(shortfall)}` : ""}.`,
        citation: otCite,
      });
    }
  }
  if (r.missingStatutoryContributions) {
    const wages = r.paidRm;
    const epfEr = round2(wages * 0.13);
    const freelanceMs = f.calledFreelance ? " walaupun kerja itu dipanggil 'freelance'" : "";
    const freelanceEn = f.calledFreelance ? " even though the job is called 'freelance'" : "";
    out.push({
      level: "potential", titleMs: "Caruman KWSP dan PERKESO mungkin tidak dibuat", titleEn: "EPF and SOCSO may be missing", amountRm: 0,
      workingMs: `Majikan menetapkan syif dan cara kerja, maka hubungan ini berkemungkinan besar hubungan pekerja dan majikan${freelanceMs}. Ini bermakna caruman KWSP dan PERKESO sepatutnya dibuat.${wages > 0 ? ` Bagi upah ${rmText(wages)} bulan ini, bahagian majikan untuk KWSP ialah lebih kurang ${rmText(epfEr)} (13%).` : ""}`,
      workingEn: `Your employer decides your shifts and how you work, so you are most likely an employee${freelanceEn}. That means EPF and SOCSO should be paid for you.${wages > 0 ? ` On ${rmText(wages)} of wages this month, the employer's EPF share would be about ${rmText(epfEr)} (13%).` : ""}`,
      citation: `${ordMs}; Akta KWSP 1991; Akta Keselamatan Sosial Pekerja 1969`,
    });
  }
  if (f.partTimeScope === "event") {
    out.push({
      level: "info",
      titleMs: "Kerja acara / syif sementara dilindungi gaji minimum & OT",
      titleEn: "Event / temporary shift work is still covered",
      amountRm: 0,
      workingMs: `Walaupun untuk acara singkat, pekerja sambilan atau kasual tetap dilindungi gaji minimum ${rmText(MIN_HOURLY_WAGE_2026_RM)}/jam dan bayaran 1.5× OT selepas 8 jam sehari di bawah ${ordMs}.`,
      workingEn: `Even for short events, casual or part-time workers are covered by the ${rmText(MIN_HOURLY_WAGE_2026_RM)}/hr minimum wage and 1.5× OT after 8 hours/day under the ${ordEn}.`,
      citation: `Perintah Gaji Minimum 2024; ${ordEn}`,
    });
  } else {
    // Part-Time Employees Regulations 2010: part-time = 30%–70% of a comparable full-time employee's hours.
    const fullTimeMonthly = 45 * 52 / 12;
    if ((f.hoursThisMonth ?? 0) > 0 && (f.hoursThisMonth ?? 0) < fullTimeMonthly * 0.3) out.push({
      level: "info", titleMs: "Jam kerja di bawah 30% pekerja sepenuh masa", titleEn: "Fewer than 30% of full-time hours", amountRm: 0,
      workingMs: `${f.hoursThisMonth} jam sebulan adalah di bawah 30% jam pekerja sepenuh masa (lebih kurang ${Math.round(fullTimeMonthly * 0.3)} jam). Peraturan Pekerja Sambilan 2010 meliputi 30%–70%, jadi hak cuti dan faedah anda bergantung pada kontrak. Kadar gaji minimum sejam masih terpakai.`,
      workingEn: `${f.hoursThisMonth} hours a month is under 30% of full-time hours (about ${Math.round(fullTimeMonthly * 0.3)} hours). The Part-Time Employees Regulations 2010 cover 30%–70%, so leave and benefits depend on your contract. The hourly minimum wage still applies.`,
      citation: "Employment (Part-Time Employees) Regulations 2010",
    });
  }
  return out;
}

function gigFindings(caseType: AgentCaseType, f: AgentFacts): AgentFinding[] {
  const rider = caseType === "gig_rider";
  const termDays = f.hasPaymentTerm ? f.contractPaymentDays : undefined;
  const input: GigCaseInput = {
    workerName: "Pengadu", roleType: rider ? "gig_rider" : "freelance_business",
    platformOrClientName: partyOrPlaceholder(caseType, f.counterpartyName),
    hasWrittenAgreement: rider, statesFeeFormula: rider, statesPaymentTimeline: f.hasPaymentTerm ?? false, statesSuspensionProcess: rider,
    invoiceOrPayoutAmountRm: (rider ? f.pendingPayoutRm : f.invoiceAmountRm) ?? 0,
    daysSinceWorkCompleted: f.daysSinceWorkCompleted ?? 0,
    agreedPaymentDays: termDays,
    isSuspended: rider && (f.suspensionDays ?? 0) > 0, suspensionDaysElapsed: rider ? f.suspensionDays ?? 0 : 0,
    averageDailyEarningsRm: f.averageDailyEarningsRm ?? 0, backPayPaidRm: 0,
    platformSkspsDeductedRm: 0, monthlyGrossGigIncomeRm: 0, annualISaraanContributedRm: 0,
  };
  const r = auditGigCase(input);
  const out: AgentFinding[] = [];
  const amount = input.invoiceOrPayoutAmountRm;

  if (amount > 0) {
    const deadline = termDays ?? STATUTORY_CONSTANTS_2026.act872PayoutDeadlineDays;
    if (r.isPayoutOverdue) {
      out.push({
        level: "verified", titleMs: rider ? "Bayaran pendapatan lewat" : "Invois tertunggak", titleEn: rider ? "Late payout" : "Overdue invoice",
        amountRm: round2(amount),
        workingMs: termDays
          ? `Kerja itu siap ${f.daysSinceWorkCompleted} hari lalu dan perjanjian memberi tempoh ${termDays} hari untuk membayar. Bayaran ini kini lewat ${r.daysOverdue} hari.`
          : `Kerja itu siap ${f.daysSinceWorkCompleted} hari lalu dan tiada tarikh bayaran dipersetujui, jadi bayaran sepatutnya dibuat dalam tempoh 7 hari. Bayaran ini kini lewat ${r.daysOverdue} hari.`,
        workingEn: termDays
          ? `The work was finished ${f.daysSinceWorkCompleted} days ago and your agreement gives ${termDays} days to pay. The payment is now ${r.daysOverdue} days late.`
          : `The work was finished ${f.daysSinceWorkCompleted} days ago and no payment date was agreed, so you should have been paid within 7 days. The payment is now ${r.daysOverdue} days late.`,
        citation: "Akta Pekerja Gig 2025 (Akta 872), s.11",
      });
    } else {
      const left = Math.max(0, deadline - (f.daysSinceWorkCompleted ?? 0));
      out.push({
        level: "info", titleMs: rider ? "Bayaran belum lewat" : "Invois belum lewat", titleEn: rider ? "Payout not late yet" : "Invoice not late yet",
        amountRm: 0,
        workingMs: `${rmText(amount)} masih belum dibayar tetapi belum lewat: kerja siap ${f.daysSinceWorkCompleted ?? 0} hari lalu dan tempoh bayaran ialah ${deadline} hari${termDays ? " mengikut perjanjian" : ""}. Tarikh akhir ialah dalam ${left} hari lagi. Jumlah tertunggak hari ini: RM0.00.`,
        workingEn: `${rmText(amount)} is still unpaid but not late yet: the work was finished ${f.daysSinceWorkCompleted ?? 0} days ago and the payment period is ${deadline} days${termDays ? " under your agreement" : ""}. It is due in ${left} days. Overdue today: RM0.00.`,
        citation: "Akta Pekerja Gig 2025 (Akta 872), s.11",
      });
    }
  }

  if ((f.penaltyDeductionRm ?? 0) > 0) {
    const pen = round2(f.penaltyDeductionRm!);
    out.push({
      level: "verified",
      titleMs: "Potongan penalti tidak sah daripada bayaran gig",
      titleEn: "Wrongful platform penalty deduction",
      amountRm: pen,
      workingMs: `Platform membuat potongan penalti sebanyak ${rmText(pen)} daripada bayaran anda. Di bawah Akta Pekerja Gig 2025 (Akta 872), terma bayaran dan potongan mestilah telus dalam perjanjian bertulis serta mengikut proses yang adil.`,
      workingEn: `The platform deducted ${rmText(pen)} as a penalty from your payout. Under the Gig Workers Act 2025 (Act 872), fee and deduction terms must follow clear written terms and fair inquiry rules.`,
      citation: "Akta Pekerja Gig 2025 (Akta 872), s.11 & s.14",
    });
  }
  if (rider && input.isSuspended) {
    const daily = f.averageDailyEarningsRm ?? 0;
    const days = f.suspensionDays ?? 0;
    const over = days > STATUTORY_CONSTANTS_2026.act872SuspensionCapDays;
    out.push({
      level: "conditional", titleMs: "Bayaran penggantungan (bergantung pada keputusan siasatan)", titleEn: "Suspension payment (depends on the inquiry outcome)",
      amountRm: round2(r.expectedBackPayRm),
      workingMs: `${over ? `Akaun digantung ${days} hari, melebihi tempoh siasatan 14 hari, jadi minta keputusan bertulis sekarang.` : `Akaun digantung ${days} hari. Platform ada 14 hari untuk menyelesaikan siasatan.`} Jika tiada alasan untuk menyahaktifkan akaun anda, platform mesti memulihkan akaun dan membayar separuh purata pendapatan harian ${rmText(daily)}, iaitu ${rmText(daily / 2)} sehari: ${rmText(r.expectedBackPayRm)} bagi ${days} hari. Jumlah ini tidak dicampur dalam jumlah terhutang sehingga keputusan diketahui.`,
      workingEn: `${over ? `Your account has been suspended for ${days} days, longer than the 14-day inquiry period, so ask for the decision in writing now.` : `Your account has been suspended for ${days} days. The platform has 14 days to finish its inquiry.`} If it finds no grounds to deactivate you, it must restore your account and pay half your average daily earnings of ${rmText(daily)}, which is ${rmText(daily / 2)} a day: ${rmText(r.expectedBackPayRm)} for ${days} days. This is kept out of the amount owed until the outcome is known.`,
      citation: "Akta Pekerja Gig 2025 (Akta 872), s.14",
    });
  }

  if (!rider && !f.viaPlatform && (f.invoiceAmountRm ?? 0) > 0) {
    const small = (f.invoiceAmountRm ?? 0) <= STATUTORY_CONSTANTS_2026.smallClaimsLimitRm;
    out.push({
      level: "info", titleMs: "Saluran tuntutan untuk klien terus", titleEn: "Where to claim from a direct client", amountRm: 0,
      workingMs: small
        ? `Jika anda bekerja terus dengan klien (bukan melalui platform), tuntutan sehingga RM5,000 boleh difailkan sendiri di Mahkamah Majistret melalui Tuntutan Kecil (Aturan 93, Borang 198), tanpa peguam. Pemilik tunggal juga boleh memfailkan. Hantar peringatan bertulis dahulu.`
        : `Jika anda bekerja terus dengan klien, tuntutan melebihi RM5,000 tidak boleh melalui Tuntutan Kecil. Hantar notis tuntutan bertulis dan dapatkan nasihat guaman atau Biro Bantuan Guaman.`,
      workingEn: small
        ? `If you work directly for the client (not through a platform), claims up to RM5,000 can be filed yourself at the Magistrates' Court as a Small Claim (Order 93, Form 198), without a lawyer. Sole proprietors can file too. Send a written reminder first.`
        : `If you work directly for the client, claims above RM5,000 can't use Small Claims. Send a written letter of demand and get advice from a lawyer or the Legal Aid Bureau.`,
      citation: "Rules of Court 2012, Order 93",
    });
  }
  return out;
}

function smeFindings(f: AgentFacts, now: Date): AgentFinding[] {
  if (f.stampInstrument && f.stampMonthlyRm !== undefined) {
    const r = calculateStampDuty2026({
      instrumentType: f.stampInstrument, monthlyWageOrRentRm: f.stampMonthlyRm, tenancyYears: f.stampYears ?? 1,
      duplicateCopies: 0, signedDaysAgo: 0, alreadyStamped: false, asOf: now.toISOString(),
    });
    if (r.isExempt) return [{
      level: "info", titleMs: "Dikecualikan daripada duti setem", titleEn: "Exempt from stamp duty", amountRm: 0,
      workingMs: r.exemptionReasonBm, workingEn: r.exemptionReasonEn, citation: "Stamp Act 1949, First Schedule Item 4",
    }];
    const lease = f.stampInstrument === "tenancy_workspace";
    return [{
      level: "verified", titleMs: lease ? "Duti setem perjanjian sewa" : "Duti setem kontrak pekerjaan", titleEn: lease ? "Stamp duty on the lease" : "Stamp duty on the employment contract",
      amountRm: r.principalDutyRm,
      workingMs: `${r.findings[0]?.detailBm ?? ""} Setem dalam 30 hari dari tarikh tandatangan melalui MyTax e-Duti Setem. Salinan tambahan dikenakan duti yang sama, maksimum RM10 setiap satu. Jika lewat, penalti s.47A dikenakan berasingan.`,
      workingEn: `${r.findings[0]?.detailEn ?? ""} Stamp it within 30 days of signing on MyTax e-Duti Setem. Each extra copy pays the same duty, up to RM10 each. If late, an s.47A penalty applies separately.`,
      citation: lease ? "Stamp Act 1949, First Schedule Item 49(a) & Item 34" : "Stamp Act 1949, First Schedule Item 4 & Item 34",
    }];
  }
  if (f.smeWorkerSalaryRm !== undefined && f.smeWorkerSalaryRm > 0) {
    const isForeign = Boolean(f.smeForeignWorker);
    const belowFloor = f.smeWorkerSalaryRm < STATUTORY_CONSTANTS_2026.minimumWageRm;
    const wageUsed = Math.max(f.smeWorkerSalaryRm, STATUTORY_CONSTANTS_2026.minimumWageRm);
    const expected = auditEmployeePayroll({
      id: "sme-check",
      name: "Pekerja",
      citizenship: isForeign ? "foreign" : "citizen",
      ageGroup: "under_60",
      basicSalaryRm: wageUsed,
      fixedAllowanceRm: 0,
      commissionOrBonusRm: 0,
      normalDailyHours: 8,
      normalOtHours: 0,
      restDayHours: 0,
      publicHolidayHours: 0,
      lindung24JamOptOut: false,
    }).expected;
    const epfRate = isForeign ? "2% wajib mulai Okt 2025" : wageUsed <= 5000 ? "13% majikan / 11% pekerja" : "12% majikan / 11% pekerja";
    const eisNoteMs = isForeign ? "SIP (EIS): RM0.00 (pekerja asing dikecualikan)" : `SIP (EIS): ${rmText(expected.eisEmployerRm)} majikan + ${rmText(expected.eisEmployeeRm)} pekerja`;
    const eisNoteEn = isForeign ? "EIS: RM0.00 (foreign workers exempt)" : `EIS: ${rmText(expected.eisEmployerRm)} employer + ${rmText(expected.eisEmployeeRm)} employee`;
    return [{
      level: "info",
      titleMs: isForeign
        ? `Semakan caruman pekerja asing (gaji ${rmText(f.smeWorkerSalaryRm)})`
        : `Semakan caruman pekerja tempatan (gaji ${rmText(f.smeWorkerSalaryRm)})`,
      titleEn: isForeign
        ? `Foreign worker statutory payroll check (${rmText(f.smeWorkerSalaryRm)})`
        : `Local employee statutory payroll check (${rmText(f.smeWorkerSalaryRm)})`,
      amountRm: 0,
      workingMs: `${belowFloor ? `Nota: gaji asas mesti sekurang-kurangnya ${rmText(STATUTORY_CONSTANTS_2026.minimumWageRm)}. ` : ""}KWSP (${epfRate}): ${rmText(expected.epfEmployerRm)} majikan + ${rmText(expected.epfEmployeeRm)} pekerja. PERKESO Kat 1 + Lindung 24 Jam (0.75%): ${rmText(expected.socsoEmployerRm)} majikan + ${rmText(expected.socsoEmployeeRm + expected.lindung24JamEmployeeRm)} pekerja. ${eisNoteMs}.`,
      workingEn: `${belowFloor ? `Note: basic salary floor is ${rmText(STATUTORY_CONSTANTS_2026.minimumWageRm)}. ` : ""}EPF (${isForeign ? "2% Oct 2025 mandate" : wageUsed <= 5000 ? "13% ER / 11% EE" : "12% ER / 11% EE"}): ${rmText(expected.epfEmployerRm)} employer + ${rmText(expected.epfEmployeeRm)} employee. SOCSO Cat 1 + Lindung 24 Jam (0.75%): ${rmText(expected.socsoEmployerRm)} employer + ${rmText(expected.socsoEmployeeRm + expected.lindung24JamEmployeeRm)} employee. ${eisNoteEn}.`,
      citation: isForeign
        ? "EPF Act 1991 (2025 Amendment, Part F); SOCSO Act 1969; EIS Act 2017"
        : "EPF Act 1991, Third Schedule; SOCSO Act 1969; EIS Act 2017",
    }];
  }
  return [];
}

const CATEGORY_MS: Record<AgentCaseType, string> = {
  employee: "Gaji / kerja lebih masa tidak dibayar",
  part_time: "Gaji di bawah kadar minimum",
  gig_rider: "Penggantungan akaun / bayaran lewat",
  freelancer: "Bayaran pendapatan tertunggak",
  sme: "Caruman dan penyeteman",
};

export function runAgent(req: AgentRequest, now: Date = new Date()): AgentResponse {
  const text = (req.message ?? "").slice(0, 4000);
  const language = detectLanguage(req.correction ?? text);
  const answeredType = req.answers?.caseType as AgentCaseType | undefined;
  const caseType = answeredType ?? req.caseTypeHint ?? classifyCase(text);
  const answers = req.answers as Record<string, unknown> | undefined;
  const facts = applyAnswers(extractFacts(text, caseType), answers);
  const correctionInMessage = [...text.matchAll(/(?:\bcorrection\b|\bpembetulan\b|更正)\s*[:：,，]?\s*/gi)].pop();
  const correction = req.correction ?? (correctionInMessage ? text.slice(correctionInMessage.index + correctionInMessage[0].length) : undefined);
  const update = caseType === "part_time" && correction ? readPartTimeUpdate(correction) : {};
  if (typeof update.hourlyRateRm === "number") facts.hourlyRateRm = update.hourlyRateRm;
  if (update.hoursThisMonth !== undefined) facts.hoursThisMonth = update.hoursThisMonth;
  const inputWarnings = hasNegativeNumber(text) || invalidAnswerKeys(answers).length > 0 ? [NEGATIVE_WARNING[language]] : [];
  const base = { executionMode: "demo" as const, modelUsed: "hakku-agent-rules (Sovereign Sandbox)", language, caseType, facts, disclaimerMs: AGENT_DISCLAIMER_MS, inputWarnings };

  const missing = missingFacts(caseType, facts, Boolean(req.answers?.payrollFile), new RegExp(OT, "i").test(text), text);
  if (update.hourlyRateRm === null) {
    // Keep the confirmed rate while the new one is unresolved, but withhold the assessment.
    if (!missing.includes("hourlyRateRm")) missing.unshift("hourlyRateRm");
  }
  if (!caseType || missing.length > 0) {
    return { ...base, steps: steps("clarify"), questions: buildQuestions(missing, language), findings: [], totalRm: 0, conditionalRm: 0, report: null, portals: [], handoff: null };
  }

  const findings =
    caseType === "employee" ? employeeFindings(facts)
    : caseType === "part_time" ? partTimeFindings(facts)
    : caseType === "gig_rider" || caseType === "freelancer" ? gigFindings(caseType, facts)
    : smeFindings(facts, now);
  const counted = findings.filter((x) => x.level === "verified" || x.level === "potential");
  const totalRm = round2(counted.reduce((s, x) => s + x.amountRm, 0));
  const conditionalRm = round2(findings.filter((x) => x.level === "conditional").reduce((s, x) => s + x.amountRm, 0));
  const hasReportable = findings.some((x) => x.level !== "info" || x.amountRm > 0) || (caseType === "part_time" && findings.length > 0);
  const counterparty = partyOrPlaceholder(caseType, facts.counterpartyName);
  const report = buildFormalBmReport(caseType, findings, totalRm, facts.counterpartyName, { conditionalRm, facts });
  const routes: PortalId[] =
    caseType === "freelancer" && !facts.viaPlatform ? ["small_claims"]
    : caseType === "sme" && facts.stampInstrument ? ["mytax"]
    : routeAgencies(caseType);
  const portals = hasReportable
    ? routes.map((portalId) => buildFillPlan({ portalId, caseType, counterparty, categoryMs: report.categoryMs ?? CATEGORY_MS[caseType], totalRm, report, now, facts }))
    : [];

  return {
    ...base,
    steps: steps("handoff"),
    questions: [],
    findings,
    totalRm,
    conditionalRm,
    report: hasReportable ? report : null,
    portals,
    handoff: hasReportable ? { userMust: ["login", "review", "submit"] } : null,
  };
}
