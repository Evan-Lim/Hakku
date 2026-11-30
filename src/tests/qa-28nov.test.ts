// Regression tests for the 28 Nov 2026 QA review (docs/qa-28nov). Each test names the case ID used there.
import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/runAgent";
import { classifyCase, extractFacts } from "@/lib/agent/understand";
import { buildJtksmReportPack } from "@/lib/agent/handoff";
import { auditEmployeePayroll, calculateLindung24Jam, calculateSocsoAndEis } from "@/lib/engines/payrollEngine";
import { calculateStampDuty2026 } from "@/lib/engines/stampDutyEngine";

const NOW = new Date("2026-11-28T10:00:00+08:00");
const facts = (msg: string) => extractFacts(msg, classifyCase(msg));

describe("QA 28 Nov · negative numbers", () => {
  it("never turns RM-500 / -3 hours into money owed", () => {
    const r = runAgent({ message: "My salary is RM-500 and RM0 OT for -3 hours" }, NOW);
    expect(r.facts.basicSalaryRm).toBeUndefined();
    expect(r.facts.otHours).toBeUndefined();
    expect(r.totalRm).toBe(0);
    expect(r.inputWarnings.length).toBe(1);
    expect(r.questions.some((q) => q.key === "basicSalaryRm")).toBe(true);
  });
  it("rejects a negative follow-up answer and asks again", () => {
    const r = runAgent({ message: "my OT is not paid properly", answers: { basicSalaryRm: "-500", otHours: "10", otPaidRm: "0" } }, NOW);
    expect(r.facts.basicSalaryRm).toBeUndefined();
    expect(r.inputWarnings.length).toBe(1);
    expect(r.questions.map((q) => q.key)).toContain("basicSalaryRm");
  });
});

describe("QA 28 Nov · gig riders", () => {
  it("GIG-01: RM640 payout is owed now; the suspension money is separate", () => {
    const r = runAgent({ message: "Akaun Grab saya kena suspend 19 hari tak ada keputusan, payout RM640 sangkut 11 hari", answers: { averageDailyEarningsRm: "100" } }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.facts.counterpartyName).toBe("Grab");
    expect(r.totalRm).toBe(640);
    expect(r.conditionalRm).toBe(950);
    const pack = buildJtksmReportPack(r);
    expect(pack?.fields.find((f) => f.key === "counterparty")?.value).toBe("Grab");
  });
  it("GIG-04: unpaid earnings with no suspension", () => {
    const r = runAgent({ message: "Grab hasn't paid my RM450 earnings from 10 days ago" }, NOW);
    expect(r.questions).toEqual([]);
    expect(r.facts.pendingPayoutRm).toBe(450);
    expect(r.totalRm).toBe(450);
    expect(r.conditionalRm).toBe(0);
  });
  it("reads RM100/day, rider ID and payout reference without asking again", () => {
    const r = runAgent({ message: "Grab rider ID GR-9912 suspended 19 days, RM640 payout ref PAY-8821 stuck 11 days, RM100/day" }, NOW);
    expect(r.questions).toEqual([]);
    expect(r.facts.averageDailyEarningsRm).toBe(100);
    expect(r.facts.referenceIds).toEqual(["GR-9912", "PAY-8821"]);
    expect(r.report?.body).toContain("GR-9912");
    expect(r.report?.body).toContain("PAY-8821");
    expect(r.report?.body).toContain("Grab");
  });
  it("GIG-02: a 5-day suspension is never 'nothing underpaid'", () => {
    const r = runAgent({ message: "My Lalamove rider account was suspended for 5 days with no answer, average RM90/day" }, NOW);
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.findings[0].level).toBe("conditional");
    expect(r.conditionalRm).toBe(225);
    expect(r.totalRm).toBe(0);
    expect(r.findings[0].citation).toContain("Akta 872");
  });
  it("Chinese: 停了20天，还有RM500没给", () => {
    const f = facts("我的Grab账号被停了20天，还有RM500没给");
    expect(f.suspensionDays).toBe(20);
    expect(f.pendingPayoutRm).toBe(500);
  });
});

describe("QA 28 Nov · freelancers", () => {
  it("FRL-04: Net 30 at day 12 is not late", () => {
    const r = runAgent({ message: "Client owes me RM1500 for videography, delivered 12 days ago, contract says Net 30 days payment term" }, NOW);
    expect(r.facts.contractPaymentDays).toBe(30);
    expect(r.facts.daysSinceWorkCompleted).toBe(12);
    expect(r.totalRm).toBe(0);
    expect(r.findings[0].titleEn).toBe("Invoice not late yet");
    expect(r.findings[0].workingEn).toContain("due in 18 days");
  });
  it("asks for the payment period when a term exists but no number is given", () => {
    const r = runAgent({ message: "Client owes me RM1500, delivered 12 days ago, we agreed a payment term" }, NOW);
    expect(r.questions.map((q) => q.key)).toContain("contractPaymentDays");
  });
  it("FRL-08: platform designer is a freelancer case", () => {
    const r = runAgent({ message: "graphic design job on a Malaysian gig platform 18 days ago, RM1200 still unpaid" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(1200);
    expect(r.portals[0].portalId).toBe("gig_eaduan");
  });
  it("FRL-02: a direct client goes to Small Claims, not Act 872", () => {
    const r = runAgent({ message: "I'm a private tutor, my client hasn't paid my RM3000 invoice, finished 20 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.portals[0].portalId).toBe("small_claims");
  });
  it("keeps the client name and invoice number", () => {
    const r = runAgent({ message: "Lensa Korporat Sdn Bhd has not paid invoice INV-2026-088 for RM2800, delivered 15 days ago" }, NOW);
    expect(r.facts.counterpartyName).toBe("Lensa Korporat Sdn Bhd");
    expect(r.report?.body).toContain("INV-2026-088");
    expect(r.report?.body).toContain("Lensa Korporat Sdn Bhd");
  });
});

describe("QA 28 Nov · employees", () => {
  it("EMP-01: allowance is RM250, not the 16 OT hours", () => {
    const f = facts("Basic RM1650 plus RM250 allowance, worked 16 hours OT, paid RM140 for OT");
    expect(f.basicSalaryRm).toBe(1650);
    expect(f.fixedAllowanceRm).toBe(250);
    expect(f.otHours).toBe(16);
    expect(f.otPaidRm).toBe(140);
  });
  it("EMP-08: lorry driver basic is RM4200, OT applies (manual/driver)", () => {
    const r = runAgent({ message: "lorry driver earning RM4200 basic, worked 12 hours OT unpaid" }, NOW);
    expect(r.facts.basicSalaryRm).toBe(4200);
    expect(r.facts.otPaidRm).toBe(0);
    expect(r.facts.manualOrDriver).toBe(true);
    expect(r.findings.find((x) => x.titleEn.includes("OT") || x.titleEn.toLowerCase().includes("overtime"))?.level).toBe("verified");
  });
  it("EMP-02: above RM4,000 (not manual) OT is conditional with a warning", () => {
    const r = runAgent({ message: "Office executive, basic RM4500, worked 10 hours OT, paid RM0 for OT" }, NOW);
    const ot = r.findings.find((x) => x.titleEn.startsWith("Overtime"));
    expect(ot?.level).toBe("conditional");
    expect(r.totalRm).toBe(0);
  });
  it("EMP-04: Lindung RM15.40 after opting out", () => {
    const f = facts("Basic RM2000, deducted RM15.40 for Lindung 24 Jam even though I already opted out");
    expect(f.lindungDeductedRm).toBe(15.4);
    expect(f.optedOutLindung).toBe(true);
  });
  it("an amount for one item is never reused for the next (OT RM140 vs Lindung RM15.40)", () => {
    const f = facts("Basic RM1650, allowance RM250, 16 hours OT, paid RM140 for OT, Lindung RM15.40 deducted but I opted out");
    expect(f.otPaidRm).toBe(140);
    expect(f.lindungDeductedRm).toBe(15.4);
    expect(f.fixedAllowanceRm).toBe(250);
  });
  it("EMP-05: BM 'bos bayar RM0' for OT", () => {
    const r = runAgent({ message: "Gaji asas saya RM1500, buat OT 20 jam tapi bos bayar RM0" }, NOW);
    expect(r.facts.otPaidRm).toBe(0);
    expect(r.totalRm).toBeGreaterThan(200);
  });
  it("EMP-07: salary without EPF", () => {
    const r = runAgent({ message: "My boss pays me RM1400 salary and never deducts EPF" }, NOW);
    expect(r.facts.basicSalaryRm).toBe(1400);
    expect(r.facts.epfNotDeducted).toBe(true);
    expect(r.findings.some((x) => x.titleEn === "EPF is not being paid")).toBe(true);
  });
  it("EMP-03: rest-day hours aren't paid as 1.5× OT", () => {
    const r = runAgent({ message: "Basic RM2000, worked 10 hours OT paid RM0, plus 8 hours on my rest day" }, NOW);
    expect(r.facts.restDayHours).toBe(8);
    expect(r.facts.otHours).toBe(10);
    expect(r.findings.some((x) => x.titleEn.startsWith("Rest-day"))).toBe(true);
  });
  it("keeps staff ID, branch and pay period in the draft", () => {
    const r = runAgent({ message: "Staff ID SM-042 at Subang Jaya branch, November 2026 payslip: basic RM1650, 16 hours OT, paid RM140 for OT" }, NOW);
    expect(r.report?.body).toContain("SM-042");
    expect(r.report?.body).toContain("Subang Jaya");
    expect(r.report?.body).toContain("November 2026");
  });
  it("Tamil: salary and unpaid OT", () => {
    const f = facts("என் சம்பளம் RM1500, OT 10 மணி நேரம் கொடுக்கவில்லை");
    expect(f.basicSalaryRm).toBe(1500);
    expect(f.otHours).toBe(10);
    expect(f.otPaidRm).toBe(0);
  });
  it("drafts never claim files are attached", () => {
    const r = runAgent({ message: "Basic RM1650, 16 hours OT, paid RM140 for OT" }, NOW);
    expect(r.report?.body).not.toContain("lampirkan");
  });
});

describe("QA 28 Nov · part-time", () => {
  it("PT-03: at or above the minimum, missing EPF is the subject (no RM0 'owed')", () => {
    const r = runAgent({ message: "Part-time RM9.50/hr, 80 hours this month, boss sets my shifts, no EPF" }, NOW);
    expect(r.totalRm).toBe(0);
    expect(r.report?.perkara).toContain("Caruman");
    expect(r.report?.body).not.toContain("RM0.00");
  });
  it("PT-02: no 'freelance' wording unless the user said it", () => {
    const r = runAgent({ message: "Part-time tuition teacher RM8/hr, 10 hours a week, boss sets my shifts" }, NOW);
    expect(r.findings.some((x) => x.workingEn.includes("freelance"))).toBe(false);
    expect(r.findings.some((x) => x.titleEn.startsWith("Fewer than 30%"))).toBe(true);
  });
});

describe("QA 28 Nov · SME", () => {
  it("SME-02/06: employers are routed to SME", () => {
    expect(classifyCase("My foreign worker Budi, how much EPF and SOCSO do I pay?")).toBe("sme");
    expect(classifyCase("Saya pemilik kedai kopi, berapa caruman untuk pekerja saya?")).toBe("sme");
  });
  it("SME-04/05: stamp duty questions are SME, with the duty worked out", () => {
    const r = runAgent({ message: "How much stamp duty for an employment contract with salary RM3500 a month?" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(10);
    const exempt = runAgent({ message: "Do I need to stamp a contract for RM2800 salary?" }, NOW);
    expect(exempt.findings[0].titleEn).toBe("Exempt from stamp duty");
  });
  it("SME-03: Budi (foreign, RM1,902.53) is PERKESO Category 1: RM34.15 / RM24.40 incl. Lindung", () => {
    const c = calculateSocsoAndEis(1902.53, "foreign", "under_60");
    expect(c.socsoEmployerRm).toBe(34.15);
    expect(c.socsoEmployeeRm).toBe(9.75);
    expect(c.eisEmployeeRm).toBe(0);
    expect(calculateLindung24Jam(1902.53, "foreign", false)).toBe(14.65);
    const a = auditEmployeePayroll({ id: "b", name: "Budi", citizenship: "foreign", ageGroup: "under_60", basicSalaryRm: 1751, fixedAllowanceRm: 0, commissionOrBonusRm: 0, normalDailyHours: 8, normalOtHours: 12, restDayHours: 0, publicHolidayHours: 0, lindung24JamOptOut: false });
    expect(a.expected.socsoEmployeeRm + a.expected.lindung24JamEmployeeRm).toBeCloseTo(24.4, 2);
  });
  it("a 2026 lease stamped late gets the s.47A penalty, not PKPS", () => {
    const r = calculateStampDuty2026({ instrumentType: "tenancy_workspace", monthlyWageOrRentRm: 4500, tenancyYears: 1, duplicateCopies: 1, signedDaysAgo: 45, alreadyStamped: false, asOf: "2026-11-28T00:00:00Z" });
    expect(r.pkpsAmnestyEligible).toBe(false);
    expect(r.latePenaltyRm).toBe(50);
    expect(r.duplicateDutyRm).toBe(10);
  });
  it("Item 34 copy duty is capped at the original's duty", () => {
    const r = calculateStampDuty2026({ instrumentType: "tenancy_workspace", monthlyWageOrRentRm: 300, tenancyYears: 1, duplicateCopies: 1, signedDaysAgo: 5, alreadyStamped: false });
    expect(r.principalDutyRm).toBe(15);
    expect(r.duplicateDutyRm).toBe(10);
    const tiny = calculateStampDuty2026({ instrumentType: "tenancy_workspace", monthlyWageOrRentRm: 100, tenancyYears: 1, duplicateCopies: 1, signedDaysAgo: 5, alreadyStamped: false });
    expect(tiny.duplicateDutyRm).toBe(tiny.principalDutyRm);
  });
});
