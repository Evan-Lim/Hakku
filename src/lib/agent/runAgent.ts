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
import { auditPartTimePay } from "@/lib/engines/partTimeEngine";
import { calculateStampDuty2026 } from "@/lib/engines/stampDutyEngine";
import type { GigCaseInput, PayrollEmployeeInput } from "@/lib/engines/types";
import type { AgentCaseType, AgentFacts, AgentFinding, AgentLanguage, AgentRequest, AgentResponse, AgentStep, PortalId } from "./types";
import { applyAnswers, buildQuestions, classifyCase, detectLanguage, extractFacts, hasNegativeNumber, invalidAnswerKeys, missingFacts, OT } from "./understand";
import { buildFillPlan, rmText, routeAgencies } from "./portals";
import { buildFormalBmReport, partyOrPlaceholder } from "./report";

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

function employeeFindings(f: AgentFacts): AgentFinding[] {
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
  const out: AgentFinding[] = audit.findings
    .filter((x) => x.severity !== "pass" && x.varianceRm > 0)
    .map((x) => {
      const isOt = x.code === "OT_VARIANCE";
      if (isOt && !otCovered) {
        return {
          level: "conditional" as const,
          titleMs: "Kerja lebih masa: semak sama ada Akta Kerja terpakai", titleEn: "Overtime: check whether the Employment Act applies",
          amountRm: round2(x.varianceRm),
          workingMs: `Gaji pokok anda ${rmText(f.basicSalaryRm ?? 0)} melebihi RM4,000. Kadar OT statutori hanya terpakai di atas RM4,000 jika anda pekerja manual atau pemandu (Jadual Pertama, perenggan 2). Jika tidak, kadar OT ikut kontrak anda. Kiraan statutori ialah ${rmText(x.varianceRm)} lebih daripada yang dibayar.`,
          workingEn: `Your basic pay of ${rmText(f.basicSalaryRm ?? 0)} is above RM4,000. The statutory OT rate only applies above RM4,000 if you do manual work or drive (First Schedule, para 2). Otherwise your contract sets the OT rate. The statutory figure would be ${rmText(x.varianceRm)} more than you were paid.`,
          citation: "Employment Act 1955 (Act 265), First Schedule para 2 & s.60A",
        };
      }
      return {
        level: POTENTIAL.has(x.code) ? ("potential" as const) : ("verified" as const),
        titleMs: x.titleBm, titleEn: x.titleEn, amountRm: round2(x.varianceRm),
        workingMs: x.detailBm, workingEn: x.detailEn, citation: `${x.citation.act}, ${x.citation.section}`,
      };
    });
  if ((f.restDayHours ?? 0) > 0 || (f.publicHolidayHours ?? 0) > 0) {
    out.push({
      level: "conditional", titleMs: "Kerja pada hari rehat / cuti umum", titleEn: "Rest-day and public-holiday work", amountRm: 0,
      workingMs: "Kerja pada hari rehat dibayar ½ atau 1 hari gaji (bergantung pada jam), dan 2× kadar sejam untuk jam melebihi waktu biasa (s.60(3)). Kerja pada cuti umum dibayar 2 hari gaji, dan 3× kadar sejam untuk jam melebihi waktu biasa (s.60D(3)). Kami perlukan jam bagi setiap hari untuk mengira dengan tepat, jadi jam ini tidak dikira dalam OT biasa.",
      workingEn: "Rest-day work is paid half or one day's pay (depending on the hours), plus 2× the hourly rate beyond normal hours (s.60(3)). Public-holiday work is paid two days' pay, plus 3× the hourly rate beyond normal hours (s.60D(3)). We need the hours for each day to work it out, so these hours are not counted as normal-day OT.",
      citation: "Employment Act 1955 (Act 265), s.60(3) & s.60D(3)",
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
  const r = auditPartTimePay({
    hourlyRateRm: f.hourlyRateRm ?? 0,
    hoursThisMonth: f.hoursThisMonth ?? 0,
    bossSetsShifts: f.bossSetsShifts ?? false,
    ...(f.epfNotDeducted ? { epfDeducted: false } : {}),
  });
  const out: AgentFinding[] = [];
  if (r.isBelowMinimum) out.push({
    level: "verified", titleMs: "Gaji sejam di bawah kadar minimum", titleEn: "Hourly pay below the minimum", amountRm: r.shortfallRm,
    workingMs: `Kadar bayaran ialah ${rmText(f.hourlyRateRm ?? 0)} sejam, sedangkan kadar minimum ialah ${rmText(r.minimumHourlyRm)}. Ini bermakna terdapat kekurangan ${rmText(r.hourlyShortfallRm)} bagi setiap jam, iaitu ${rmText(r.shortfallRm)} bagi ${f.hoursThisMonth} jam bekerja bulan ini.`,
    workingEn: `You are paid ${rmText(f.hourlyRateRm ?? 0)} an hour, but the minimum is ${rmText(r.minimumHourlyRm)}. That is ${rmText(r.hourlyShortfallRm)} too little for every hour, which comes to ${rmText(r.shortfallRm)} for the ${f.hoursThisMonth} hours you worked this month.`,
    citation: "Perintah Gaji Minimum 2024, P.U.(A) 376/2024",
  });
  if (r.missingStatutoryContributions) {
    const wages = r.paidRm;
    const epfEr = round2(wages * 0.13);
    const freelanceMs = f.calledFreelance ? " walaupun kerja itu dipanggil 'freelance'" : "";
    const freelanceEn = f.calledFreelance ? " even though the job is called 'freelance'" : "";
    out.push({
      level: "potential", titleMs: "Caruman KWSP dan PERKESO mungkin tidak dibuat", titleEn: "EPF and SOCSO may be missing", amountRm: 0,
      workingMs: `Majikan menetapkan syif dan cara kerja, maka hubungan ini berkemungkinan besar hubungan pekerja dan majikan${freelanceMs}. Ini bermakna caruman KWSP dan PERKESO sepatutnya dibuat.${wages > 0 ? ` Bagi upah ${rmText(wages)} bulan ini, bahagian majikan untuk KWSP ialah lebih kurang ${rmText(epfEr)} (13%).` : ""}`,
      workingEn: `Your employer decides your shifts and how you work, so you are most likely an employee${freelanceEn}. That means EPF and SOCSO should be paid for you.${wages > 0 ? ` On ${rmText(wages)} of wages this month, the employer's EPF share would be about ${rmText(epfEr)} (13%).` : ""}`,
      citation: "Akta Kerja 1955; Akta KWSP 1991; Akta Keselamatan Sosial Pekerja 1969",
    });
  }
  // Part-Time Employees Regulations 2010: part-time = 30%–70% of a comparable full-time employee's hours.
  const fullTimeMonthly = 45 * 52 / 12;
  if ((f.hoursThisMonth ?? 0) > 0 && (f.hoursThisMonth ?? 0) < fullTimeMonthly * 0.3) out.push({
    level: "info", titleMs: "Jam kerja di bawah 30% pekerja sepenuh masa", titleEn: "Fewer than 30% of full-time hours", amountRm: 0,
    workingMs: `${f.hoursThisMonth} jam sebulan adalah di bawah 30% jam pekerja sepenuh masa (lebih kurang ${Math.round(fullTimeMonthly * 0.3)} jam). Peraturan Pekerja Sambilan 2010 meliputi 30%–70%, jadi hak cuti dan faedah anda bergantung pada kontrak. Kadar gaji minimum sejam masih terpakai.`,
    workingEn: `${f.hoursThisMonth} hours a month is under 30% of full-time hours (about ${Math.round(fullTimeMonthly * 0.3)} hours). The Part-Time Employees Regulations 2010 cover 30%–70%, so leave and benefits depend on your contract. The hourly minimum wage still applies.`,
    citation: "Employment (Part-Time Employees) Regulations 2010",
  });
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
  if (!f.stampInstrument || f.stampMonthlyRm === undefined) return [];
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

const CATEGORY_MS: Record<AgentCaseType, string> = {
  employee: "Gaji / kerja lebih masa tidak dibayar",
  part_time: "Gaji di bawah kadar minimum",
  gig_rider: "Penggantungan akaun / bayaran lewat",
  freelancer: "Bayaran pendapatan tertunggak",
  sme: "Caruman dan penyeteman",
};

export function runAgent(req: AgentRequest, now: Date = new Date()): AgentResponse {
  const text = (req.message ?? "").slice(0, 4000);
  const language = detectLanguage(text);
  const answeredType = req.answers?.caseType as AgentCaseType | undefined;
  const caseType = answeredType ?? req.caseTypeHint ?? classifyCase(text);
  const answers = req.answers as Record<string, unknown> | undefined;
  const facts = applyAnswers(extractFacts(text, caseType), answers);
  const inputWarnings = hasNegativeNumber(text) || invalidAnswerKeys(answers).length > 0 ? [NEGATIVE_WARNING[language]] : [];
  const base = { executionMode: "demo" as const, modelUsed: "hakku-agent-rules (Sovereign Sandbox)", language, caseType, facts, disclaimerMs: AGENT_DISCLAIMER_MS, inputWarnings };

  const missing = missingFacts(caseType, facts, Boolean(req.answers?.payrollFile), new RegExp(OT, "i").test(text), text);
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
