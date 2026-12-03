import { describe, expect, it } from "vitest";
import {
  getStaffGreeting,
  guardStaffFactsAgainstText,
  runStaffTurn,
  scrubPiiText,
} from "@/lib/staff/staffEngine";
import type { StaffCaseFacts, StaffCategory, StaffLang } from "@/lib/staff/types";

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
    expect(finalTurn.report!.detailsParagraphs.join("\n")).toContain("akaun saya");
    expect(finalTurn.report!.detailsParagraphs.join("\n")).not.toContain("akaun anda");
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
    expect(driverDone.report!.subject).not.toContain("Perintah Gaji Minimum 2024");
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
    expect(res.report!.lawBookLabel).toContain("Akta Pekerja Gig 872");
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
    expect(overdue.report!.provisions.join(" ")).toContain("Aturan 93");
    expect(overdue.report!.provisions.join(" ")).not.toContain("Akta 872");

    const net30 = walkTurns([
      "3. Freelancer — unpaid client invoice or payment terms",
      "Directly by the client",
      "Invoice RM1,500",
      "Net 30 agreement",
      "12 days ago",
    ]);
    expect(net30.action).toBe("resolve");
    expect(net30.report!.confirmedTotalRm).toBe(0);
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
    expect(lease.report!.provisions.join(" ")).toContain("Seksyen 47A");
    expect(lease.report!.confirmedTotalRm).toBeGreaterThan(600);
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

    const scrubbed = scrubPiiText("My IC is 950102-14-5566 and phone 012-3456789");
    expect(scrubbed).toContain("[IC_REDACTED]");
    expect(scrubbed).toContain("[PHONE_REDACTED]");
  });
});
