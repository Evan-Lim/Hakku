import { describe, expect, it } from "vitest";
import { classifyCase } from "@/lib/agent/understand";
import { isContractQuestion } from "@/lib/agent/contract";
import { runAgent } from "@/lib/agent/runAgent";

const NOW = new Date("2026-12-04T22:00:00+08:00");

describe("5 roles × 3 unique scenarios (15 cases)", () => {
  // Employee (3)
  it("E1: BM unpaid salary 2 months with 2.5k shorthand in Penang", () => {
    const r = runAgent({ message: "Bos tak bayar gaji saya 2 bulan, gaji pokok RM2.5k, kerja kat Penang" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(5000);
    expect(r.findings.some((f) => f.citation.includes("s.19"))).toBe(true);
    expect(r.portals[0]?.portalId).toBe("wfw");
  });

  it("E2: fired without notice after 3 years service (6 weeks notice pay in lieu, s.12)", () => {
    const r = runAgent({ message: "My boss fired me today without any notice, I worked 3 years, basic salary RM3,000" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(4153.85);
    expect(r.findings.some((f) => f.citation.includes("s.12"))).toBe(true);
    expect(r.portals[0]?.portalId).toBe("wfw");
  });

  it("E3: Chinese non-manual accountant >RM4,000 conditional OT guard", () => {
    const r = runAgent({ message: "我老板没给我10小时加班费，我是会计师，底薪RM4,500" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(0);
    expect(r.conditionalRm).toBe(324.6);
    expect(r.findings[0]?.level).toBe("conditional");
  });

  // Part-Time (3)
  it("P1: 'part time no pay ot' never asks full-timer basic pay and computes 1.5x OT", () => {
    const step1 = runAgent({ message: "part time no pay ot" }, NOW);
    expect(step1.caseType).toBe("part_time");
    expect(step1.questions.map((q) => q.key)).toEqual(["hourlyRateRm", "otHours"]);

    const step2 = runAgent({ message: "part time no pay ot", answers: { hourlyRateRm: 10 } }, NOW);
    expect(step2.questions.map((q) => q.key)).toEqual(["otHours"]);

    const done = runAgent({ message: "part time no pay ot", answers: { hourlyRateRm: 10, otHours: 8 } }, NOW);
    expect(done.totalRm).toBe(120);
  });

  it("P2: KK Sabah event crew daily hours (10h/day × 3d) + Sabah Cap. 67 + RM8.72 OT floor", () => {
    const r = runAgent({ message: "Legal anot bos kat KK bayar RM6/hr je for event crew, 10 hours per day for 3 days, no OT" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sabah");
    expect(r.facts.partTimeScope).toBe("event");
    expect(r.facts.hoursThisMonth).toBe(30);
    expect(r.facts.otHours).toBe(6);
    expect(r.totalRm).toBe(160.08);
    expect(r.findings.some((f) => f.citation.includes("Sabah Labour Ordinance (Cap. 67)"))).toBe(true);
    expect(r.findings.some((f) => f.titleEn.includes("30%"))).toBe(false);
  });

  it("P3: Kuching Sarawak part-timer below RM8.72 called freelance with no EPF", () => {
    const r = runAgent({ message: "I work part-time in Kuching, RM8/hr, 90 hours this month, boss sets my shifts and calls me freelance, no EPF" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sarawak");
    expect(r.facts.calledFreelance).toBe(true);
    expect(r.totalRm).toBe(64.8);
    expect(r.findings.some((f) => f.citation.includes("Sarawak Bab 76"))).toBe(true);
  });

  // Gig Rider (3)
  it("G1: Grab suspension 19 days keeps 50% back-pay conditional", () => {
    const r = runAgent({ message: "Grab suspend akaun saya 19 hari, purata RM110 sehari" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(0);
    expect(r.conditionalRm).toBe(1045);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  it("G2: inDrive unpaid payout overdue 12 days -> 1-turn Act 872 s.11", () => {
    const r = runAgent({ message: "inDrive belum bayar RM450 saya, kerja siap 12 hari lalu" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(450);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  it("G3: Foodpanda wrongful RM150 penalty deduction without suspension questions", () => {
    const r = runAgent({ message: "Foodpanda potong RM150 penalti daripada bayaran saya tanpa sebab" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.questions).toEqual([]);
    expect(r.totalRm).toBe(150);
    expect(r.findings[0]?.titleEn).toMatch(/penalty deduction/i);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  // Freelancer (3)
  it("F1: direct client unpaid RM3,500 invoice routes to Small Claims (Order 93)", () => {
    const r = runAgent({ message: "Klien langsung tak bayar invois RM3,500, projek siap 40 hari lalu" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(3500);
    expect(r.portals[0]?.portalId).toBe("small_claims");
  });

  it("F2: direct client Net 30 invoice RM8,000 delivered 12 days ago -> RM0 overdue + >RM5k note", () => {
    const msg = "Direct client hasn't paid my RM8,000 web design invoice, delivered 12 days ago, Net 30";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(0);
    expect(r.findings.some((f) => f.titleEn.includes("not late yet"))).toBe(true);
    expect(r.findings.some((f) => f.workingEn.includes("above RM5,000"))).toBe(true);
  });

  it("F3: freelance graphic designer on Upwork unpaid after delivery -> freelancer via platform (gig_eaduan)", () => {
    const r = runAgent({ message: "Freelance graphic designer on Upwork, RM1,800 unpaid 15 days after delivery, no agreed payment term" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.facts.viaPlatform).toBe(true);
    expect(r.totalRm).toBe(1800);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  // SME (3)
  it("S1: Chinese boss 3-year shop tenancy stamp duty with 月租RM4,000", () => {
    const r = runAgent({ message: "我是老板，要算3年店面租约印花税，月租RM4,000" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(576);
    expect(r.portals[0]?.portalId).toBe("mytax");
  });

  it("S2: employment contract stamp duty exempt at RM2,800/month under Item 4", () => {
    const msg = "I'm the employer, do I need to pay stamp duty on an employment contract for RM2,800/month salary?";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(0);
    expect(r.findings[0]?.titleEn).toMatch(/Exempt from stamp duty/i);
  });

  it("S3: SME owner foreign worker at RM1,800 -> 2% EPF + SOCSO Cat 1 + EIS RM0.00", () => {
    const r = runAgent({ message: "I'm an SME owner hiring a foreign worker at RM1,800 basic salary, what EPF SOCSO EIS do I pay?" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.questions).toEqual([]);
    expect(r.findings[0]?.titleEn).toMatch(/Foreign worker/i);
    expect(r.findings[0]?.workingEn).toContain("RM36.00 employer + RM36.00 employee");
    expect(r.findings[0]?.workingEn).toContain("EIS: RM0.00");
    expect(classifyCase("我老板欠我两个月薪水")).toBe("employee");
  });
});
