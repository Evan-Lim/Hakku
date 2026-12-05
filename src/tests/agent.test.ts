import { describe, expect, it } from "vitest";
import { isContractQuestion } from "@/lib/agent/contract";
import { runAgent } from "@/lib/agent/runAgent";
import { classifyCase, detectLanguage, extractFacts, guardFactsAgainstText } from "@/lib/agent/understand";
import { checkAmountsPreserved } from "@/lib/agent/report";

describe("grounded financial updates", () => {
  const initial = {
    message: "I am a part-time worker in Selangor. My hourly rate is RM7.20 and I worked 36 hours this month.",
    answers: { caseType: "part_time", hourlyRateRm: 7.2, hoursThisMonth: 36, bossSetsShifts: true },
  };

  it("replaces stale pay and hours while preserving confirmed shifts", () => {
    expect(runAgent(initial).totalRm).toBe(54.72);
    const correction = "Correction: my hourly rate is RM7.60 and I worked 40 hours.";
    for (const request of [{ ...initial, correction }, { ...initial, message: initial.message + " " + correction }]) {
      const result = runAgent(request);
      expect(result.facts).toMatchObject({ hourlyRateRm: 7.6, hoursThisMonth: 40, bossSetsShifts: true });
      expect(result.totalRm).toBe(44.8);
      expect(result.report?.body).toContain("RM44.80");
      expect(result.report?.body).not.toContain("RM54.72");
      expect(result.portals[0]?.fields.find((field) => field.key === "description")?.value).toContain("RM44.80");
    }
  });

  it("withholds the prior report while a rate correction is unresolved", () => {
    const pending = runAgent({ ...initial, correction: "My hourly rate is RM7.60 or RM8.00, I worked 40 hours." });
    expect(pending.facts).toMatchObject({ hourlyRateRm: 7.2, hoursThisMonth: 40, bossSetsShifts: true });
    expect(pending.questions[0]?.key).toBe("hourlyRateRm");
    expect(pending.report).toBeNull();
    expect(pending.portals).toEqual([]);
    const clarified = runAgent({ ...initial, answers: { ...initial.answers, hoursThisMonth: pending.facts.hoursThisMonth, hourlyRateRm: 7.6 } });
    expect(clarified.report?.body).toContain("RM44.80");
  });

  it("rejects swapped overtime facts and unsupported shift control", () => {
    const source = "I worked 10 hours OT and received RM100 for OT.";
    expect(guardFactsAgainstText({ otHours: 100, otPaidRm: 10, bossSetsShifts: false }, source)).toEqual({});
    expect(guardFactsAgainstText({ otHours: 10, otPaidRm: 100 }, source)).toEqual({ otHours: 10, otPaidRm: 100 });
    expect(guardFactsAgainstText({ bossSetsShifts: false }, "I work part-time. My employer sets shifts.")).toEqual({});
    expect(guardFactsAgainstText({ bossSetsShifts: false }, "I work part-time. My employer does not set shifts.")).toEqual({ bossSetsShifts: false });
  });

  it("keeps the contribution statuses separate and out of the wage shortfall", () => {
    const message = "I work part-time in Selangor at RM7.60 per hour. I worked 36 hours this month and my boss sets my shifts.";
    const paid = runAgent({ message: message + " My EPF and SOCSO contributions were paid." });
    expect(paid.facts).toMatchObject({ epfStatus: "paid", socsoStatus: "paid" });
    expect(paid.totalRm).toBe(40.32);
    expect(paid.report?.body).not.toMatch(/KWSP|PERKESO/);
    const mixed = runAgent({ message: message + " EPF was paid, but SOCSO was not paid." });
    expect(mixed.facts).toMatchObject({ epfStatus: "paid", socsoStatus: "unpaid" });
    expect(mixed.findings.find((finding) => finding.titleEn.includes("SOCSO"))?.level).toBe("conditional");
    const unknown = runAgent({ message });
    expect(unknown.facts).toMatchObject({ epfStatus: "unknown", socsoStatus: "unknown" });
    expect(unknown.report?.body).not.toMatch(/KWSP|PERKESO/);
  });

  it("respects Net 30 for riders and asks when an agreed payment term is missing", () => {
    const message = "I am a delivery rider for Grab. RM450 payout is still pending, job completed 9 days ago";
    const dated = runAgent({ message: message + ", the agreed payment term is Net 30." });
    expect(dated.facts).toMatchObject({ hasPaymentTerm: true, contractPaymentDays: 30, daysSinceWorkCompleted: 9 });
    expect(dated.totalRm).toBe(0);
    expect(dated.report).toBeNull();
    expect(dated.findings[0]?.workingEn).toContain("21 days");
    const pending = runAgent({ message: message + ", we have an agreed payment term." });
    expect(pending.questions[0]?.key).toBe("contractPaymentDays");
    expect(pending.report).toBeNull();
    const overdue = runAgent({ message: message.replace("9 days", "32 days") + ", the agreed payment term is Net 30." });
    expect(overdue.totalRm).toBe(450);
    expect(overdue.findings[0]?.workingEn).toContain("your agreement gives 30 days");
  });
});
import { auditPartTimePay } from "@/lib/engines/partTimeEngine";

const NOW = new Date("2026-12-03T10:00:00+08:00");

describe("understand", () => {
  it("detects language", () => {
    expect(detectLanguage("Bos saya tak bayar OT")).toBe("ms");
    expect(detectLanguage("老板没给我加班费")).toBe("zh");
    expect(detectLanguage("என் சம்பளம் குறைவு")).toBe("ta");
    expect(detectLanguage("My boss underpaid my overtime")).toBe("en");
  });
  it("classifies cases", () => {
    expect(classifyCase("part-time cafe RM7.50 sejam")).toBe("part_time");
    expect(classifyCase("Grab suspend akaun saya 19 hari")).toBe("gig_rider");
    expect(classifyCase("client tak bayar invois RM2800")).toBe("freelancer");
    expect(classifyCase("gaji pokok RM1800, OT tak bayar")).toBe("employee");
  });
  it("drops numbers the user never typed", () => {
    expect(guardFactsAgainstText({ basicSalaryRm: 1800, otHours: 99 }, "gaji RM1,800")).toEqual({ basicSalaryRm: 1800 });
  });
});

describe("runAgent", () => {
  it("asks follow-up questions in the user's language when facts are missing", () => {
    const r = runAgent({ message: "老板没给我加班费" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.questions.length).toBeGreaterThan(0);
    expect(r.report).toBeNull();
    expect(r.handoff).toBeNull();
  });

  it("part-time: one prompt to a formal BM report and WFW fill plan", () => {
    const r = runAgent({ message: "I work part-time at a cafe, RM7.50 an hour, 80 hours this month, boss sets my shifts" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.totalRm).toBe(97.6);
    expect(r.report?.perkara).toMatch(/Gaji Minimum/);
    expect(r.report?.body).toContain("RM97.60");
    expect(r.portals[0].portalId).toBe("wfw");
    expect(r.portals[0].fields.find((f) => f.key === "icNumber")?.filledBy).toBe("user");
    expect(r.handoff?.userMust).toEqual(["login", "review", "submit"]);
  });

  it("gig rider: suspension payment is conditional, kept out of the total", () => {
    const r = runAgent({ message: "Grab gantung akaun saya 19 hari, purata RM110 sehari" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(0);
    expect(r.conditionalRm).toBe(1045);
    expect(r.portals[0].portalId).toBe("gig_eaduan");
  });

  it("freelancer: overdue invoice", () => {
    const r = runAgent({ message: "Klien tak bayar invois RM2,800, kerja siap 45 hari lalu" }, NOW);
    expect(r.totalRm).toBe(2800);
  });

  it("report amounts guard", () => {
    expect(checkAmountsPreserved("Jumlah RM97.60.", [97.6])).toBe(true);
    expect(checkAmountsPreserved("Jumlah RM100.00.", [97.6])).toBe(false);
  });

  it("part-time unpaid OT never asks for full-timer basic salary", () => {
    const q1 = runAgent({ message: "part time no pay ot" }, NOW);
    expect(q1.caseType).toBe("part_time");
    expect(q1.questions.map((q) => q.key)).not.toContain("basicSalaryRm");
    expect(q1.questions[0]?.key).toBe("hourlyRateRm");

    const q2 = runAgent({ message: "part time no pay ot", answers: { hourlyRateRm: 10 } }, NOW);
    expect(q2.questions.map((q) => q.key)).toEqual(["otHours"]);

    const done = runAgent({ message: "part time no pay ot", answers: { hourlyRateRm: 10, otHours: 8 } }, NOW);
    expect(done.totalRm).toBe(120);
    expect(done.report?.body).toContain("RM120.00");
  });

  it("event crew daily hours, Sabah Cap. 67 jurisdiction, and OT floor rate", () => {
    const r = runAgent({ message: "part time RM6/hr, 10 hours per day for 3 days for an event in KK, no OT" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sabah");
    expect(r.facts.partTimeScope).toBe("event");
    expect(r.facts.hoursThisMonth).toBe(30);
    expect(r.facts.otHours).toBe(6);
    expect(r.totalRm).toBe(160.08);
    expect(r.findings.some((f) => f.citation.includes("Sabah Labour Ordinance (Cap. 67)"))).toBe(true);
    expect(r.findings.some((f) => f.titleEn.includes("30%"))).toBe(false);
  });

  it("plain unpaid salary: EN, multi-turn, BM, ZH, shorthand k, and OT-only regression check", () => {
    const en = runAgent({ message: "My boss didn't pay my salary for 2 months. My basic salary is RM2,500." }, NOW);
    expect(en.caseType).toBe("employee");
    expect(en.facts.unpaidSalaryMonths).toBe(2);
    expect(en.totalRm).toBe(5000);
    expect(en.findings.some((f) => f.citation.includes("s.19"))).toBe(true);

    const askBasic = runAgent({ message: "Salary not paid for 2 months" }, NOW);
    expect(askBasic.questions.map((q) => q.key)).toEqual(["basicSalaryRm"]);
    const answered = runAgent({ message: "Salary not paid for 2 months", answers: { basicSalaryRm: 2500 } }, NOW);
    expect(answered.totalRm).toBe(5000);

    const ms = runAgent({ message: "Gaji saya RM2.2k tapi bos tak bayar 2 bulan" }, NOW);
    expect(ms.totalRm).toBe(4400);

    const zh = runAgent({ message: "老板欠我两个月薪水，月薪RM3,000" }, NOW);
    expect(zh.language).toBe("zh");
    expect(zh.caseType).toBe("employee");
    expect(zh.totalRm).toBe(6000);

    const otOnly = runAgent({ message: "I worked 20 hours overtime last month but OT was not paid. My basic salary is RM2,000." }, NOW);
    expect(otOnly.facts.unpaidSalaryMonths).toBeUndefined();
    expect(otOnly.caseType).toBe("employee");
  });

  it("GoGet standalone and Chinese 我是老板 SME 月租 extraction", () => {
    const goget = runAgent({ message: "GoGet belum bayar RM400 kerja siap 12 hari lalu" }, NOW);
    expect(goget.caseType).toBe("gig_rider");
    expect(goget.totalRm).toBe(400);

    const sme = runAgent({ message: "我是老板，要算3年店面租约印花税，月租RM4,000" }, NOW);
    expect(sme.caseType).toBe("sme");
    expect(sme.facts.stampMonthlyRm).toBe(4000);
    expect(sme.facts.stampYears).toBe(3);
    expect(sme.totalRm).toBe(576);

    expect(classifyCase("我老板欠我两个月薪水")).toBe("employee");
  });

  it("part-time standalone total hours vs OT hours extraction", () => {
    const pt = runAgent({ message: "im a partime, worked 40 hours, paid RM7/hr" }, NOW);
    expect(pt.caseType).toBe("part_time");
    expect(pt.facts.hourlyRateRm).toBe(7);
    expect(pt.facts.hoursThisMonth).toBe(40);
    expect(pt.questions.map((q) => q.key)).toEqual(["bossSetsShifts"]);

    const otFacts = extractFacts("part time RM10/hr, 8 hours OT not paid", "part_time");
    expect(otFacts.otHours).toBe(8);
    expect(otFacts.hoursThisMonth).toBeUndefined();
  });

  it("handles everyday spelling typos across roles with zero false positives", () => {
    const ptNoPay = runAgent({ message: "pert timme no pay ot" }, NOW);
    expect(ptNoPay.caseType).toBe("part_time");
    expect(ptNoPay.questions[0]?.key).toBe("hourlyRateRm");

    const ptWorked = runAgent({ message: "im a pert timme, worked 40 hrs, paid RM7/hr" }, NOW);
    expect(ptWorked.caseType).toBe("part_time");
    expect(ptWorked.facts.hourlyRateRm).toBe(7);
    expect(ptWorked.facts.hoursThisMonth).toBe(40);
    expect(ptWorked.questions.map((q) => q.key)).toEqual(["bossSetsShifts"]);

    const empTypo = runAgent({ message: "bos tak byar ovrtime 20 hours, salry RM2,000" }, NOW);
    expect(empTypo.caseType).toBe("employee");
    expect(empTypo.facts.basicSalaryRm).toBe(2000);
    expect(empTypo.facts.otHours).toBe(20);
    expect(empTypo.totalRm).toBe(288.6);

    const freeTypo = runAgent({ message: "clinet didnt pay my invoce RM2,800, 45 days ago" }, NOW);
    expect(freeTypo.caseType).toBe("freelancer");
    expect(freeTypo.totalRm).toBe(2800);

    const gigTypo = runAgent({ message: "Grab suspnd my account 19 days, average RM110 daily" }, NOW);
    expect(gigTypo.caseType).toBe("gig_rider");
    expect(gigTypo.conditionalRm).toBe(1045);

    expect(isContractQuestion("HR want me to sgin kontrek")).toBe(true);
    expect(classifyCase("please check my staff payroll")).toBe("sme");
    expect(isContractQuestion("web design invoice RM2,000")).toBe(false);
    expect(classifyCase("web design invoice RM2,000")).toBe("freelancer");
  });

  it("multi-day part-time OT, GIG-4 sejak guard, PT-4 weekly hours, SME stamp priority & EMP precision", () => {
    // PT-0: "part time neer pay ot 2 hours for 5 days" -> 10 OT hours -> RM150.00
    const pt0q = runAgent({ message: "part time neer pay ot 2 hours for 5 days" }, NOW);
    expect(pt0q.caseType).toBe("part_time");
    expect(pt0q.facts.otHours).toBe(10);
    expect(pt0q.facts.otPaidRm).toBe(0);
    expect(pt0q.questions.map((q) => q.key)).toEqual(["hourlyRateRm"]);

    const pt0done = runAgent({ message: "part time neer pay ot 2 hours for 5 days", answers: { hourlyRateRm: 10 } }, NOW);
    expect(pt0done.totalRm).toBe(150);
    expect(pt0done.report?.perkara).toMatch(/Kerja Lebih Masa/);

    // GIG-4: "sejak" must stay protected from mutating to "sejam"
    const gig4 = runAgent({ message: "Grab gantung akaun saya 18 hari, purata RM120 sehari, dan bayaran RM480 masih sangkut sejak 14 hari lepas." }, NOW);
    expect(gig4.caseType).toBe("gig_rider");
    expect(gig4.totalRm).toBe(480);
    expect(gig4.conditionalRm).toBe(1080);

    // PT-4: weekly Chinese hours -> 108.25h/month -> RM77.94
    const pt4 = runAgent({ message: "我做兼职店员，时薪RM8，每周25小时，老板排班，没扣EPF" }, NOW);
    expect(pt4.caseType).toBe("part_time");
    expect(pt4.facts.hoursThisMonth).toBe(108.25);
    expect(pt4.totalRm).toBe(77.94);

    // SME-1 & SME-2: stamp duty takes priority even if smeWorkerSalaryRm is set
    const sme1 = runAgent({ message: "I own a small cafe. How much stamp duty for an employment contract of RM2,800/month?", answers: { smeWorkerSalaryRm: 2800 } }, NOW);
    expect(sme1.caseType).toBe("sme");
    expect(sme1.totalRm).toBe(0);
    expect(sme1.findings[0]?.titleEn).toMatch(/Exempt from stamp duty/i);

    const sme2 = runAgent({ message: "As an SME owner, what is the stamp duty to stamp an employment contract paying RM5,200 a month?", answers: { smeWorkerSalaryRm: 5200 } }, NOW);
    expect(sme2.caseType).toBe("sme");
    expect(sme2.totalRm).toBe(10);
    expect(sme2.findings[0]?.titleEn).toMatch(/Stamp duty/i);

    // EMP-3 & EMP-5: exact deterministic extraction
    const emp3 = runAgent({ message: "Basic salary RM2,600. Last month I worked 10 hours normal overtime and 4 hours on my rest day, both unpaid." }, NOW);
    expect(emp3.facts.otHours).toBe(10);
    // RM187.50 OT (10h × RM12.50 × 1.5) + RM50.00 for 4 unpaid rest-day hours (half a day's pay, s.60(3)(a)).
    expect(emp3.totalRm).toBe(237.5);

    const emp5 = runAgent({ message: "我底薪RM2,080，我已经退出Lindung 24 Jam了，但老板还是扣我RM18.50，而且加班12小时没给钱" }, NOW);
    expect(emp5.facts.lindungDeductedRm).toBe(18.5);
    expect(emp5.totalRm).toBe(198.5);
  });
});

describe("partTimeEngine", () => {
  it("computes shortfall against RM8.72/hour", () => {
    expect(auditPartTimePay({ hourlyRateRm: 7.5, hoursThisMonth: 80, bossSetsShifts: true, epfDeducted: false }).shortfallRm).toBe(97.6);
  });
});
