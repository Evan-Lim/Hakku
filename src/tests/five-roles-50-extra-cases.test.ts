import { describe, expect, it } from "vitest";
import { isContractQuestion } from "@/lib/agent/contract";
import { runAgent } from "@/lib/agent/runAgent";

const NOW = new Date("2026-12-04T22:45:00+08:00");

describe("5 roles × 10 additional unique scenarios (50 extra cases)", () => {
  // 1. Employee (E6–E15)
  it("E6: Sandakan Sabah last-month unpaid salary cites Sabah Cap. 67 s.108", () => {
    const r = runAgent({ message: "Work in Sandakan, my boss didn't pay my salary last month, basic pay is RM2,000" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.facts.jurisdiction).toBe("sabah");
    expect(r.facts.unpaidSalaryMonths).toBe(1);
    expect(r.totalRm).toBe(2000);
    expect(r.findings.some((f) => f.citation.includes("Sabah Labour Ordinance (Cap. 67), s.108"))).toBe(true);
  });

  it("E7: Miri Sarawak fired with 1 year service -> 4 weeks notice pay in lieu (s.11)", () => {
    const r = runAgent({ message: "In Miri, fired without notice today after 1 year, basic salary RM2,600" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.facts.jurisdiction).toBe("sarawak");
    expect(r.totalRm).toBe(2400);
    expect(r.findings.some((f) => f.citation.includes("Sarawak Labour Ordinance (Cap. 76), s.11"))).toBe(true);
  });

  it("E8: RM1,500 basic + RM300 allowance below RM1,700 basic wage floor", () => {
    const r = runAgent({ message: "Gaji pokok RM1,500 dan elaun RM300 setiap bulan, bekerja sepenuh masa" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(200);
    expect(r.findings.some((f) => f.amountRm === 200)).toBe(true);
  });

  it("E9: Lindung 24 Jam improper RM15.40 deduction after opt-out", () => {
    const r = runAgent({ message: "Basic salary RM2,000, company deducted RM15.40 for Lindung 24 Jam even though I opted out" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.facts.optedOutLindung).toBe(true);
    expect(r.totalRm).toBe(15.4);
  });

  it("E10: BM rest-day + public-holiday hours kept conditional (not 1.5x normal OT)", () => {
    const r = runAgent({ message: "Gaji pokok RM2,000, kerja 8 jam pada hari rehat dan 8 jam pada cuti umum" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBe(0);
    expect(r.findings.some((f) => f.level === "conditional" && f.citation.includes("s.60(3) & s.60D(3)"))).toBe(true);
  });

  it("E11: Tamil unpaid OT with RM2,000 salary and 10 hours OT unpaid", () => {
    const r = runAgent({ message: "என் சம்பளம் RM2,000, 10 மணி நேரம் கூடுதல் நேர வேலை கொடுக்கவில்லை" }, NOW);
    expect(r.language).toBe("ta");
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBeGreaterThan(100);
  });

  it("E12: Chinese 3-month unpaid salary with RM2,000 basic + RM300 allowance -> RM6,900", () => {
    const r = runAgent({ message: "我老板拖欠工资3个月，底薪RM2,000，津贴RM300" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("employee");
    expect(r.facts.unpaidSalaryMonths).toBe(3);
    expect(r.totalRm).toBe(6900);
  });

  it("E13: partial OT shortfall preserves employer company name, staff ID, and branch in BM draft", () => {
    const r = runAgent({ message: "Staff ID EMP-108 at Damansara branch of Mega Retail Sdn Bhd: basic salary RM1,700, 12 hours OT, paid RM50 for OT" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.totalRm).toBeGreaterThan(90);
    expect(r.report?.body).toContain("Mega Retail Sdn Bhd");
    expect(r.report?.body).toContain("EMP-108");
    expect(r.report?.body).toContain("Damansara");
  });

  it("E14: lump-sum unpaid salary without basicSalaryRm (RM3,200) causes zero false min-wage warning", () => {
    const r = runAgent({ message: "My boss hasn't paid me RM3,200 unpaid salary" }, NOW);
    expect(r.caseType).toBe("employee");
    expect(r.questions).toEqual([]);
    expect(r.totalRm).toBe(3200);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]?.titleEn).toBe("Unpaid salary");
  });

  it("E15: negative basic salary triggers warning and asks basicSalaryRm again", () => {
    const r = runAgent({ message: "My salary is RM-1500 and boss didn't pay OT" }, NOW);
    expect(r.inputWarnings.length).toBeGreaterThan(0);
    expect(r.questions.some((q) => q.key === "basicSalaryRm")).toBe(true);
  });

  // 2. Part-Time (P6–P15)
  it("P6: BM kerja sambilan RM7/hr × 60 hours -> RM103.20 shortfall", () => {
    const r = runAgent({ message: "Saya kerja sambilan di kedai kopi, bayaran RM7 sejam, kerja 60 jam bulan ini, bos tetapkan syif saya" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.language).toBe("ms");
    expect(r.totalRm).toBe(103.2);
  });

  it("P7: weekly hours (15 hours a week × 4.33) converted cleanly at RM7.76/hr -> RM62.35", () => {
    const r = runAgent({ message: "Part time tutor paid RM7.76/hr, working 15 hours per week, boss sets my shifts" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.hoursThisMonth).toBe(64.95);
    expect(r.totalRm).toBe(62.35);
  });

  it("P8: Chinese part-time 时薪RM6 × 50 hours -> RM136.00 shortfall", () => {
    const r = runAgent({ message: "我做兼职，时薪RM6，这个月工作50小时，老板排班" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("part_time");
    expect(r.totalRm).toBe(136);
  });

  it("P9: above minimum wage RM12/hr with 5 hours unpaid OT -> RM90.00", () => {
    const r = runAgent({ message: "Part-time barista RM12/hr, worked 5 hours OT unpaid" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.totalRm).toBe(90);
  });

  it("P10: partial OT underpayment RM10/hr × 1.5 × 4h = RM60 minus RM20 paid -> RM40.00", () => {
    const r = runAgent({ message: "Part time worker paid RM10 per hour, worked 4 hours OT and only got RM20 for OT" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.totalRm).toBe(40);
  });

  it("P11: Tawau Sabah roadshow 9h/day × 4 days at RM8.72/hr, no OT -> Sabah Cap. 67 4h OT", () => {
    const r = runAgent({ message: "Part time roadshow promoter in Tawau, RM8.72/hr, 9 hours per day for 4 days, no OT" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sabah");
    expect(r.facts.partTimeScope).toBe("event");
    expect(r.facts.hoursThisMonth).toBe(36);
    expect(r.facts.otHours).toBe(4);
    expect(r.totalRm).toBe(52.32);
    expect(r.findings.some((f) => f.citation.includes("Sabah Labour Ordinance (Cap. 67)"))).toBe(true);
  });

  it("P12: fair RM10/hr part-time without boss-set shifts -> RM0 owed and no report", () => {
    const r = runAgent({ message: "Part-time helper RM10/hr, 70 hours this month", answers: { bossSetsShifts: "false" } }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.totalRm).toBe(0);
    expect(r.report).toBeNull();
  });

  it("P13: Tamil part-time RM7/hr × 40h -> RM68.80", () => {
    const r = runAgent({ message: "நான் பகுதி நேர வேலை செய்கிறேன் RM7/hr, 40 மணி நேரம் மாதம், ஷிப்ட் முதலாளி போடுகிறார்" }, NOW);
    expect(r.language).toBe("ta");
    expect(r.caseType).toBe("part_time");
    expect(r.totalRm).toBe(68.8);
  });

  it("P14: 'partimer' typo RM9/hr + 6 hours OT no pay ot -> RM81.00 in 1 turn", () => {
    const r = runAgent({ message: "im a partimer paid RM9/hr, worked 6 hours OT no pay ot" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.questions).toEqual([]);
    expect(r.totalRm).toBe(81);
  });

  it("P15: Sibu Sarawak event helper 11h/day × 2 days at RM6/hr, no OT -> RM59.84 + RM78.48 = RM138.32", () => {
    const r = runAgent({ message: "Event crew in Sibu paid RM6/hr, 11 hours per day for 2 days, no OT" }, NOW);
    expect(r.caseType).toBe("part_time");
    expect(r.facts.jurisdiction).toBe("sarawak");
    expect(r.facts.hoursThisMonth).toBe(22);
    expect(r.facts.otHours).toBe(6);
    expect(r.totalRm).toBe(138.32);
    expect(r.findings.some((f) => f.citation.includes("Sarawak Labour Ordinance (Cap. 76)"))).toBe(true);
  });

  // 3. Gig Rider (G6–G15)
  it("G6: ShopeeFood 10-day late payout -> RM280 (3 days late)", () => {
    const r = runAgent({ message: "ShopeeFood rider belum bayar RM280, siap 10 hari lepas" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(280);
    expect(r.findings[0]?.workingEn).toContain("3 days late");
  });

  it("G7: AirAsia Ride 5-day suspension RM120/day -> RM300 conditional", () => {
    const r = runAgent({ message: "AirAsia Ride suspended my account 5 days, average daily earnings RM120" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(0);
    expect(r.conditionalRm).toBe(300);
  });

  it("G8: Maxim rider preserves Rider ID MX-4410 and RM520 late payout in BM draft", () => {
    const r = runAgent({ message: "Maxim rider ID MX-4410, payout RM520 pending 14 days ago" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(520);
    expect(r.report?.body).toContain("MX-4410");
  });

  it("G9: Chinese gig rider 16-day suspension RM90/day -> RM720 conditional", () => {
    const r = runAgent({ message: "我做Grab骑手，账号被停16天，每天赚RM90" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("gig_rider");
    expect(r.conditionalRm).toBe(720);
  });

  it("G10: BM Foodpanda suspension missing average daily earnings asks in BM", () => {
    const r = runAgent({ message: "Akaun Foodpanda saya digantung 10 hari" }, NOW);
    expect(r.language).toBe("ms");
    expect(r.caseType).toBe("gig_rider");
    expect(r.questions.map((q) => q.key)).toEqual(["averageDailyEarningsRm"]);
  });

  it("G11: GoGet fine RM95 wrongful penalty -> 1-turn RM95", () => {
    const r = runAgent({ message: "GoGet rider fined RM95 penalty without reason" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.questions).toEqual([]);
    expect(r.totalRm).toBe(95);
  });

  it("G12: combined Grab 15-day suspension + RM600 payout completed 12 days ago -> RM600 owed + RM750 conditional", () => {
    const r = runAgent({ message: "Grab suspended my account 15 days at RM100 daily, and still owes RM600 payout from 12 days ago" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(600);
    expect(r.conditionalRm).toBe(750);
  });

  it("G13: Chinese Grab platform penalty deduction RM120 -> 1-turn RM120", () => {
    const r = runAgent({ message: "Grab骑手被扣款RM120罚款，没有理由" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(120);
  });

  it("G14: Tamil delivery rider 12-day suspension at RM80/day -> RM480 conditional", () => {
    const r = runAgent({ message: "என் ரைடர் கணக்கு 12 நாட்கள் இடைநிறுத்தப்பட்டது, தினசரி வருமானம் RM80" }, NOW);
    expect(r.language).toBe("ta");
    expect(r.caseType).toBe("gig_rider");
    expect(r.conditionalRm).toBe(480);
  });

  it("G15: Deliveroo rider RM250 finished 5 days ago (within 7 days -> RM0 overdue)", () => {
    const r = runAgent({ message: "Deliveroo rider, RM250 unpaid 5 days ago" }, NOW);
    expect(r.caseType).toBe("gig_rider");
    expect(r.totalRm).toBe(0);
    expect(r.findings[0]?.titleEn).toMatch(/not late yet/i);
  });

  // 4. Freelancer (F6–F15)
  it("F6: Net 14 invoice RM2,200 overdue 20 days -> RM2,200 (6 days late)", () => {
    const r = runAgent({ message: "Client owes RM2,200 invoice, Net 14, finished work 20 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(2200);
    expect(r.findings[0]?.workingEn).toContain("6 days late");
  });

  it("F7: Fiverr platform freelancer overdue 15 days -> RM950 on gig_eaduan", () => {
    const r = runAgent({ message: "Freelancer on Fiverr, RM950 unpaid 15 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.facts.viaPlatform).toBe(true);
    expect(r.totalRm).toBe(950);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  it("F8: preserves company name Maju Media Sdn Bhd & INV-2026-305 in report", () => {
    const r = runAgent({ message: "Maju Media Sdn Bhd belum bayar invois INV-2026-305 RM4,200, siap 25 hari lalu" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(4200);
    expect(r.report?.body).toContain("Maju Media Sdn Bhd");
    expect(r.report?.body).toContain("INV-2026-305");
    expect(r.portals[0]?.portalId).toBe("small_claims");
  });

  it("F9: Net 60 invoice delivered 40 days ago -> RM0 overdue (due in 20 days)", () => {
    const r = runAgent({ message: "Freelance copywriter invoice RM4,000, Net 60, delivered 40 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(0);
    expect(r.findings[0]?.workingEn).toContain("due in 20 days");
  });

  it("F10: BM freelance tutor missing invoice amount asks invoiceAmountRm in BM", () => {
    const r = runAgent({ message: "Saya tutor bebas, klien belum bayar kerja siap 14 hari lalu" }, NOW);
    expect(r.language).toBe("ms");
    expect(r.caseType).toBe("freelancer");
    expect(r.questions.map((q) => q.key)).toEqual(["invoiceAmountRm"]);
  });

  it("F11: videographer shorthand RM3.5k overdue 18 days -> RM3,500", () => {
    const r = runAgent({ message: "Freelance videographer invoice RM3.5k unpaid 18 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(3500);
  });

  it("F12: UI designer invoice bypasses Contract Check & computes RM2,900", () => {
    const msg = "UI designer direct client hasn't paid RM2,900 invoice delivered 14 days ago";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(2900);
  });

  it("F13: overdue RM12,000 direct client gives Legal Aid advice (above RM5,000 limit)", () => {
    const r = runAgent({ message: "Developer freelance project invoice RM12,000 overdue 30 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(12000);
    expect(r.findings.some((f) => f.workingEn.includes("above RM5,000"))).toBe(true);
  });

  it("F14: Freelancer.com platform invoice routes to gig_eaduan", () => {
    const r = runAgent({ message: "Translator job on Freelancer.com, RM1,400 unpaid 21 days ago" }, NOW);
    expect(r.caseType).toBe("freelancer");
    expect(r.facts.viaPlatform).toBe(true);
    expect(r.totalRm).toBe(1400);
    expect(r.portals[0]?.portalId).toBe("gig_eaduan");
  });

  it("F15: Tamil freelancer overdue invoice RM1,500 after 15 days", () => {
    const r = runAgent({ message: "வாடிக்கையாளர் RM1,500 விலைப்பட்டியல் 15 நாட்கள் ஆகியும் செலுத்தவில்லை" }, NOW);
    expect(r.language).toBe("ta");
    expect(r.caseType).toBe("freelancer");
    expect(r.totalRm).toBe(1500);
  });

  // 5. SME (S6–S15)
  it("S6: 1-year shop lease RM2,000/month stamp duty -> RM96 (Item 49(a))", () => {
    const r = runAgent({ message: "My company needs stamp duty for a 1-year shop lease at RM2,000 rent per month" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(96);
    expect(r.portals[0]?.portalId).toBe("mytax");
  });

  it("S7: 2-year BM tenancy agreement RM3,000/month -> RM432", () => {
    const r = runAgent({ message: "Kedai saya ada perjanjian sewa 2 tahun pada sewa RM3,000 sebulan" }, NOW);
    expect(r.language).toBe("ms");
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(432);
  });

  it("S8: 5-year office lease RM5,000/month stamp duty (>3 years tier RM5 per RM250 -> RM1,200)", () => {
    const r = runAgent({ message: "Syarikat saya mahu setem sewa pejabat 5 tahun sewa RM5,000 sebulan" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(1200);
  });

  it("S9: boundary RM3,000/month employment contract stamp duty exempt under Item 4", () => {
    const msg = "Employer stamp duty check for employment contract salary RM3,000 per month";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(0);
    expect(r.findings[0]?.titleEn).toMatch(/Exempt from stamp duty/i);
  });

  it("S10: boundary RM3,001/month employment contract stamp duty RM10.00 under Item 4", () => {
    const msg = "Employer stamp duty check for employment contract salary RM3,001 per month";
    expect(isContractQuestion(msg)).toBe(false);
    const r = runAgent({ message: msg }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.totalRm).toBe(10);
  });

  it("S11: foreign worker paid RM1,500 uses statutory RM1,700 floor -> 2% EPF RM34 + RM34, EIS RM0.00", () => {
    const r = runAgent({ message: "My shop is hiring a foreign worker at RM1,500 basic salary, check EPF SOCSO EIS" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.findings[0]?.workingEn).toContain("basic salary floor is RM1,700.00");
    expect(r.findings[0]?.workingEn).toContain("RM34.00 employer + RM34.00 employee");
    expect(r.findings[0]?.workingEn).toContain("EIS: RM0.00");
  });

  it("S12: local worker at RM6,000 uses 12% employer EPF tier (RM720 employer + RM660 employee)", () => {
    const r = runAgent({ message: "My company is checking EPF SOCSO EIS for local worker salary RM6,000" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.findings[0]?.workingEn).toContain("12% ER / 11% EE");
    expect(r.findings[0]?.workingEn).toContain("RM720.00 employer + RM660.00 employee");
  });

  it("S13: Chinese SME boss hiring foreign worker RM2,000 -> 2% EPF RM40 + RM40 & EIS RM0.00", () => {
    const r = runAgent({ message: "我是老板，聘请外劳底薪RM2,000，要付多少EPF和SOCSO？" }, NOW);
    expect(r.language).toBe("zh");
    expect(r.caseType).toBe("sme");
    expect(r.findings[0]?.workingEn).toContain("RM40.00 employer + RM40.00 employee");
    expect(r.findings[0]?.workingEn).toContain("EIS: RM0.00");
  });

  it("S14: generic payroll audit without salary asks payrollFile upload", () => {
    const r = runAgent({ message: "I'm the employer, please check my staff payroll" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.questions.map((q) => q.key)).toEqual(["payrollFile"]);
  });

  it("S15: SME lease stamp duty missing tenancy years asks stampYears", () => {
    const r = runAgent({ message: "My shop tenancy rent RM3,200/month, calculate stamp duty" }, NOW);
    expect(r.caseType).toBe("sme");
    expect(r.questions.map((q) => q.key)).toEqual(["stampYears"]);
  });
});
