import { describe, expect, it } from "vitest";
import { detectTalkLang } from "@/lib/agent/language";
import { runAgent } from "@/lib/agent/runAgent";
import { answerFaq } from "@/lib/agent/faq";
import { classifyCase, extractFacts } from "@/lib/agent/understand";

// Malaysians mix BM, English and Chinese in one sentence (bahasa rojak).
describe("bahasa rojak", () => {
  it.each([
    ["boss saya tak bayar OT saya last month, I kerja 20 jam, gaji basic RM2000", "ms"],
    ["My boss didn't pay my OT lah, 20 hours, salary RM2000, can claim or not?", "en"],
    ["我的boss没有pay我OT，20个小时，salary RM2000", "zh"],
    ["老板说我late要potong gaji RM50，可以吗？", "zh"],
    ["HR suruh I sign contract tapi I tak sure ok ke tak", "ms"],
  ])("replies in the language used most: %s → %s", (m, lang) => {
    expect(detectTalkLang(m, "en")).toBe(lang);
  });

  it.each([
    "boss saya tak bayar OT saya last month, I kerja 20 jam, gaji basic RM2000",
    "My boss didn't pay my OT lah, 20 hours, salary RM2000, can claim or not?",
    "我的boss没有pay我OT，20个小时，salary RM2000",
  ])("works out unpaid OT the same way in any mix: %s", (m) => {
    expect(runAgent({ message: m }).totalRm).toBe(288.6);
  });

  it("'potong gaji RM50' is a cut, not the salary", () => {
    expect(extractFacts("老板说我late要potong gaji RM50，可以吗？", "employee").basicSalaryRm).toBeUndefined();
    expect(answerFaq("老板说我late要potong gaji RM50，可以吗？")?.id).toBe("deduction");
  });

  it("'my company potong gaji I' is a worker, but 'my company is checking EPF for staff' is an employer", () => {
    expect(classifyCase("eh my company potong gaji I sebab late, boleh ke macam tu?")).toBe("employee");
    expect(classifyCase("My company is checking EPF SOCSO EIS for local worker salary RM6,000")).toBe("sme");
  });

  it("reads 个小时 hours and 'tak dapat extra pay'", () => {
    expect(extractFacts("我做part time，一个小时RM7，this month做了100个小时", "part_time")).toMatchObject({ hourlyRateRm: 7, hoursThisMonth: 100 });
    expect(runAgent({ message: "I worked on Hari Raya 8 hours tapi tak dapat extra pay, gaji RM2000" }).totalRm).toBe(153.84);
  });

  it("late salary in Chinese gets the pay-day answer", () => {
    expect(answerFaq("我老板一直迟发薪水，可以report吗？")?.id).toBe("pay_day");
  });
});
