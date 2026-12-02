import { describe, expect, it } from "vitest";
import {
  getStaffGreeting,
  guardStaffFactsAgainstText,
  runStaffTurn,
  scrubPiiText,
} from "@/lib/staff/staffEngine";

describe("Hakku Virtual Staff engine", () => {
  it("returns warm greeting + 4 starter chips in EN and BM", () => {
    const en = getStaffGreeting("en");
    const ms = getStaffGreeting("ms");
    expect(en.greetingText.toLowerCase()).toContain("hakku");
    expect(en.chips).toHaveLength(4);
    expect(en.chips).toContain("no pay ot");
    expect(ms.greetingText.toLowerCase()).toContain("hakku");
    expect(ms.chips).toHaveLength(4);
  });

  it("never classifies bare 'no pay ot' as employer and asks a clarifying follow-up", () => {
    const turn1 = runStaffTurn({ lang: "en", userInput: "no pay ot" });
    expect(turn1.scenario).toBe("unpaid_ot_minwage");
    expect(turn1.action).toBe("ask");
    expect(turn1.facts.role).not.toBe("employer");
    expect(turn1.quickChips.length).toBeGreaterThanOrEqual(3);
  });

  it("resolves multi-turn 'no pay ot' -> 'I'm a worker: Basic RM1,500, 16h OT' with clean 1st-person letter", () => {
    const t1 = runStaffTurn({ lang: "en", userInput: "no pay ot" });
    const t2 = runStaffTurn({
      lang: "en",
      userInput: "I'm a worker: Basic RM1,500, 16h OT",
      scenario: t1.scenario,
      facts: t1.facts,
    });
    expect(t2.action).toBe("resolve");
    expect(t2.report).toBeDefined();
    // Min wage gap (200) + 16h * (1700/26/8 * 1.5) = 200 + 196.15 = 396.15
    expect(t2.report!.confirmedTotalRm).toBeCloseTo(396.15, 2);
    const fullText = [t2.report!.subject, ...t2.report!.detailsParagraphs].join("\n");
    expect(fullText).toContain("akaun saya");
    expect(fullText).not.toContain("akaun anda");
    expect(t2.report!.detailsParagraphs[0].startsWith("1.")).toBe(true);
  });

  it("calculates unpaid wages + 4-week notice pay cleanly (RM6,300)", () => {
    const res = runStaffTurn({
      lang: "en",
      userInput: "I haven't been paid for 2 months, yesterday boss told me to stop coming, salary RM2,100 a month",
    });
    expect(res.scenario).toBe("unpaid_wages_termination");
    expect(res.action).toBe("resolve");
    expect(res.report!.confirmedTotalRm).toBe(6300);
    expect(res.report!.provisions.join(" ")).toContain("Seksyen 19");
    expect(res.report!.provisions.join(" ")).toContain("Seksyen 12 dan 13");
  });

  it("handles >RM4,000 lorry driver under First Schedule para 2 without mis-citing Minimum Wage 2024", () => {
    const driver = runStaffTurn({
      lang: "en",
      userInput: "I'm a lorry driver earning RM4,500 basic and have 10 hours unpaid OT",
    });
    expect(driver.action).toBe("resolve");
    expect(driver.report!.confirmedTotalRm).toBeGreaterThan(0);
    expect(driver.report!.subject).not.toContain("Perintah Gaji Minimum 2024");
    expect(driver.report!.provisions.join(" ")).toContain("Jadual Pertama perenggan 2");

    const office = runStaffTurn({
      lang: "en",
      userInput: "I work in an office earning RM4,500 basic with 10 hours unpaid OT",
    });
    expect(office.action).toBe("resolve");
    expect(office.report!.confirmedTotalRm).toBe(0);
    expect(office.report!.conditionalTotalRm).toBeGreaterThan(0);
  });

  it("separates gig rider confirmed payout (RM640) from conditional suspension back-pay (RM950)", () => {
    const res = runStaffTurn({
      lang: "en",
      userInput: "Grab rider RM640 payout stuck 12 days, account suspended 19 days, average RM100 a day",
    });
    expect(res.scenario).toBe("gig_rider");
    expect(res.action).toBe("resolve");
    expect(res.report!.confirmedTotalRm).toBe(640);
    expect(res.report!.conditionalTotalRm).toBe(950);
    expect(res.report!.lawBookLabel).toContain("Akta Pekerja Gig 872");
  });

  it("routes Sabah & Sarawak workers to Ordinan Buruh Cap. 67/76 and JTK Sabah/Sarawak", () => {
    const sabah = runStaffTurn({
      lang: "en",
      userInput: "I work in Kota Kinabalu, Sabah, RM1,800 salary unpaid 2 months",
    });
    expect(sabah.action).toBe("resolve");
    expect(sabah.report!.agency).toContain("JTK) Sabah");
    expect(sabah.report!.lawBookLabel).toContain("Sabah");

    const sarawak = runStaffTurn({
      lang: "ms",
      userInput: "Saya kerja di Kuching Sarawak, gaji RM1,700 tak dibayar 2 bulan",
    });
    expect(sarawak.action).toBe("resolve");
    expect(sarawak.report!.agency).toContain("JTK) Sarawak");
    expect(sarawak.report!.lawBookLabel).toContain("Sarawak");
  });

  it("routes direct freelancer to Order 93 Small Claims (not Act 872) and handles Net 30 before due date", () => {
    const overdue = runStaffTurn({
      lang: "en",
      userInput: "Direct client owes me RM2,400 freelance invoice delivered 30 days ago",
    });
    expect(overdue.scenario).toBe("freelancer_invoice");
    expect(overdue.action).toBe("resolve");
    expect(overdue.report!.confirmedTotalRm).toBe(2400);
    expect(overdue.report!.provisions.join(" ")).toContain("Aturan 93");
    expect(overdue.report!.provisions.join(" ")).not.toContain("Akta 872");

    const net30 = runStaffTurn({
      lang: "en",
      userInput: "Client invoice RM1,500 delivered 12 days ago, Net 30",
    });
    expect(net30.action).toBe("resolve");
    expect(net30.report!.confirmedTotalRm).toBe(0);
    expect(net30.report!.politeStep1Message.toLowerCase()).toContain("net 30");
  });

  it("resolves explicit employer compliance queries without generating a self-complaint", () => {
    const boss = runStaffTurn({
      lang: "en",
      userInput: "I am the boss checking OT rules for my staff",
    });
    expect(boss.scenario).toBe("employer_compliance");
    expect(boss.action).toBe("resolve");
    expect(boss.report!.title).toContain("EMPLOYER");
  });

  it("rejects negative numbers, guards LLM numeric hallucinations, and scrubs PII text", () => {
    const neg = runStaffTurn({ lang: "en", userInput: "no pay ot RM-500" });
    expect(neg.inputWarning).toBeTruthy();
    expect(neg.facts.basicSalaryRm).toBeUndefined();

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
