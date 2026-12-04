import { describe, expect, it } from "vitest";
import { isContractQuestion } from "@/lib/agent/contract";
import { runAgent } from "@/lib/agent/runAgent";
import { classifyCase } from "@/lib/agent/understand";

const NOW = new Date("2026-12-04T22:20:00+08:00");

describe("5 roles × 5 unique scenarios (25 cases)", () => {
  // 1. Employee (E1–E5)
  it("E1: BM unpaid salary 2 months with RM2.5k shorthand in Penang", () => {
    const r = runAgent({ message: "Bos tak bayar gaji saya 2 bulan, gaji pokok RM2.5k, kerja kat Penang" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(5000);
    expect(r.findings.some((f) => f.citation.includes("s.19"))).toBe(true);
    expect(r.portals[0]?.portalId).toBe("wfw");
  });

  it("E2: fired without notice after 3 years service (6 weeks notice pay, s.12)", () => {
    const r = runAgent({ message: "My boss fired me today without any notice, I worked 3 years, basic salary RM3,000" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(4153.85);
    expect(r.findings.some((f) => f.citation.includes("s.12"))).toBe(true);
  });

  it("E3: Chinese accountant >RM4,000 keeps statutory OT conditional", () => {
    const r = runAgent({ message: "我老板没给我10小时加班费，我是会计师，底薪RM4,500" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(0);
    expect(r.conditionalRm).toBe(324.6);
    expect(r.findings[0]?.level).toBe("conditional");
  });

  it("E4: bare 'fired today without notice' multi-turn asks salary & years -> 8 weeks RM4,800", () => {
    const q1 = runAgent({ message: "My boss fired me today without notice" }, NOW);
    expect(q1.caseType).toBe("employee");
    expect(q1.questions.map((q) => q.key)).toEqual(["basicSalaryRm", "yearsOfService"]);

    const done = runAgent(
      { message: "My boss fired me today without notice", answers: { basicSalaryRm: 2600, yearsOfService: 6 } },
      NOW
    );
    expect(done.totalRm).toBe(4800);
    expect(done.findings.some((f) => f.citation.includes("s.12"))).toBe(true);
  });

  it("E5: lorry driver >RM4,000 manual/driver OT + no EPF info", () => {
    const r = runAgent(
      { message: "I am a lorry driver earning basic RM4,200, worked 10 hours OT unpaid, and no EPF deducted" },
      NOW
    );
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBeGreaterThan(300);
    expect(r.findings.some((f) => f.titleEn.includes("EPF"))).toBe(true);
  });

  // 2. Part-Time (P1–P5)
  it("P1: typo 'im a partime no pay ot' never asks full-timer basic salary", () => {
    const q1 = runAgent({ message: "im a partime no pay ot" }, NOW);
    expect(q1.caseType).toBe("part_time");
    expect(q1.questions.map((q) => q.key)).toEqual(["hourlyRateRm", "otHours"]);

    const done = runAgent({ message: "im a partime no pay ot", answers: { hourlyRateRm: 10, otHours: 8 } }, NOW);
    expect(done.totalRm).toBe(120);
  });

  it("P2: mid-turn role correction ('no pay ot' -> 'im a partime') switches to hourlyRateRm", () => {
    const qWrong = runAgent({ message: "no pay ot" }, NOW);
    expect(qWrong.caseType).toBe("employee");
    expect(qWrong.questions[0]?.key).toBe("basicSalaryRm");

    expect(classifyCase("im a partime")).toBe("part_time");
    const corrected = runAgent({ message: "no pay ot. im a partime", caseTypeHint: "part_time" }, NOW);
    expect(corrected.caseType).toBe("part_time");
    expect(corrected.questions[0]?.key).toBe("hourlyRateRm");

    const done = runAgent(
      { message: "no pay ot. im a partime", caseTypeHint: "part_time", answers: { hourlyRateRm: 10, otHours: 8 } },
      NOW
    );
    expect(done.totalRm).toBe(120);
  });

  it("P3: KK Sabah event crew daily hours (10h/day × 3d) + Sabah Cap. 67 + RM8.72 OT floor", () => {
    const r = runAgent({ message: "Legal anot bos kat KK bayar RM6/hr je for event crew, 10 hours per day for 3 days, no OT" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sabah");
    expect(r.facts.partTimeScope).toBe("event");
    expect(r.totalRm).toBe(160.08);
    expect(r.findings.some((f) => f.citation.includes("Sabah Labour Ordinance (Cap. 67)"))).toBe(true);
    expect(r.findings.some((f) => f.titleEn.includes("30%"))).toBe(false);
  });

  it("P4: Kuching Sarawak part-timer below RM8.72 called freelance with no EPF", () => {
    const r = runAgent({ message: "I work part-time in Kuching, RM8/hr, 90 hours this month, boss sets my shifts and calls me freelance, no EPF" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sarawak");
    expect(r.totalRm).toBe(64.8);
    expect(r.findings.some((f) => f.citation.includes("Sarawak Bab 76"))).toBe(true);
  });

  it("P5: multi-turn event daily hours ('i work partime for an event RM7/hr, 10 hours per day, no OT') asks daysWorked -> 2 days", () => {
    const q1 = runAgent({ message: "i work partime for an event RM7/hr, 10 hours per day, no OT" }, NOW);
    expect(q1.caseType).toBe("part_time");
    expect(q1.questions.map((q) => q.key)).toEqual(["daysWorked", "otHours"]);

    const done = runAgent(
      { message: "i work partime for an event RM7/hr, 10 hours per day, no OT", answers: { daysWorked: 2 } },
      NOW
    );
    expect(done.facts.hoursThisMonth).toBe(20);
    expect(done.facts.otHours).toBe(4);
    expect(done.totalRm).toBe(86.72);
  });

  // 3. Gig Rider (G1–G5)
  it("G1: Grab 19-day suspension keeps 50% back-pay conditional", () => {
    const r = runAgent({ message: "Grab suspend akaun saya 19 hari, purata RM110 sehari" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(0);
    expect(r.conditionalRm).toBe(1045);
  });

  it("G2: inDrive unpaid payout overdue 12 days -> 1-turn RM450 Act 872 s.11", () => {
    const r = runAgent({ message: "inDrive belum bayar RM450 saya, kerja siap 12 hari lalu" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(450);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  it("G3: Foodpanda wrongful RM150 penalty deduction without bogus payout/suspension questions", () => {
    const r = runAgent({ message: "Foodpanda potong RM150 penalti daripada bayaran saya tanpa sebab" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.questions).toEqual([]);
    expect(r.totalRm).toBe(150);
    expect(r.findings[0]?.titleEn).toMatch(/penalty deduction/i);
  });

  it("G4: Lalamove RM320 unpaid 4 days ago (within 7-day statutory window -> RM0 overdue)", () => {
    const r = runAgent({ message: "Lalamove rider, RM320 payout unpaid, finished work 4 days ago" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(0);
    expect(r.findings[0]?.titleEn).toMatch(/not late yet/i);
  });

  it("G5: Grab 10-day suspension + RM80 wrongful penalty separates Owed Now (RM80) from Possible Later (RM500)", () => {
    const r = runAgent({ message: "Grab suspended me 10 days, avg RM100/day, and deducted RM80 penalty" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.questions).toEqual([]);
    expect(r.totalRm).toBe(80);
    expect(r.conditionalRm).toBe(500);
    expect(r.findings.some((f) => f.titleEn.includes("penalty deduction"))).toBe(true);
    expect(r.findings.some((f) => f.level === "conditional" && f.amountRm === 500)).toBe(true);
  });

  // 4. Freelancer (F1–F5)
  it("F1: BM direct client RM3,500 invoice overdue -> Small Claims Order 93", () => {
    const r = runAgent({ message: "Klien langsung tak bayar invois RM3,500, projek siap 40 hari lalu" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(3500);
    expect(r.portals[0]?.portalId).toBe("small_claims");
  });

  it("F2: Net 30 RM8,000 web design invoice (12 days ago) bypasses contract check & shows not late yet + >RM5k note", () => {
    const msg = "Direct client hasn't paid my RM8,000 web design invoice, delivered 12 days ago, Net 30";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(0);
    expect(r.findings.some((f) => f.titleEn.includes("not late yet"))).toBe(true);
    expect(r.findings.some((f) => f.workingEn.includes("above RM5,000"))).toBe(true);
  });

  it("F3: freelance graphic designer on Upwork after delivery -> freelancer via platform (gig_eaduan)", () => {
    const r = runAgent({ message: "Freelance graphic designer on Upwork, RM1,800 unpaid 15 days after delivery, no agreed payment term" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.facts.viaPlatform).toBe(true);
    expect(r.totalRm).toBe(1800);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  it("F4: direct client Net 30 RM7,500 invoice 45 days overdue -> RM7,500 + above RM5,000 legal advice note", () => {
    const r = runAgent({ message: "Client owes me RM7,500 invoice, Net 30, delivered 45 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(7500);
    expect(r.findings.some((f) => f.workingEn.includes("above RM5,000"))).toBe(true);
  });

  it("F5: Chinese direct client RM2,400 invoice finished 20 days ago (20天前)", () => {
    const r = runAgent({ message: "客户欠我发票RM2,400，工作20天前完成了" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("freelancer");
    expect(r.facts.daysSinceWorkCompleted).toBe(20);
    expect(r.totalRm).toBe(2400);
    expect(r.portals[0]?.portalId).toBe("small_claims");
  });

  // 5. SME (S1–S5)
  it("S1: Chinese shop tenancy stamp duty with 月租RM4,000", () => {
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

  it("S3: SME owner hiring foreign worker at RM1,800 -> 2% EPF + SOCSO Cat 1 + EIS RM0.00", () => {
    const r = runAgent({ message: "I'm an SME owner hiring a foreign worker at RM1,800 basic salary, what EPF SOCSO EIS do I pay?" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.questions).toEqual([]);
    expect(r.findings[0]?.workingEn).toContain("RM36.00 employer + RM36.00 employee");
    expect(r.findings[0]?.workingEn).toContain("EIS: RM0.00");
  });

  it("S4: BM SME owner checking local worker RM2,500 EPF/SOCSO/EIS breakdown", () => {
    const r = runAgent({ message: "Saya majikan, kira caruman KWSP PERKESO SIP untuk pekerja tempatan gaji RM2,500" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.questions).toEqual([]);
    expect(r.findings[0]?.titleEn).toMatch(/Local employee statutory payroll check/i);
    expect(r.findings[0]?.workingMs).toContain("KWSP");
  });

  it("S5: cafe owner stamping RM3,500 employment contract -> RM10.00 (bypasses Contract Check)", () => {
    const msg = "I own a cafe, need to stamp an employment contract for RM3,500/month manager";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(10);
    expect(r.portals[0]?.portalId).toBe("mytax");
  });
});
