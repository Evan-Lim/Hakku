import { describe, expect, it } from "vitest";
import { contractToAnswers, interpretAnswer, readAmount } from "@/lib/agent/answers";
import { runContractCheck, SAMPLE_CONTRACT } from "@/lib/agent/contract";
import { runAgent } from "@/lib/agent/runAgent";

describe("safe rate corrections", () => {
  it.each([
    "RM7.60 or RM8.00, not sure", "-7.60", "RM7.6.0", "RM.60", "RM7e2",
    "I worked 40 hours", "I do not know, maybe 7.60",
    "RM7.60 atau RM8.00", "时薪RM7.60或者RM8.00",
  ])("does not confirm %s as an hourly rate", (input) => {
    expect(["none", "unknown"]).toContain(interpretAnswer("hourlyRateRm", input, "part_time").kind);
  });

  it.each(["Not RM7.20, actually RM7.60", "RM7.60, not RM7.20", "Bukan RM7.20, sebenarnya RM7.60", "不是RM7.20，而是RM7.60"])(
    "uses the affirmative rate in %s",
    (input) => expect(interpretAnswer("hourlyRateRm", input, "part_time")).toEqual({ kind: "value", value: 7.6 }),
  );
});

describe("smarter follow-up answers (no repeated questions)", () => {
  it("'paid monthly' to the hourly question switches to a monthly employee case", () => {
    const first = runAgent({ message: "I work part time and I think my boss underpays me" });
    expect(first.questions[0].key).toBe("hourlyRateRm");
    const read = interpretAnswer("hourlyRateRm", "i pay by monthly", first.caseType);
    expect(read).toEqual({ kind: "switch", answers: { caseType: "employee" } });
    const next = runAgent({ message: "I work part time and I think my boss underpays me. i pay by monthly", answers: read.kind === "switch" ? read.answers : {} });
    expect(next.caseType).toBe("employee");
    expect(next.questions[0]?.key).toBe("basicSalaryRm");
  });

  it("keeps the amount when given with the pay period", () => {
    expect(interpretAnswer("hourlyRateRm", "一个月 RM2000", "part_time")).toEqual({ kind: "switch", answers: { caseType: "employee", basicSalaryRm: 2000 } });
    expect(interpretAnswer("basicSalaryRm", "RM8 per hour", "employee")).toEqual({ kind: "switch", answers: { caseType: "part_time", hourlyRateRm: 8 } });
  });

  it("reads amounts like 2k, RM 2,000 and 9.50", () => {
    expect(readAmount("1.5k")).toBe(1500);
    expect(readAmount("RM 2,000")).toBe(2000);
    expect(readAmount("RM 9.50 an hour")).toBe(9.5);
    expect(readAmount("no idea")).toBeUndefined();
  });

  it("recognises 'don't know' in EN, BM and Chinese, and non-answers", () => {
    expect(interpretAnswer("hourlyRateRm", "tak tahu", "part_time").kind).toBe("unknown");
    expect(interpretAnswer("hourlyRateRm", "不知道", "part_time").kind).toBe("unknown");
    expect(interpretAnswer("hourlyRateRm", "don't know", "part_time").kind).toBe("unknown");
    expect(interpretAnswer("otHours", "hmm ok", "employee").kind).toBe("none");
  });

  it("reuses the checked contract so salary is not asked again", () => {
    const seed = contractToAnswers(runContractCheck(SAMPLE_CONTRACT).facts);
    expect(seed).toEqual({ caseType: "employee", basicSalaryRm: 1500 });
    const r = runAgent({ message: "they didn't pay my overtime 20 hours", answers: seed });
    expect(r.questions.map((q) => q.key)).not.toContain("basicSalaryRm");
  });
});
