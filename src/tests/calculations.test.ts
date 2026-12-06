import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/runAgent";
import { runContractCheck } from "@/lib/agent/contract";
import { extractFacts } from "@/lib/agent/understand";

// Hand-checked against the Employment Act 1955: ORP = salary ÷ 26, HRP = ORP ÷ 8.
describe("pay calculations people rely on", () => {
  it("an amount in another clause isn't read as the salary", () => {
    expect(extractFacts("I worked 20 hours OT but only got RM100, salary RM1,800", "employee").basicSalaryRm).toBe(1800);
    expect(extractFacts("potongan KWSP RM220, gaji RM2000, kerja lebih masa 10 jam tak dibayar", "employee").basicSalaryRm).toBe(2000);
    expect(extractFacts("boss potong gaji RM200 sebab lewat, gaji RM1800", "employee")).toMatchObject({ basicSalaryRm: 1800, penaltyDeductionRm: 200 });
  });

  it("rest day: 8 hours unpaid = one day's pay (RM2,000 → RM76.92)", () => {
    const r = runAgent({ message: "I worked 8 hours on my rest day and wasn't paid, salary RM2000" });
    expect(r.totalRm).toBe(76.92);
  });

  it("public holiday (Hari Raya): 2 extra days' pay (RM2,000 → RM153.84)", () => {
    const r = runAgent({ message: "I worked 8 hours on Hari Raya and wasn't paid extra, salary RM2000" });
    expect(r.totalRm).toBe(153.84);
  });

  it("uses four explicitly stated five-hour rest days rather than splitting a total", () => {
    const result = runAgent({ message: "I am a full-time worker in Selangor, basic salary RM2400. I worked 20 hours on four separate rest days, 5 hours on each rest day. None of it was paid." });
    expect(result.questions).toEqual([]);
    expect(result.facts.restDayHoursByDay).toEqual([5, 5, 5, 5]);
    expect(result.totalRm).toBe(369.24);
    expect(result.report?.body).toContain("RM369.24");
  });

  it("withholds a complaint for aggregate rest-day hours until the individual days are supplied", () => {
    const message = "I am a full-time worker in Selangor, basic salary RM2400. I worked 20 hours on my rest days and I was not paid for it.";
    const pending = runAgent({ message });
    expect(pending.questions[0]).toMatchObject({ key: "restDayHoursByDay", kind: "text" });
    expect(pending.report).toBeNull();
    expect(pending.portals).toEqual([]);
    expect(runAgent({ message, answers: { restDayHoursByDay: "5, invalid" } }).report).toBeNull();
    const resolved = runAgent({ message, answers: { restDayHoursByDay: "5, 5, 5, 5" } });
    expect(resolved.totalRm).toBe(369.24);
  });

  it("adds excess hours on the same rest day using the stated normal workday", () => {
    const result = runAgent({ message: "Basic salary RM2600. Normal working hours are 8 hours. I worked 10 hours on my rest day and wasn't paid." });
    expect(result.facts.restDayHoursByDay).toEqual([10]);
    expect(result.totalRm).toBe(150);
  });

  it("fines for lateness are refundable (s.24)", () => {
    expect(runAgent({ message: "my boss deducted RM200 for being late, my salary is RM2000" }).totalRm).toBe(200);
    expect(runAgent({ message: "老板因为我迟到扣了我RM50，我的底薪是RM2000" }).totalRm).toBe(50);
  });

  it("dismissal: notice pay now, termination benefits shown as possible", () => {
    const r = runAgent({ message: "I was fired without notice after 3 years, salary RM2500" });
    expect(r.totalRm).toBe(3461.54);
    expect(r.conditionalRm).toBeCloseTo(4326.75, 1);
  });

  it("payslip: reads the late penalty, not the SOCSO line above it", () => {
    const slip = "PAYSLIP - November 2026\nBasic salary: RM1,800.00\nOvertime (0 hours): RM0.00\nEPF (11%): RM198.00\nSOCSO: RM9.25\nLate penalty: RM50.00\nNet pay: RM1,542.75";
    const r = runAgent({ message: slip, answers: { caseType: "employee" } });
    expect(r.facts.penaltyDeductionRm).toBe(50);
    expect(r.totalRm).toBe(50);
  });

  it("'he doesn't pay my overtime' means OT paid is RM0", () => {
    expect(extractFacts("he doesn't pay my overtime, 10 hours, salary RM2000", "employee").otPaidRm).toBe(0);
  });
});

describe("contract checks", () => {
  it("reads a Chinese contract", () => {
    const r = runContractCheck("雇佣合约\n1. 底薪：每月RM1,500。\n2. 工作时间：每天10小时，每周6天。\n3. 加班费已包含在薪水内。\n4. 年假：5天。病假：十天。\n5. 迟到一次扣RM20。\n6. 每月10号发薪。");
    expect(r.facts).toMatchObject({ monthlySalaryRm: 1500, hoursPerDay: 10, daysPerWeek: 6, otNotPaid: true, annualLeaveDays: 5, sickLeaveDays: 10, penaltyDeduction: true, paymentDay: 10 });
    expect(r.verdict).toBe("risk");
  });

  it("an intern allowance below RM1,700 is a question, not 'above the minimum'", () => {
    const r = runContractCheck("Internship (latihan industri). Allowance RM800 per month. 8 hours per day, 5 days per week.");
    const pay = r.findings.find((f) => f.id === "pay_min")!;
    expect(pay.level).toBe("ask");
    expect(pay.explainEn).not.toContain("At or above");
  });

  it("part-time monthly pay is checked per hour", () => {
    const ok = runContractCheck("Part-time sales assistant. Salary RM900 per month. 4 hours per day, 5 days per week.");
    expect(ok.findings.find((f) => f.id === "pay_hourly")?.level).toBe("ok");
    const low = runContractCheck("Part-time sales assistant. Salary RM600 per month. 4 hours per day, 5 days per week.");
    expect(low.findings.find((f) => f.id === "pay_hourly")?.level).toBe("risk");
  });

  it("a fair contract passes", () => {
    const r = runContractCheck("Basic salary RM2,500 per month. Working hours: 8 hours per day, 5 days per week. Overtime will be paid at 1.5 times the hourly rate. Annual leave: 8 days. Sick leave: 14 days. Salary paid on or before the 7th of the following month. Either party may terminate with one (1) month notice. The Company will contribute to EPF and SOCSO.");
    expect(r.verdict).toBe("ok");
  });
});
