import { describe, expect, it } from "vitest";
import { checkContract, extractContractFacts, guardContractFacts } from "@/lib/engines/contractEngine";
import { isContractQuestion, runContractCheck, SAMPLE_CONTRACT } from "@/lib/agent/contract";
import { contractToAnswers } from "@/lib/agent/answers";

const ids = (r: ReturnType<typeof runContractCheck>, level: string) => r.findings.filter((f) => f.level === level).map((f) => f.id).sort();

describe("contract reader", () => {
  it("reads the sample contract", () => {
    const f = extractContractFacts(SAMPLE_CONTRACT);
    expect(f.monthlySalaryRm).toBe(1500);
    expect(f.paymentDay).toBe(10);
    expect(f.otNotPaid).toBe(true);
    expect(f.hoursPerDay).toBe(9);
    expect(f.daysPerWeek).toBe(6);
    expect(f.probationMonths).toBe(6);
    expect(f.annualLeaveDays).toBe(6);
    expect(f.sickLeaveDays).toBe(10);
    expect(f.penaltyDeduction).toBe(true);
    expect(f.noticeWeeks).toEqual([4.3, 1]);
    expect(f.nonCompeteMonths).toBe(12);
    expect(f.epfMentioned && f.socsoMentioned).toBe(true);
  });

  it("reads Malay wording", () => {
    const f = extractContractFacts("Gaji pokok anda ialah RM1,800 sebulan. Anda layak 8 hari cuti tahunan dan 14 hari cuti sakit. Tempoh percubaan 3 bulan. Waktu bekerja 8 jam sehari, 5 hari seminggu. Caruman KWSP dan PERKESO.");
    expect(f).toMatchObject({ monthlySalaryRm: 1800, annualLeaveDays: 8, sickLeaveDays: 14, probationMonths: 3, hoursPerDay: 8, daysPerWeek: 5, epfMentioned: true, socsoMentioned: true });
  });
});

describe("contract check", () => {
  it("flags the sample's problems and drafts a report", () => {
    const r = runContractCheck(SAMPLE_CONTRACT);
    expect(r.verdict).toBe("risk");
    expect(ids(r, "risk")).toEqual(["annual_leave", "deduction", "hours", "notice", "ot", "pay_day", "pay_min", "sick_leave"]);
    expect(ids(r, "ask")).toEqual(["non_compete"]);
    expect(r.hrMessage.en).toContain("Before I sign");
    expect(r.report?.body).toContain("Akta Kerja 1955 s.19");
    expect(r.report?.body).toContain("[nama penuh]");
  });

  it("passes a fair contract and never claims it is safe", () => {
    const r = runContractCheck("Basic salary RM2,500 per month, paid on or before the 7th of the following month. 8 hours per day, 5 days per week. Overtime at 1.5 times the hourly rate. 12 days of annual leave and 14 days of sick leave. EPF and SOCSO contributions.");
    expect(r.verdict).toBe("ok");
    expect(r.report).toBeNull();
    expect(r.disclaimerEn).toContain("not legal advice");
  });

  it("only uses the RM4,000 OT rule when it applies", () => {
    const low = checkContract({ monthlySalaryRm: 3000, otNotPaid: true, epfMentioned: true, socsoMentioned: true, annualLeaveDays: 8, sickLeaveDays: 14 });
    const high = checkContract({ monthlySalaryRm: 6000, otNotPaid: true, epfMentioned: true, socsoMentioned: true, annualLeaveDays: 8, sickLeaveDays: 14 });
    expect(low.findings.find((x) => x.id === "ot")?.level).toBe("risk");
    expect(high.findings.find((x) => x.id === "ot")?.level).toBe("ask");
  });

  it("checks part-time hourly pay", () => {
    expect(checkContract({ employmentType: "part_time", hourlyRateRm: 7 }).findings[0].id).toBe("pay_hourly");
  });

  it("drops numbers an AI invented", () => {
    const g = guardContractFacts({ monthlySalaryRm: 1500, annualLeaveDays: 30, otNotPaid: true }, "Salary RM1,500. Annual leave eight days.");
    expect(g).toEqual({ monthlySalaryRm: 1500 });
  });

  it.each([
    ["Basic salary RM2500", 2500],
    ["Basic salary RM10000", 10000],
    ["Gaji pokok RM1800", 1800],
    ["底薪RM2500", 2500],
    ["Basic salary RM12,500.75", 12500.75],
  ])("reads the complete salary token in %s", (clause, amount) => {
    const result = runContractCheck(clause);
    expect(result.facts.monthlySalaryRm).toBe(amount);
    expect(result.findings.some((finding) => finding.titleEn.includes(amount.toLocaleString("en-MY", { minimumFractionDigits: 2 })))).toBe(true);
    expect(contractToAnswers(result.facts).basicSalaryRm).toBe(amount);
  });

  it.each(["RM2,50", "RM2500.1.0", "RM2500e2", "RM-2500"])("omits malformed contract salary %s", (token) => {
    const result = runContractCheck(`Basic salary ${token}.`);
    expect(result.facts.monthlySalaryRm).toBeUndefined();
    expect(contractToAnswers(result.facts).basicSalaryRm).toBeUndefined();
    expect(result.findings.find((finding) => finding.id === "pay_missing")?.level).toBe("ask");
  });

  it("reads a complete bond and carries an underpayment through the findings and drafts", () => {
    const result = runContractCheck("Basic salary RM1500. Training bond RM10000.");
    expect(result.facts.trainingBondRm).toBe(10000);
    expect(result.findings.find((finding) => finding.id === "bond")?.titleEn).toContain("10,000");
    expect(result.hrMessage.en).toContain("1,700");
    expect(result.hrMessage.en).toContain("1,500");
    expect(result.hrMessage.en).toContain("10,000");
    expect(result.report?.body).toContain("RM1,500.00");
    expect(result.report?.body).toContain("RM200.00");
    expect(contractToAnswers(result.facts).basicSalaryRm).toBe(1500);
  });

  it("filters mismatched fields, unsupported clauses, and invalid model values before checking or transferring facts", () => {
    const source = "Basic salary RM2500. Annual leave 8 days. Sick leave 14 days. EPF and SOCSO.";
    const model = { monthlySalaryRm: 8, annualLeaveDays: 14, sickLeaveDays: 8, otNotPaid: true, noticeWeeks: [999], unknownField: "x" };
    expect(guardContractFacts(model, source)).toEqual({});
    expect(guardContractFacts({ employmentType: "invalid", hoursPerDay: 25, annualLeaveDays: "8", epfMentioned: false }, source)).toEqual({});
    expect(guardContractFacts({ noticeWeeks: [2, 4] }, "Give two weeks notice. Employer gives four weeks notice.")).toEqual({ noticeWeeks: [2, 4] });
    const result = runContractCheck(source, model);
    expect(result).toEqual(runContractCheck(source));
    expect(result.facts).toMatchObject({ monthlySalaryRm: 2500, annualLeaveDays: 8, sickLeaveDays: 14 });
    expect(contractToAnswers(result.facts)).toEqual({ caseType: "employee", basicSalaryRm: 2500 });
  });

  it("knows a contract question in any language", () => {
    expect(isContractQuestion("HR叫我签合约，这个ok吗")).toBe(true);
    expect(isContractQuestion("Boleh semak kontrak saya?")).toBe(true);
    expect(isContractQuestion("my boss didn't pay my overtime")).toBe(false);
  });
});
