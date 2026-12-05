import { describe, expect, it } from "vitest";
import { isContractQuestion } from "@/lib/agent/contract";
import { runAgent } from "@/lib/agent/runAgent";
import { classifyCase, detectLanguage, extractFacts, guardFactsAgainstText } from "@/lib/agent/understand";
import { checkAmountsPreserved } from "@/lib/agent/report";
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
});

describe("partTimeEngine", () => {
  it("computes shortfall against RM8.72/hour", () => {
    expect(auditPartTimePay({ hourlyRateRm: 7.5, hoursThisMonth: 80, bossSetsShifts: true, epfDeducted: false }).shortfallRm).toBe(97.6);
  });
});
