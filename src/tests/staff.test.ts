import { describe, expect, it } from "vitest";
import {
  getStaffGreeting,
  guardStaffFactsAgainstText,
  runStaffTurn,
  scrubPiiText,
} from "@/lib/staff/staffEngine";
import type { StaffCaseFacts, StaffCategory, StaffLang } from "@/lib/staff/types";
import { recentStaffHistory } from "@/lib/staff/types";

function walkTurns(inputs: string[], lang: StaffLang = "en") {
  let category: StaffCategory | null = null;
  let facts: StaffCaseFacts = {};
  let last = runStaffTurn({ lang, userInput: inputs[0] });
  category = last.category;
  facts = last.facts;
  for (let i = 1; i < inputs.length; i++) {
    last = runStaffTurn({ lang, userInput: inputs[i], category, facts });
    category = last.category;
    facts = last.facts;
  }
  return last;
}

describe("Hakku Virtual Staff 4-Category Detailed Engine", () => {
  it("recalculates the chat and both drafts when a worker corrects an already confirmed hourly rate", () => {
    const initial = runStaffTurn({
      lang: "en",
      userInput: "我在雪兰莪做兼职，时薪RM7.20，总共36小时。老板安排班次。",
    });
    expect(initial.action).toBe("resolve");
    expect(initial.report?.confirmedTotalRm).toBe(54.72);

    const corrected = runStaffTurn({
      lang: "en",
      category: initial.category,
      facts: initial.facts,
      userInput: "Correction: my hourly rate is RM7.60, not RM7.20. The 36 hours are correct.",
    });

    expect(corrected.action).toBe("resolve");
    expect(corrected.facts).toMatchObject({ hourlyRateRm: 7.6, hoursThisMonth: 36 });
    expect(corrected.narration?.calcText).toContain("RM40.32");
    expect(corrected.report?.confirmedTotalRm).toBe(40.32);
    expect(corrected.report?.detailsParagraphs.join(" ")).toContain("RM40.32");
    expect(corrected.report?.politeStep1Message).toContain("RM40.32");
    expect(JSON.stringify({ narration: corrected.narration, report: corrected.report })).not.toContain("RM54.72");
  });

  it("applies a rate correction and new hours from the same message", () => {
    const initial = runStaffTurn({ lang: "en", userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts." });
    const corrected = runStaffTurn({
      lang: "en", category: initial.category, facts: initial.facts,
      userInput: "My hourly rate is RM7.60 and I worked 40 hours.",
    });
    expect(corrected.action).toBe("resolve");
    expect(corrected.facts).toMatchObject({ hourlyRateRm: 7.6, hoursThisMonth: 40 });
    expect(corrected.report?.confirmedTotalRm).toBe(44.8);
    expect(corrected.report?.detailsParagraphs.join(" ")).toContain("RM44.80");
    expect(corrected.report?.politeStep1Message).toContain("RM44.80");
    expect(corrected.narration?.calcText).toContain("RM44.80");

    for (const userInput of [
      "My hourly rate is RM7.60 or RM8.00, I worked 40 hours.",
      "My hourly rate is RM7.60 atau RM8.00.",
      "我的时薪是RM7.60或者RM8.00。",
    ]) {
      const pending = runStaffTurn({ lang: "en", category: initial.category, facts: initial.facts, userInput });
      expect(pending.action).toBe("ask");
      expect(pending.pendingCorrection).toBe(true);
      expect(pending.facts.hourlyRateRm).toBe(7.2);
      expect(pending.report).toBeUndefined();
      if (userInput.includes("worked 40 hours")) {
        expect(pending.facts.hoursThisMonth).toBe(40);
        const clarified = runStaffTurn({ lang: "en", category: pending.category, facts: pending.facts, userInput: "RM7.60" });
        expect(clarified.report?.confirmedTotalRm).toBe(44.8);
      }
    }

    const unrelatedUncertainty = runStaffTurn({
      lang: "en", category: initial.category, facts: initial.facts,
      userInput: "My hourly rate is RM7.60; I'm not sure what to do next.",
    });
    expect(unrelatedUncertainty.action).toBe("resolve");
    expect(unrelatedUncertainty.facts.hourlyRateRm).toBe(7.6);

    const uncertainRate = runStaffTurn({
      lang: "en", category: initial.category, facts: initial.facts,
      userInput: "My hourly rate is RM7.60, not sure if that is correct.",
    });
    expect(uncertainRate.action).toBe("ask");
    expect(uncertainRate.pendingCorrection).toBe(true);
  });

  it.each([
    "Correction: my hourly rate is RM7.60, not RM7.20. The 36 hours are correct.",
    "My hourly rate is 7.60.",
    "My hourly rate was RM7.20, now RM7.60.",
    "My hourly rate is RM7.20, sorry RM7.60.",
    "Gaji sejam saya sebenarnya RM7.60.",
    "我的时薪是RM7.60，不是RM7.20。",
    "刚刚说错了，时薪应该是7.60。",
    "Actually boss pay me 7.60 per hour lah.",
    "My hourly rate changed from RM7.20 to RM7.60.",
    "Actually the hourly rate should be RM7.60 (I said RM7.20 before).",
  ])("applies the corrected hourly rate for: %s", (correction) => {
    const initial = runStaffTurn({
      lang: "en",
      userInput: "我在雪兰莪做兼职，时薪RM7.20，总共36小时。老板安排班次。",
    });
    const corrected = runStaffTurn({
      lang: "en",
      category: initial.category,
      facts: initial.facts,
      userInput: correction,
    });
    expect(corrected.action).toBe("resolve");
    expect(corrected.facts.hourlyRateRm).toBe(7.6);
    expect(corrected.facts.hoursThisMonth).toBe(36);
    expect(corrected.report?.confirmedTotalRm).toBe(40.32);
    expect(corrected.narration?.calcText).toContain("RM40.32");
    expect(corrected.report?.detailsParagraphs.join(" ")).toContain("RM40.32");
    expect(corrected.report?.politeStep1Message).toContain("RM40.32");
    expect(JSON.stringify({ narration: corrected.narration, report: corrected.report })).not.toContain("RM54.72");
  });

  it("holds the confirmed rate on ambiguous or invalid corrections and accepts the clarified rate", () => {
    const initial = runStaffTurn({
      lang: "en",
      userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts.",
    });
    expect(initial.action).toBe("resolve");
    for (const bad of [
      "My hourly rate is RM7.60 or RM8.00, not sure.",
      "My hourly rate is RM-7.60.",
      "My hourly rate is RM7.600.",
      "My hourly rate is RM999999.",
      "My hourly rate is RM250.",
      "My hourly rate is RM7.60 and RM8.00.",
    ]) {
      const held = runStaffTurn({ lang: "en", category: initial.category, facts: initial.facts, userInput: bad });
      expect(held.action).toBe("ask");
      expect(held.pendingCorrection).toBe(true);
      expect(held.facts.hourlyRateRm).toBe(7.2);
      expect(held.report).toBeUndefined();
    }
    const pending = runStaffTurn({
      lang: "en", category: initial.category, facts: initial.facts,
      userInput: "My hourly rate is RM7.60 or RM8.00, not sure.",
    });
    const clarified = runStaffTurn({
      lang: "en", category: initial.category, facts: pending.facts,
      userInput: "My hourly rate is RM7.60.",
    });
    expect(clarified.action).toBe("resolve");
    expect(clarified.report?.confirmedTotalRm).toBe(40.32);

    const highRate = runStaffTurn({ lang: "en", category: initial.category, facts: initial.facts, userInput: "My hourly rate is RM250." });
    expect(highRate.action).toBe("ask");
    expect(highRate.facts.hourlyRateRm).toBe(7.2);
    const highRateConfirmed = runStaffTurn({ lang: "en", category: highRate.category, facts: highRate.facts, userInput: "RM250" });
    expect(highRateConfirmed.action).toBe("resolve");
    expect(highRateConfirmed.facts.hourlyRateRm).toBe(250);
  });

  it("keeps an hourly-rate correction pending across unrelated turns until a standalone rate or cancellation", () => {
    const initial = runStaffTurn({ lang: "en", userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts." });
    const pending = runStaffTurn({ lang: "en", category: initial.category, facts: initial.facts, userInput: "My hourly rate is RM7.60 or RM8.00, not sure." });
    expect(pending.facts.pendingCorrectionField).toBe("hourlyRateRm");
    for (const userInput of ["What should I do next?", "Yes", "36 hours"]) {
      const next = runStaffTurn({ lang: "en", category: pending.category, facts: pending.facts, userInput });
      expect(next.action).toBe("ask");
      expect(next.pendingCorrection).toBe(true);
      expect(next.facts.hourlyRateRm).toBe(7.2);
      expect(next.facts.pendingCorrectionField).toBe("hourlyRateRm");
      expect(next.report).toBeUndefined();
    }
    const confirmed = runStaffTurn({ lang: "en", category: pending.category, facts: pending.facts, userInput: "RM7.60" });
    expect(confirmed.action).toBe("resolve");
    expect(confirmed.facts.pendingCorrectionField).toBeUndefined();
    expect(confirmed.report?.confirmedTotalRm).toBe(40.32);
    const cancelled = runStaffTurn({ lang: "en", category: pending.category, facts: pending.facts, userInput: "Keep the original rate" });
    expect(cancelled.action).toBe("resolve");
    expect(cancelled.facts.pendingCorrectionField).toBeUndefined();
    expect(cancelled.report?.confirmedTotalRm).toBe(54.72);
  });

  it.each([
    ["I get RM7.60 or RM8.00 per hour.", "ask", undefined, undefined],
    ["My hourly rate is not RM7.60.", "ask", undefined, undefined],
    ["My hourly rate is not RM7.20, it is RM7.60.", "resolve", 7.6, undefined],
    ["I am paid RM7.60/hour.", "resolve", 7.6, undefined],
    ["我的时薪其实是RM8.00，工作时间还是36小时。", "resolve", 8, undefined],
    ["I worked 40 hr.", "resolve", 7.2, 60.8],
    ["What is the minimum hourly rate?", "resolve", 7.2, 54.72],
  ] as const)("interprets correction safely for: %s", (userInput, action, rate, total) => {
    const initial = runStaffTurn({ lang: "en", userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts." });
    const result = runStaffTurn({ lang: "en", category: initial.category, facts: initial.facts, userInput });
    expect(result.action).toBe(action);
    expect(result.facts.hourlyRateRm).toBe(rate ?? 7.2);
    if (rate !== undefined && total !== undefined) expect(result.report?.confirmedTotalRm).toBe(total);
  });

  it.each(["My hourly rate is RM7.6.0.", "My hourly rate is RM7e2.", "My hourly rate is RM.60."])(
    "asks before using malformed hourly token %s", (userInput) => {
      const initial = runStaffTurn({ lang: "en", userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts." });
      const result = runStaffTurn({ lang: "en", category: initial.category, facts: initial.facts, userInput });
      expect(result.action).toBe("ask");
      expect(result.pendingCorrection).toBe(true);
      expect(result.facts.hourlyRateRm).toBe(7.2);
    }
  );

  it("ignores unrelated dates and amounts, and applies sequential rate corrections to the latest value", () => {
    const initial = runStaffTurn({
      lang: "en",
      userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts.",
    });
    const first = runStaffTurn({
      lang: "en", category: initial.category, facts: initial.facts,
      userInput: "Correction: my hourly rate is RM7.60, total pay in 2025 was RM273.60; the 36 hours are correct.",
    });
    expect(first.action).toBe("resolve");
    expect(first.facts.hourlyRateRm).toBe(7.6);
    expect(first.report?.confirmedTotalRm).toBe(40.32);

    const second = runStaffTurn({
      lang: "en", category: first.category, facts: first.facts,
      userInput: "Correction: my hourly rate is RM8.00.",
    });
    expect(second.action).toBe("resolve");
    expect(second.facts.hourlyRateRm).toBe(8);
    expect(second.report?.confirmedTotalRm).toBe(25.92);
    expect(JSON.stringify(second.report)).not.toContain("RM40.32");
  });

  it("keeps assumed EPF separate from cash shortfall and labels its eligibility assumptions", () => {
    const result = runStaffTurn({
      lang: "en",
      userInput: "I am a part-time event worker in Selangor, RM7.60 per hour for 36 hours; boss sets shifts.",
    });
    expect(result.action).toBe("resolve");
    expect(result.report?.confirmedTotalRm).toBe(40.32);
    expect(result.report?.conditionalTotalRm).toBeGreaterThan(0);
    expect(result.report?.lineItems.find((item) => item.conditional)?.label).toContain("assumes Malaysian citizen under 60");
    expect(result.report?.detailsParagraphs.join(" ")).toContain("before treating it as arrears");
  });

  it("greets warmly and shows all 4 Hakku categories in EN & BM", () => {
    const en = getStaffGreeting("en");
    const ms = getStaffGreeting("ms");
    expect(en.chips).toHaveLength(4);
    expect(en.chips[0]).toContain("1. Worker");
    expect(en.chips[1]).toContain("2. Gig Rider");
    expect(en.chips[2]).toContain("3. Freelancer");
    expect(en.chips[3]).toContain("4. SME");
    expect(ms.chips).toHaveLength(4);
    expect(ms.chips[0]).toContain("1. Pekerja");
    expect(ms.chips[3]).toContain("4. Majikan PKS");
  });

  it("Category 1 (Worker): walks bare 'no pay ot' step-by-step through Role, Location, Basic Pay, OT Type, OT Hours, OT Paid & Extra Deductions", () => {
    // 1) Bare "no pay ot" never misclassifies -> confirms role first
    const t1 = runStaffTurn({ lang: "en", userInput: "no pay ot" });
    expect(t1.action).toBe("ask");
    expect(t1.facts.categoryConfirmed).not.toBe(true);
    expect(t1.quickChips.some((c) => c.includes("Full-time Worker"))).toBe(true);
    expect(t1.quickChips.some((c) => c.includes("SME Employer"))).toBe(true);

    // 2..8) Walk exact Aina-style detailed flow: RM1,650 basic, Peninsular, Normal 1.5x, 16h, RM140 paid, LINDUNG RM15.40 opt-out
    const finalTurn = walkTurns([
      "no pay ot",
      "1. Full-time Worker — unpaid OT / payslip",
      "Peninsular Malaysia (Act 265)",
      "Basic RM1,650",
      "Normal Workday OT (1.5x)",
      "16 hours",
      "Paid RM140",
      "LINDUNG 24 Jam deducted RM15.40 after opt-out",
    ]);

    expect(finalTurn.category).toBe("worker");
    expect(finalTurn.action).toBe("resolve");
    expect(finalTurn.report).toBeDefined();
    // Min wage gap RM50 + OT shortfall (RM196.15 - RM140 = RM56.15) + LINDUNG RM15.40 = RM121.55
    expect(finalTurn.report!.confirmedTotalRm).toBeCloseTo(121.55, 2);
    expect(finalTurn.report!.lang).toBe("en");
    expect(finalTurn.report!.title).toBe("WORKER COMPLAINT REPORT");
    expect(finalTurn.report!.detailsParagraphs.join("\n")).toContain("my account");
    expect(finalTurn.report!.detailsParagraphs.join("\n")).not.toContain("your account");
    expect(finalTurn.collectedSummary.length).toBe(finalTurn.progress.answered);
  });

  it("Category 1 (Worker): asks Sabah/Sarawak & >RM4,000 manual vs office check before deciding", () => {
    const sabah = walkTurns([
      "I haven't been paid for 2 months, yesterday boss told me to stop coming, salary RM2,100 a month",
      "Sabah / Kota Kinabalu (Cap. 67)",
    ]);
    expect(sabah.action).toBe("resolve");
    expect(sabah.report!.agency).toContain("JTK) Sabah");
    expect(sabah.report!.lawBookLabel).toContain("Sabah");
    expect(sabah.report!.confirmedTotalRm).toBe(6300);

    const driverPrompt = walkTurns([
      "1. Full-time Worker — unpaid OT / payslip",
      "Peninsular Malaysia (Act 265)",
      "Basic RM4,500",
    ]);
    expect(driverPrompt.action).toBe("ask");
    expect(driverPrompt.quickChips.some((c) => c.includes("Manual worker"))).toBe(true);

    const driverDone = walkTurns([
      "1. Full-time Worker — unpaid OT / payslip",
      "Peninsular Malaysia (Act 265)",
      "Basic RM4,500",
      "Manual worker / Lorry driver / Factory",
      "Normal Workday OT (1.5x)",
      "10 hours",
      "Nothing paid (RM0)",
      "No, just the OT check",
    ]);
    expect(driverDone.action).toBe("resolve");
    expect(driverDone.report!.confirmedTotalRm).toBeGreaterThan(0);
    expect(driverDone.report!.subject).not.toContain("Minimum Wage");
    expect(driverDone.report!.politeStep1Message).toContain("First Schedule");
  });

  it("Category 1 (Part-Time Worker): walks hourly rate, hours, and shift control", () => {
    const res = walkTurns([
      "1. Part-time / hourly Worker",
      "Peninsular Malaysia (Act 265)",
      "RM6.50/hr",
      "80 hours",
      "Yes, boss sets shifts",
    ]);
    expect(res.category).toBe("worker");
    expect(res.action).toBe("resolve");
    // (8.72 - 6.50) * 80 = 177.60
    expect(res.report!.confirmedTotalRm).toBeCloseTo(177.6, 2);
  });

  it("Category 2 (Gig Rider): asks payout, suspension days, inquiry status & separates confirmed vs possible RM", () => {
    const res = walkTurns([
      "2. Gig Rider — late payout or account suspension",
      "Both late payout & account suspended",
      "Payout RM640 unpaid",
      "12 days ago",
      "Suspended 19 days",
      "RM100/day average",
      "Inquiry still ongoing",
      "Nothing paid (RM0)",
    ]);
    expect(res.category).toBe("gig_rider");
    expect(res.action).toBe("resolve");
    expect(res.report!.confirmedTotalRm).toBe(640);
    expect(res.report!.conditionalTotalRm).toBe(950);
    expect(res.report!.lawBookLabel).toContain("872");
    expect(res.report!.detailsParagraphs.join(" ")).toContain("14-day inquiry limit");
  });

  it("Category 3 (Freelancer): separates direct client (Order 93) vs platform (Act 872) and respects Net 30 before due date", () => {
    const overdue = walkTurns([
      "3. Freelancer — unpaid client invoice or payment terms",
      "Directly by the client",
      "Invoice RM2,400",
      "No written term (7-day default)",
      "30 days ago",
    ]);
    expect(overdue.category).toBe("freelancer");
    expect(overdue.action).toBe("resolve");
    expect(overdue.report!.confirmedTotalRm).toBe(2400);
    expect(overdue.report!.provisions.join(" ")).toContain("Order 93");
    expect(overdue.report!.provisions.join(" ")).not.toContain("Act 872");

    const net30 = walkTurns([
      "3. Freelancer — unpaid client invoice or payment terms",
      "Directly by the client",
      "Invoice RM1,500",
      "Net 30 agreement",
      "12 days ago",
    ]);
    expect(net30.action).toBe("resolve");
    expect(net30.report!.confirmedTotalRm).toBe(0);
    expect(net30.report!.hidePortalButton).toBe(true);
    expect(net30.report!.politeStep1Message.toLowerCase()).toContain("net 30");
  });

  it("Category 4 (SME Owner): calculates Foreign Worker 2% EPF/PERKESO & 45-day overdue Shop Lease Stamp Duty + s.47A", () => {
    const payroll = walkTurns([
      "4. SME / Business Owner — staff EPF/PERKESO or stamp duty",
      "Staff Payroll — foreign worker 2% EPF & PERKESO",
      "Foreign worker (2% EPF + Cat 1 PERKESO)",
      "Salary RM1,751",
    ]);
    expect(payroll.category).toBe("sme");
    expect(payroll.action).toBe("resolve");
    // 2% EE (RM36) + 2% ER (RM36) + Cat 1 PERKESO RM1,751 bracket (8.75 + 30.65 = 39.40)
    expect(payroll.report!.confirmedTotalRm).toBeCloseTo(111.4, 2);

    const lease = walkTurns([
      "4. SME / Business Owner — staff EPF/PERKESO or stamp duty",
      "Shop / Office Lease Stamp Duty",
      "Rent RM4,500",
      "2 years lease",
      "45 days ago (late penalty)",
    ]);
    expect(lease.category).toBe("sme");
    expect(lease.action).toBe("resolve");
    expect(lease.report!.provisions.join(" ")).toContain("Section 47A");
    expect(lease.report!.confirmedTotalRm).toBeGreaterThan(600);
  });

  it("fixes all QA catches: BM report parity, Sabah/Sarawak citations, umbrella branching, Chinese opener, 0 on extraChecked & inputWarning", () => {
    // 1) Umbrella Gig Rider & SME starter chips ask sub-topic cleanly
    const gigStart = runStaffTurn({ lang: "en", userInput: "2. Gig Rider — late payout or suspension" });
    expect(gigStart.action).toBe("ask");
    expect(gigStart.quickChips.some((c) => c.includes("Both"))).toBe(true);

    const smeStart = runStaffTurn({ lang: "ms", userInput: "4. Majikan PKS — KWSP/PERKESO atau duti setem" });
    expect(smeStart.action).toBe("ask");
    expect(smeStart.quickChips.some((c) => c.includes("Duti Setem"))).toBe(true);

    const bmRentAsk = walkTurns(["4. Majikan PKS — KWSP/PERKESO atau duti setem", "Duti Setem Perjanjian Sewa Kedai / Pejabat"], "ms");
    expect(bmRentAsk.quickChips.every((c) => c.startsWith("Sewa "))).toBe(true);

    // 1b) BM Gig Rider chip "Tiada bayaran (RM0)" preserves RM640 pending payout
    const bmGig = walkTurns(
      [
        "2. Rider Gig — bayaran lewat / gantung akaun",
        "Kedua-dua bayaran lewat & akaun digantung",
        "Bayaran RM640 belum dibayar",
        "12",
        "Digantung 19 hari",
        "100",
        "Siasatan masih berjalan",
        "Tiada bayaran (RM0)",
      ],
      "ms"
    );
    expect(bmGig.action).toBe("resolve");
    expect(bmGig.report!.confirmedTotalRm).toBe(640);
    expect(bmGig.report!.conditionalTotalRm).toBe(950);
    expect(bmGig.facts.pendingPayoutRm).toBe(640);

    // 2) Chinese mixed SME opener resolves with split PERKESO & accurate payroll title
    const chineseSme = runStaffTurn({
      lang: "en",
      userInput: "我是老板，我的外劳员工工资 RM1,751，我要算 EPF 2% 和 PERKESO",
    });
    expect(chineseSme.category).toBe("sme");
    expect(chineseSme.action).toBe("resolve");
    expect(chineseSme.report!.title).toBe("SME PAYROLL STATUTORY BRIEF");
    expect(chineseSme.report!.confirmedTotalRm).toBeCloseTo(111.4, 2);
    expect(chineseSme.report!.lineItems.some((i) => i.label.includes("(Employee)"))).toBe(true);
    expect(chineseSme.report!.lineItems.some((i) => i.label.includes("(Employer)"))).toBe(true);

    // 3) Sabah EPF propagation & Cap. 67 (zero Act 265 60A/60I leak)
    const sabahEpf = walkTurns([
      "no pay ot",
      "I'm a worker",
      "Kota Kinabalu",
      "1500",
      "normal",
      "16",
      "0",
      "EPF / KWSP not deducted",
    ]);
    expect(sabahEpf.action).toBe("resolve");
    expect(sabahEpf.report!.provisions.join(" ")).toContain("104A / 104C");
    expect(sabahEpf.report!.provisions.join(" ")).not.toContain("60A");
    expect(sabahEpf.report!.subject).toContain("EPF");
    expect(sabahEpf.report!.detailsParagraphs.join(" ")).toContain("KWSP i-Akaun");

    // 4) Sarawak Cap. 76 & accepting "0" on extraChecked
    const sarawakZero = walkTurns(
      [
        "Kerja hari cuti umum 8 jam tidak dibayar OT",
        "1. Pekerja Sepenuh Masa — OT tak dibayar / slip gaji",
        "Sarawak / Kuching (Cap. 76)",
        "1700",
        "8",
        "0",
        "0",
      ],
      "ms"
    );
    expect(sarawakZero.action).toBe("resolve");
    expect(sarawakZero.report!.lang).toBe("ms");
    expect(sarawakZero.report!.provisions.join(" ")).toContain("105A / 105C");
    expect(sarawakZero.report!.provisions.join(" ")).not.toContain("60A");

    // 5) Executive >RM4,000 early branch + inputWarning on non-numeric hours
    const warnStep = walkTurns([
      "1. Full-time Worker — unpaid OT / payslip",
      "Penang",
      "Basic RM4,800",
      "Office / Executive work",
      "Normal Workday OT (1.5x)",
      "weekday",
    ]);
    expect(warnStep.action).toBe("ask");
    expect(warnStep.inputWarning).toBeTruthy();

    const execDone = walkTurns([
      "1. Full-time Worker — unpaid OT / payslip",
      "Penang",
      "Basic RM4,800",
      "Office / Executive work",
      "Normal Workday OT (1.5x)",
      "12",
    ]);
    expect(execDone.action).toBe("resolve");
    expect(execDone.report!.hidePortalButton).toBe(true);
    expect(execDone.report!.confirmedTotalRm).toBe(0);
    expect(execDone.report!.conditionalTotalRm).toBeCloseTo(415.38, 2);
  });

  it("handles natural custom free-text replies at every step without tapping preset chips", () => {
    const locPrompt = walkTurns(["no pay ot", "I'm a worker"]);
    expect(locPrompt.inputPlaceholder).toContain("city/state");

    const customFlow = walkTurns([
      "no pay ot",
      "I'm a worker",
      "Subang",
      "1850",
      "weekday",
      "14",
      "125",
      "none",
    ]);
    expect(customFlow.category).toBe("worker");
    expect(customFlow.action).toBe("resolve");
    expect(customFlow.facts.location).toBe("peninsular");
    expect(customFlow.facts.basicSalaryRm).toBe(1850);
    expect(customFlow.facts.otHours).toBe(14);
    expect(customFlow.facts.otPaidRm).toBe(125);
    // Expected OT = (1850/26/8) * 1.5 * 14 = 186.78 - 125 paid = 61.78
    expect(customFlow.report!.confirmedTotalRm).toBeCloseTo(61.78, 2);
  });

  it("guards negative numbers, LLM numeric hallucinations, and scrubs PII text", () => {
    const neg = runStaffTurn({ lang: "en", userInput: "no pay ot RM-500" });
    expect(neg.inputWarning).toBeTruthy();

    const guarded = guardStaffFactsAgainstText(
      { basicSalaryRm: 9999, otHours: 16, location: "peninsular" },
      "I worked 16 hours unpaid OT"
    );
    expect(guarded.otHours).toBe(16);
    expect(guarded.basicSalaryRm).toBeUndefined();

    const mismatched = guardStaffFactsAgainstText(
      { hourlyRateRm: 36, location: "mars" as StaffCaseFacts["location"], unsupported: 1 } as Partial<StaffCaseFacts>,
      "I worked 36 hours this month"
    );
    expect(mismatched.hourlyRateRm).toBeUndefined();
    expect(mismatched.location).toBeUndefined();
    expect("unsupported" in mismatched).toBe(false);

    const salaryAndOt = guardStaffFactsAgainstText(
      { basicSalaryRm: 100, otPaidRm: 1800 },
      "My basic salary is RM1800 and I was paid RM100 for OT."
    );
    expect(salaryAndOt.basicSalaryRm).toBeUndefined();
    expect(salaryAndOt.otPaidRm).toBeUndefined();
    const rateAndHours = guardStaffFactsAgainstText(
      { hourlyRateRm: 36, hoursThisMonth: 7.6 },
      "My hourly rate is RM7.60 and total hours 36."
    );
    expect(rateAndHours.hourlyRateRm).toBeUndefined();
    expect(rateAndHours.hoursThisMonth).toBeUndefined();
    expect(guardStaffFactsAgainstText({ epfNotDeducted: true }, "Hello").epfNotDeducted).toBeUndefined();
    expect(guardStaffFactsAgainstText({ alreadyStamped: true }, "Hello").alreadyStamped).toBeUndefined();
    expect(guardStaffFactsAgainstText({ hourlyRateRm: 201 }, "My hourly rate is RM201.").hourlyRateRm).toBeUndefined();
    expect(guardStaffFactsAgainstText({ location: "sabah" }, "I work in Sabah.").location).toBe("sabah");
    expect(guardStaffFactsAgainstText({ otHours: 100 }, "I worked 10 hours OT and received RM100 for OT.").otHours).toBeUndefined();
    expect(guardStaffFactsAgainstText({ otHours: 10 }, "I worked 10 hours OT and received RM100 for OT.").otHours).toBe(10);
    expect(guardStaffFactsAgainstText({ bossSetsShifts: false }, "My employer sets shifts.").bossSetsShifts).toBeUndefined();
    expect(guardStaffFactsAgainstText({ bossSetsShifts: false }, "My employer does not set shifts.").bossSetsShifts).toBe(false);
    expect(guardStaffFactsAgainstText({ categoryConfirmed: true }, "Hello").categoryConfirmed).toBeUndefined();
    expect(guardStaffFactsAgainstText({ categoryConfirmed: true }, "I am a worker.").categoryConfirmed).toBe(true);

    const scrubbed = scrubPiiText("My IC is 950102-14-5566 and phone 012-3456789");
    expect(scrubbed).toContain("[IC_REDACTED]");
    expect(scrubbed).toContain("[PHONE_REDACTED]");
  });

  it("keeps the full UI history available while selecting only the latest 24 API messages", () => {
    const history = Array.from({ length: 40 }, (_, i) => ({
      role: i % 2 ? "assistant" as const : "user" as const,
      text: `message-${i + 1}`,
    }));
    const recent = recentStaffHistory(history);
    expect(history).toHaveLength(40);
    expect(recent).toHaveLength(24);
    expect(recent[0].text).toBe("message-17");
    expect(recent[23].text).toBe("message-40");
  });

  it("fixes all 7 bugs from the 20-scenario stress test across all 4 roles", () => {
    // 1) W4: Worker umbrella BM chip + "KWSP tidak dicarum majikan" never hijacks Worker -> SME
    const w4 = walkTurns(
      [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "OT tak dibayar / Gaji Minimum / Potongan slip gaji",
        "Miri, Sarawak",
        "4600",
        "Pekerja manual / Pemandu lori / Kilang",
        "Kerja Cuti Umum (3.0x)",
        "8",
        "0",
        "KWSP tidak dicarum majikan",
      ],
      "ms"
    );
    expect(w4.category).toBe("worker");
    expect(w4.subIssue).toBe("unpaid_ot_minwage");
    expect(w4.action).toBe("resolve");
    expect(w4.report!.confirmedTotalRm).toBeCloseTo(530.77, 2);
    expect(w4.report!.provisions.join(" ")).toContain("Sarawak");

    // 2) W5: Worker umbrella EN chip + RM7.20/hr no Role leak + "sunday" warning
    const w5Warn = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Unpaid OT / Minimum Wage / Payslip deductions",
      "Penang",
      "5200",
      "Office / Executive work",
      "Rest Day Work (2.0x)",
      "sunday",
    ]);
    expect(w5Warn.category).toBe("worker");
    expect(w5Warn.subIssue).toBe("unpaid_ot_minwage");
    expect(w5Warn.inputWarning).toBeTruthy();

    const w3 = walkTurns([
      "1. Part-time / hourly Worker",
      "KL",
      "RM7.20/hr",
      "55",
      "No, I choose my own hours",
    ]);
    expect(w3.facts.manualOrDriver).toBeUndefined();
    expect(w3.report!.evidenceChecklist.join(" ")).not.toContain("manager");

    // 3) G2 & G3: Foodpanda 5d in-window non-complaint + Lalamove "Platform found no fault" -> confirmed RM640
    const g2 = walkTurns(
      ["2. Rider Gig — bayaran lewat / gantung akaun", "Bayaran pendapatan lewat / hilang", "Foodpanda bayaran RM410", "5"],
      "ms"
    );
    expect(g2.report!.hidePortalButton).toBe(true);
    expect(g2.report!.isFormalComplaint).toBe(false);
    expect(g2.report!.confirmedTotalRm).toBe(0);
    expect(g2.report!.politeStep1Message).toContain("RM410.00");
    expect(g2.report!.provisions.join(" ")).not.toContain("Seksyen 14");

    const g3 = walkTurns([
      "2. Gig Rider — late payout or suspension",
      "Account suspended",
      "Lalamove suspended 14 days",
      "120",
      "Platform found no fault",
      "Paid RM200",
    ]);
    expect(g3.facts.inquiryOutcome).toBe("no_fault");
    expect(g3.report!.confirmedTotalRm).toBe(640);
    expect(g3.report!.conditionalTotalRm).toBe(0);
    expect(g3.report!.politeStep1Message).toContain("RM640.00");
    expect(g3.report!.provisions.join(" ")).not.toContain("Section 11");

    // 4) F2 (>RM5k Civil Letter of Demand) & F4 (Upwork platform stays in freelancer)
    const f2 = walkTurns([
      "3. Freelancer — unpaid client invoice",
      "Directly by the client",
      "8500",
      "Net 14",
      "40",
    ]);
    expect(f2.report!.agency).toContain(">RM5,000");
    expect(f2.report!.subject).not.toContain("Small Claims Order 93");
    expect(f2.report!.detailsParagraphs[0]).toContain("Because I was hired");

    const f4 = walkTurns([
      "3. Freelancer — unpaid client invoice",
      "Through a gig platform (Grab/Fiverr/Upwork)",
      "Upwork RM1,250",
      "none",
      "19",
    ]);
    expect(f4.category).toBe("freelancer");
    expect(f4.subIssue).toBe("freelance_invoice");
    expect(f4.report!.confirmedTotalRm).toBe(1250);
    expect(f4.report!.counterpartyLabel).toBe("Platform");

    // 5) S5 (>RM3,000 check doesn't poison salary) & S2 (local payroll asks citizenship cleanly without false RM warning)
    const s5Prompt = walkTurns([
      "4. SME Owner — EPF/PERKESO or stamp duty",
      "Employment Contract Stamp Duty (>RM3,000 check)",
    ]);
    expect(s5Prompt.facts.stampMonthlyRm).toBeUndefined();
    const s5Done = walkTurns([
      "4. SME Owner — EPF/PERKESO or stamp duty",
      "Employment Contract Stamp Duty (>RM3,000 check)",
      "2600",
      "10",
    ]);
    expect(s5Done.facts.stampMonthlyRm).toBe(2600);
    expect(s5Done.facts.signedDaysAgo).toBe(10);
    expect(s5Done.report!.confirmedTotalRm).toBe(0);

    const s2Loc = walkTurns(
      [
        "4. Majikan PKS — KWSP/PERKESO atau duti setem",
        "Gaji Staf — KWSP, PERKESO & SIP (tempatan atau asing)",
        "Warganegara Malaysia (<60)",
      ],
      "ms"
    );
    expect(s2Loc.inputWarning).toBeUndefined();
    expect(s2Loc.subIssue).toBe("sme_payroll_local");
  });

  it("Round-2 QA catches: R2-W1..W5, R2-G1..G5, R2-F3/F5, and R2-S1/S2", () => {
    // R2-W1: "never pay salary 2 months ... still working at Ipoh" -> unpaid_wages_termination RM3,800, no dismissal text
    const w1 = walkTurns([
      "my boss never pay salary 2 months already, I still working at Ipoh",
      "1900",
    ]);
    expect(w1.subIssue).toBe("unpaid_wages_termination");
    expect(w1.facts.terminatedWithoutNotice).toBe(false);
    expect(w1.action).toBe("resolve");
    expect(w1.report!.confirmedTotalRm).toBe(3800);
    expect(w1.report!.politeStep1Message).not.toContain("not to report to work");

    // R2-W2: Sabah Cap. 67 part-time RM10/hr x 60h -> no RM8.72 lock-in, no RM10->hours misparse, RM78 conditional EPF on RM600
    const w2 = walkTurns(
      [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "Kadar gaji sambilan bawah RM8.72 sejam",
        "Kota Kinabalu",
        "RM10 sejam",
        "60 jam",
        "Ya, bos tetap syif",
      ],
      "ms"
    );
    expect(w2.facts.basicSalaryRm).toBeUndefined();
    expect(w2.facts.hourlyRateRm).toBe(10);
    expect(w2.facts.hoursThisMonth).toBe(60);
    expect(w2.report!.confirmedTotalRm).toBe(0);
    expect(w2.report!.conditionalTotalRm).toBeCloseTo(78, 2);
    expect(w2.report!.provisions.join(" ")).toContain("Cap. 67");
    expect(w2.report!.provisions.join(" ")).not.toContain("Akta Kerja 1955");
    expect(w2.report!.title).toBe("SEMAKAN GAJI SAMBILAN & CARUMAN");

    // R2-W4: "4.5 jam" never hijacks Worker -> SME; overpaid RM100 -> RM0 shortfall verification
    const w4 = walkTurns(
      [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "OT tak dibayar / Gaji Minimum / Potongan slip gaji",
        "Kuantan",
        "2200.50",
        "OT Hari Kerja Biasa (1.5x)",
        "4.5 jam",
        "Dibayar RM100",
        "Tiada, OT sahaja",
      ],
      "ms"
    );
    expect(w4.category).toBe("worker");
    expect(w4.subIssue).toBe("unpaid_ot_minwage");
    expect(w4.facts.otHours).toBe(4.5);
    expect(w4.report!.confirmedTotalRm).toBe(0);
    expect(w4.report!.isFormalComplaint).toBe(false);

    // R2-W5: IC PII 960412-13-5122 never leaked or misparsed, singular "1 month"
    const w5 = walkTurns([
      "I worked 3 years at Borneo Fresh Trading in Kuching, salary RM2,600 a month, 1 month unpaid and fired without notice, my IC 960412-13-5122",
    ]);
    expect(w5.report!.confirmedTotalRm).toBe(6500);
    expect(JSON.stringify(w5)).not.toContain("960412");
    expect(w5.report!.detailsParagraphs.join(" ")).toContain("1 month at");

    // R2-G1 & R2-G4: non-complaint Gig framing when RM0 confirmed/due; no RM0.00 Step-1 ask
    const g1 = walkTurns([
      "2. Gig Rider — late payout or suspension",
      "Account suspended",
      "AirAsia Ride suspended 3 days",
      "110",
      "Inquiry still ongoing",
      "0",
    ]);
    expect(g1.report!.isFormalComplaint).toBe(false);
    expect(g1.report!.title).toBe("GIG PAYOUT & SUSPENSION CHECK");

    const g4 = walkTurns(
      [
        "2. Rider Gig — bayaran lewat / gantung akaun",
        "Akaun digantung",
        "Grab digantung 6 hari",
        "80",
        "Tiada kesalahan ditemui",
        "Dibayar RM250",
      ],
      "ms"
    );
    expect(g4.report!.isFormalComplaint).toBe(false);
    expect(g4.report!.lineItems.length).toBe(1);
    expect(g4.report!.politeStep1Message).not.toContain("RM0.00");

    // R2-G3: 4d RM290 payout (in-window) + 16d suspension -> no "release RM0.00" & mentions 290/4d
    const g3 = walkTurns([
      "2. Gig Rider — late payout or suspension",
      "Both late payout & account suspended",
      "inDrive payout RM290 unpaid",
      "4",
      "16",
      "85",
      "Inquiry still ongoing",
      "Nothing paid (RM0)",
    ]);
    expect(g3.report!.confirmedTotalRm).toBe(0);
    expect(g3.report!.conditionalTotalRm).toBe(680);
    expect(g3.report!.subject).not.toContain("Delayed Gig Payout");
    expect(g3.report!.politeStep1Message).not.toContain("RM0.00");
    expect(g3.report!.detailsParagraphs.join(" ")).toContain("RM290.00");

    // R2-G5: Single-turn dense Foodpanda dual issue extracts RM450 + no_reason + RM0 paid cleanly
    const g5 = walkTurns([
      "Foodpanda suspended me 15 days and still owes RM450 payout stuck for 10 days, my average RM90/day, no written reason given, nothing paid",
    ]);
    expect(g5.action).toBe("resolve");
    expect(g5.facts.pendingPayoutRm).toBe(450);
    expect(g5.facts.inquiryOutcome).toBe("no_reason");
    expect(g5.facts.suspensionAlreadyPaidRm).toBe(0);
    expect(g5.report!.confirmedTotalRm).toBe(450);
    expect(g5.report!.conditionalTotalRm).toBe(675);

    // R2-F3 ("7-day default", no "Net 7") & R2-F5 (INV-992 in politeStep1Message)
    const f3 = walkTurns([
      "3. Freelancer — unpaid client invoice",
      "Through a gig platform (Grab/Fiverr/Upwork)",
      "Fiverr RM900",
      "none",
      "5",
    ]);
    expect(f3.report!.confirmedTotalRm).toBe(0);
    expect(JSON.stringify(f3.report)).not.toContain("Net 7");
    expect(f3.narration?.lawText).not.toContain("Net 7");

    const f5 = walkTurns([
      "My client hasn't paid invoice INV-992 for RM4,200 delivered 25 days ago",
      "Directly by the client",
      "no written term",
    ]);
    expect(f5.report!.politeStep1Message).toContain("INV-992");

    // R2-S1 (mixed local & foreign cohorts) & R2-S2 (<RM1,700 minimum wage breach warning)
    const s1 = walkTurns([
      "4. SME Owner — EPF/PERKESO or stamp duty",
      "Staff Payroll — EPF, PERKESO & EIS (local or foreign)",
      "Both local & foreign",
      "2500",
    ]);
    expect(s1.subIssue).toBe("sme_payroll_mixed");
    expect(s1.report!.confirmedTotalRm).toBeCloseTo(820.1, 2);
    expect(s1.report!.provisions.join(" ")).toContain("Act 800");

    const s2 = walkTurns(
      [
        "4. Majikan PKS — KWSP/PERKESO atau duti setem",
        "Gaji Staf — KWSP, PERKESO & SIP (tempatan atau asing)",
        "Pekerja asing (KWSP 2% + PERKESO Kat 1)",
        "1500",
      ],
      "ms"
    );
    expect(s2.inputWarning).toContain("RM1,700.00");
    expect(s2.report!.detailsParagraphs[0]).toContain("AMARAN PELANGGARAN GAJI MINIMUM");
  });

  it("Round-3 QA catches: Alor Setar (W5), 1-turn Tawau (W3), allowance Step-1 (W4), 1-turn BM Gig (G4), no_fault dual (G3), and >30d exempt (S3)", () => {
    // R3-W3: 1-turn BM Sabah 1-yr tenure "dibuang kerja tanpa notis" -> 4w notice = RM4,000 total
    const w3 = walkTurns(
      ["Saya kerja 1 tahun di Tawau, gaji pokok RM2,000 sebulan, 1 bulan gaji belum dibayar dan dibuang kerja tanpa notis"],
      "ms"
    );
    expect(w3.category).toBe("worker");
    expect(w3.subIssue).toBe("unpaid_wages_termination");
    expect(w3.action).toBe("resolve");
    expect(w3.report!.confirmedTotalRm).toBe(4000);
    expect(w3.report!.provisions.join(" ")).not.toContain("60A");

    // R3-W5: Alor Setar resolves peninsular, negative -1700 recovers cleanly on 1700 -> RM135.10
    const w5 = walkTurns(
      [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "OT tak dibayar / Gaji Minimum / Potongan slip gaji",
        "Alor Setar",
        "-1700",
        "1700",
        "OT Hari Kerja Biasa (1.5x)",
        "10 jam",
        "0",
        "Potongan LINDUNG RM12.50 selepas tarik diri dan KWSP tidak dicarum",
      ],
      "ms"
    );
    expect(w5.action).toBe("resolve");
    expect(w5.facts.location).toBe("peninsular");
    expect(w5.facts.basicSalaryRm).toBe(1700);
    expect(w5.report!.confirmedTotalRm).toBeCloseTo(135.1, 2);

    // R3-W4: >RM4,000 manual role with RM200 allowance itemizes OT + allowance in politeStep1Message
    const w4 = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Unpaid OT / Minimum Wage / Payslip deductions",
      "Melaka",
      "4200",
      "factory technician",
      "Rest Day Work (2.0x)",
      "8",
      "nothing paid",
      "unpaid allowance RM200",
    ]);
    expect(w4.report!.confirmedTotalRm).toBeCloseTo(523.08, 2);
    expect(w4.report!.politeStep1Message).toContain("RM323.08");
    expect(w4.report!.politeStep1Message).toContain("RM200.00");
    expect(w4.report!.provisions.join(" ")).toContain("60(3)(b)");

    // R3-G4: 1-turn BM Foodpanda "belum bayar bayaran RM375 untuk rujukan FP-8821 sudah 9 hari lalu"
    const g4 = walkTurns(
      ["Foodpanda belum bayar bayaran RM375 untuk rujukan FP-8821 sudah 9 hari lalu"],
      "ms"
    );
    expect(g4.action).toBe("resolve");
    expect(g4.facts.riderIssue).toBe("payout");
    expect(g4.report!.confirmedTotalRm).toBe(375);
    expect(g4.report!.politeStep1Message).toContain("FP-8821");

    // R3-G3: dual cleared no_fault demands RM360 suspension pay + RM600 payout = RM960
    const g3 = walkTurns([
      "2. Gig Rider — late payout or suspension",
      "Both late payout & account suspended",
      "Grab payout RM600 unpaid",
      "12",
      "8",
      "90",
      "Platform found no fault",
      "Nothing paid (RM0)",
    ]);
    expect(g3.report!.confirmedTotalRm).toBe(960);
    expect(g3.report!.politeStep1Message).toContain("RM360.00");
    expect(g3.report!.politeStep1Message).toContain("RM960.00");

    // R3-F4 & R3-F5: Day 0 BM copy ("siap hari ini") & platform freelancer phrasing ("via Fiverr")
    const f4 = walkTurns(["3. Freelancer — invois klien tertunggak", "Terus oleh klien", "4900", "Net 14", "0"], "ms");
    expect(f4.report!.politeStep1Message).toContain("siap hari ini");

    const f5 = walkTurns(["My Fiverr invoice for RM1,600 under Net 14 terms was delivered 19 days ago and is still unpaid"]);
    expect(f5.action).toBe("resolve");
    expect(f5.report!.detailsParagraphs[0]).toContain("via Fiverr");
    expect(f5.report!.politeStep1Message).toContain("Fiverr Support");

    // R3-S3: <=RM3,000 exempt contract >30d explains s.47A RM0 instead of stale 30d advice
    const s3 = walkTurns([
      "4. SME Owner — EPF/PERKESO or stamp duty",
      "Employment Contract Stamp Duty (>RM3,000 check)",
      "3000",
      "50",
    ]);
    expect(s3.report!.confirmedTotalRm).toBe(0);
    expect(s3.report!.detailsParagraphs[1]).toContain("50 days have elapsed");
    expect(s3.report!.detailsParagraphs[1]).toContain("RM0.00");
    expect(s3.report!.evidenceChecklist.join(" ")).not.toContain("payment receipt");
  });

  it("Round-4 QA catches: 'akauntan' non-manual (W1), still-employed vs tenure 6w notice (W2/W4), Labuan Third Schedule EPF (W3), 1-turn GoGet (G4), penalty-only Gig (G2/G5), BM 'klien langsung' (F4) & >RM5k pre-due (F2)", () => {
    // R4-W1: "akauntan" above RM4,000 maps to non-manual office -> RM0 statutory OT
    const w1 = walkTurns(
      [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "OT tak dibayar / Gaji Minimum / Potongan slip gaji",
        "Kota Bharu",
        "4800",
        "akauntan",
        "Kerja Cuti Umum (3.0x)",
        "5 jam",
      ],
      "ms"
    );
    expect(w1.action).toBe("resolve");
    expect(w1.facts.manualOrDriver).toBe(false);
    expect(w1.report!.confirmedTotalRm).toBe(0);

    // R4-W2: umbrella choice does not assume termination when worker answers "Masih bekerja"
    const w2 = walkTurns(
      [
        "1. Pekerja — gaji, OT, atau kerja sambilan",
        "Gaji belum dibayar / Dibuang kerja tanpa notis",
        "Bintulu",
        "2100",
        "2 bulan",
        "Masih bekerja",
      ],
      "ms"
    );
    expect(w2.action).toBe("resolve");
    expect(w2.facts.terminatedWithoutNotice).toBe(false);
    expect(w2.report!.confirmedTotalRm).toBe(4200);
    expect(w2.report!.provisions.join(" ")).not.toContain("Seksyen 20");

    // R4-W4: interactive "Fired without notice" asks tenure and computes 6 weeks for exact 2 years
    const w4AskTenure = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Unpaid salary / Fired without notice",
      "Taiping",
      "3000",
      "1 month",
      "Fired without notice",
    ]);
    expect(w4AskTenure.action).toBe("ask");
    expect(w4AskTenure.quickChips.some((c) => c.includes("6w notice"))).toBe(true);

    const w4 = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Unpaid salary / Fired without notice",
      "Taiping",
      "3000",
      "1 month",
      "Fired without notice",
      "2 years",
    ]);
    expect(w4.action).toBe("resolve");
    expect(w4.facts.yearsOfService).toBe(2);
    expect(w4.facts.noticeWeeks).toBe(6);
    expect(w4.report!.confirmedTotalRm).toBe(7500);

    // R4-W3: Labuan Cap. 67 + KWSP Third Schedule rounding (RM348.80 -> RM47.00 ER EPF)
    const w3 = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Part-time hourly rate below RM8.72/hr",
      "Labuan",
      "RM8.72/hr",
      "40",
      "Yes, boss sets shifts",
    ]);
    expect(w3.action).toBe("resolve");
    expect(w3.facts.location).toBe("sabah");
    expect(w3.report!.confirmedTotalRm).toBe(0);
    expect(w3.report!.conditionalTotalRm).toBe(47);

    // R4-G4: dense 1-turn GoGet suspension cleared no fault resolves on Turn 1 at RM500
    const g4 = walkTurns(["GoGet suspended me 10 days, average RM120/day, cleared no fault, paid RM100"]);
    expect(g4.category).toBe("gig_rider");
    expect(g4.action).toBe("resolve");
    expect(g4.report!.confirmedTotalRm).toBe(500);
    expect(g4.report!.conditionalTotalRm).toBe(0);

    // R4-G2: Day 5 payout + RM65 penalty does not use Suspension subject or RM0.00 payout request
    const g2 = walkTurns([
      "2. Gig Rider — late payout or suspension",
      "Late / missing payout",
      "ShopeeFood payout RM240 unpaid and wrongful penalty RM65",
      "5",
    ]);
    expect(g2.report!.confirmedTotalRm).toBe(65);
    expect(g2.report!.subject).toContain("Penalty");
    expect(g2.report!.subject).not.toContain("Suspension");
    expect(g2.report!.politeStep1Message).not.toContain("RM0.00");
    expect(g2.report!.politeStep1Message).toContain("RM65.00");

    // R4-F2 & R4-F4: >RM5,000 pre-due avoids Order 93; BM "klien langsung" resolves in 1 turn
    const f2 = walkTurns([
      "3. Freelancer — unpaid client invoice",
      "Directly by the client",
      "Apex Builders Sdn Bhd RM9,500",
      "Net 30",
      "20",
    ]);
    expect(f2.report!.confirmedTotalRm).toBe(0);
    expect(f2.report!.provisions.join(" ")).toContain("Letter of Demand");
    expect(f2.report!.provisions.join(" ")).not.toContain("Form 198");

    const f4 = walkTurns(
      ["Invois saya INV-404 untuk klien langsung Surya Creative PLT sebanyak RM3,150 di bawah terma Net 14 telah siap 20 hari lalu dan belum dibayar"],
      "ms"
    );
    expect(f4.action).toBe("resolve");
    expect(f4.facts.hiredVia).toBe("direct_client");
    expect(f4.report!.confirmedTotalRm).toBe(3150);
  });

  it("handles event/one-off part-time workers smoothly without an unhelpful error when typing 'i work for an event'", () => {
    const evtAsk = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Part-time hourly rate below RM8.72/hr",
      "Peninsular Malaysia (Act 265)",
      "RM6/hr",
      "i work for an event",
    ]);
    expect(evtAsk.action).toBe("ask");
    expect(evtAsk.facts.partTimeScope).toBe("event");
    expect(evtAsk.inputWarning).toBeUndefined();
    expect(evtAsk.replyText).toContain("RM8.72/hr");
    expect(evtAsk.quickChips).toContain("8 hours");

    const evtDone = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Part-time hourly rate below RM8.72/hr",
      "Peninsular Malaysia (Act 265)",
      "RM6/hr",
      "i work for an event",
      "8 hours",
      "Yes, boss sets shifts",
    ]);
    expect(evtDone.action).toBe("resolve");
    expect(evtDone.report!.confirmedTotalRm).toBeCloseTo(21.76, 2);
  });

  it("asks how many days were worked when a part-time user replies '10 hours per day' and notes >8h/day OT", () => {
    const askDays = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Part-time hourly rate below RM8.72/hr",
      "Peninsular Malaysia (Act 265)",
      "RM6/hr",
      "10 hours per day",
    ]);
    expect(askDays.action).toBe("ask");
    expect(askDays.facts.hoursPerDay).toBe(10);
    expect(askDays.facts.hoursThisMonth).toBeUndefined();
    expect(askDays.quickChips).toContain("3 days");

    const done3Days = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Part-time hourly rate below RM8.72/hr",
      "Peninsular Malaysia (Act 265)",
      "RM6/hr",
      "10 hours per day",
      "3 days",
      "Yes, boss sets shifts",
    ]);
    expect(done3Days.action).toBe("resolve");
    expect(done3Days.facts.hoursThisMonth).toBe(30);
    // (8.72 - 6.00) * 30 = 81.60
    expect(done3Days.report!.confirmedTotalRm).toBeCloseTo(81.6, 2);
    expect(done3Days.report!.detailsParagraphs.join(" ")).toContain("beyond 8 hours/day");

    const oneTurnCombo = walkTurns([
      "1. Worker — unpaid salary, OT, or part-time",
      "Part-time hourly rate below RM8.72/hr",
      "Peninsular Malaysia (Act 265)",
      "RM6/hr",
      "10 hours per day for 2 days",
      "Yes, boss sets shifts",
    ]);
    expect(oneTurnCombo.action).toBe("resolve");
    expect(oneTurnCombo.facts.hoursThisMonth).toBe(20);
    expect(oneTurnCombo.report!.confirmedTotalRm).toBeCloseTo(54.4, 2);
  });

  it("adapts to distressed/frustrated/uncertain tones, shorthand 'k' amounts, Manglish, and mid-flow category switches", () => {
    // 1) Distressed BM with 2.5k + setahun + JB
    const distressed = walkTurns(
      ["Tolong saya, baru kena buang kerja tanpa notis kat JB, gaji 2.5k, 1 bulan belum bayar, dah kerja setahun!"],
      "ms"
    );
    expect(distressed.action).toBe("resolve");
    expect(distressed.category).toBe("worker");
    expect(distressed.facts.basicSalaryRm).toBe(2500);
    expect(distressed.facts.yearsOfService).toBe(1);
    expect(distressed.report!.confirmedTotalRm).toBe(5000);
    expect(distressed.replyText).toContain("jangan risau");

    // 2) Frustrated Gig Rider ("Wtf GrabFood banned...")
    const frustrated = walkTurns(["Wtf GrabFood banned my account 10 days for no reason, avg RM90/day, paid RM0!!"]);
    expect(frustrated.category).toBe("gig_rider");
    expect(frustrated.action).toBe("resolve");
    expect(frustrated.report!.conditionalTotalRm).toBe(450);
    expect(frustrated.replyText).toContain("frustrating");

    // 3) Uncertain Manglish event crew
    const unsureAsk = walkTurns(["Not sure if this is legal, my boss pay me RM7/hr for event crew 8 hours"]);
    expect(unsureAsk.category).toBe("worker");
    expect(unsureAsk.subIssue).toBe("part_time_hourly");
    expect(unsureAsk.facts.hoursThisMonth).toBe(8);
    expect(unsureAsk.replyText).toContain("Good question");

    // 4) Casual Freelancer "Client ghosted..." + RM3.5k
    const casualFreelance = walkTurns(["Client ghosted me for RM3.5k design job, direct client, Net 14, 20 days ago"]);
    expect(casualFreelance.category).toBe("freelancer");
    expect(casualFreelance.action).toBe("resolve");
    expect(casualFreelance.report!.confirmedTotalRm).toBe(3500);

    // 5) Casual SME "Nak matikan setem kedai sewa RM3.5k..."
    const casualSme = walkTurns(["Nak matikan setem kedai sewa RM3.5k 2 tahun, sign 45 hari lalu"], "ms");
    expect(casualSme.category).toBe("sme");
    expect(casualSme.subIssue).toBe("sme_stamp_duty");
    expect(casualSme.action).toBe("resolve");
    expect(casualSme.facts.stampMonthlyRm).toBe(3500);
    expect(casualSme.facts.stampYears).toBe(2);
    expect(casualSme.facts.signedDaysAgo).toBe(45);

    // 6) Mid-flow category switch from Worker to SME boss
    const switched = walkTurns(["my boss never pay me ot", "actually I'm the boss checking payroll"]);
    expect(switched.category).toBe("sme");
    expect(switched.facts.categoryConfirmed).toBe(true);
    expect(switched.inputWarning).toBeUndefined();
  });

  it("handles 5 Chinese and 5 Manglish multi-role scenarios including '我老板' worker vs '我是老板' SME disambiguation", () => {
    // CN-1: Worker says "我老板..." -> must classify as worker OT, NOT sme!
    const cn1 = walkTurns(["我老板在吉隆坡没给加班费，底薪RM1800，平时加班10小时，一分没给，没有其他问题"]);
    expect(cn1.category).toBe("worker");
    expect(cn1.subIssue).toBe("unpaid_ot_minwage");
    expect(cn1.action).toBe("resolve");
    expect(cn1.report!.confirmedTotalRm).toBeCloseTo(129.81, 2);

    // CN-2: Distressed Chinese worker in Kuching (Cap. 76, zero 60A)
    const cn2 = walkTurns(["救命！我在古晋打工三年，底薪RM2500，老板拖欠两个月工资还突然炒鱿鱼没给通知"]);
    expect(cn2.category).toBe("worker");
    expect(cn2.subIssue).toBe("unpaid_wages_termination");
    expect(cn2.facts.location).toBe("sarawak");
    expect(cn2.report!.confirmedTotalRm).toBe(8750);
    expect(cn2.report!.provisions.join(" ")).not.toContain("60A");

    // CN-3 & CN-4 & CN-5: Chinese Gig, Freelancer, SME
    const cn3 = walkTurns(["Grab外卖封号15天，日均RM100，没给原因，一分没给"]);
    expect(cn3.category).toBe("gig_rider");
    expect(cn3.report!.conditionalTotalRm).toBe(750);

    const cn4 = walkTurns(["我接私活给直接客户做设计，发票RM4200，账期14天，交稿20天了还没付钱"]);
    expect(cn4.category).toBe("freelancer");
    expect(cn4.report!.confirmedTotalRm).toBe(4200);

    const cn5 = walkTurns(["我是老板，店租一个月RM3000，租约2年，签了45天怎么算印花税？"]);
    expect(cn5.category).toBe("sme");
    expect(cn5.subIssue).toBe("sme_stamp_duty");
    expect(cn5.report!.confirmedTotalRm).toBe(492);

    // MG-2: Manglish uncertain event crew in KK Sabah (Cap. 67)
    const mg2 = walkTurns([
      "Legal anot bos kat KK bayar RM6/hr je for event crew, 10 hours per day",
      "3 days",
      "boss sets shifts lah",
    ]);
    expect(mg2.category).toBe("worker");
    expect(mg2.subIssue).toBe("part_time_hourly");
    expect(mg2.facts.location).toBe("sabah");
    expect(mg2.action).toBe("resolve");
    expect(mg2.report!.confirmedTotalRm).toBeCloseTo(81.6, 2);
    expect(mg2.report!.conditionalTotalRm).toBe(37);
    expect(mg2.report!.provisions.join(" ")).not.toContain("60A");

    // MG-3 & MG-4 & MG-5: Manglish Gig, Freelancer, SME
    const mg3 = walkTurns(["Walao ShopeeFood cashout sangkut RM320 + denda salah RM50 sudah 10 hari liao"], "ms");
    expect(mg3.category).toBe("gig_rider");
    expect(mg3.report!.confirmedTotalRm).toBe(370);

    const mg4 = walkTurns(["Client mia for my freelance job RM3.5k, direct client Net 30, already 40 days liao"]);
    expect(mg4.category).toBe("freelancer");
    expect(mg4.report!.confirmedTotalRm).toBe(3500);

    const mg5 = walkTurns(["Bos sini, nak kira KWSP dan PERKESO untuk staf tempatan & asing gaji RM1,800"], "ms");
    expect(mg5.category).toBe("sme");
    expect(mg5.subIssue).toBe("sme_payroll_mixed");
    expect(mg5.report!.confirmedTotalRm).toBeCloseTo(589.8, 2);
  });
});
