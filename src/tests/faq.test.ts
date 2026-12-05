import { describe, expect, it } from "vitest";
import { answerFaq, isQuestion, smallTalk } from "@/lib/agent/faq";
import { extractFacts } from "@/lib/agent/understand";
import { runAgent } from "@/lib/agent/runAgent";

describe("quick answers to common questions", () => {
  it.each([
    ["can they cut my salary if I'm late?", "deduction"],
    ["老板说我迟到要扣我RM50，可以吗？", "deduction"],
    ["boleh ke majikan potong gaji sebab lewat?", "deduction"],
    ["what is the minimum wage now?", "min_wage"],
    ["am I entitled to maternity leave?", "maternity"],
    ["how many days annual leave do I get?", "annual_leave"],
    ["病假有几天？", "sick_leave"],
    ["can my company fire me while I'm on probation?", "probation"],
    ["how do I report my boss to the labour office?", "report"],
    ["berapa lama notis kalau nak letak jawatan?", "notice"],
  ])("%s → %s", (q, id) => {
    expect(answerFaq(q)?.id).toBe(id);
  });

  it("does not answer stories that need a calculation", () => {
    expect(answerFaq("I worked 20 hours overtime last month but OT was not paid. My basic salary is RM2,000.")).toBeNull();
    expect(answerFaq("boss tak bayar gaji 2 bulan, gaji RM1800")).toBeNull();
    expect(answerFaq("my boss deducted RM200 for being late, can I claim it back?")).toBeNull();
  });

  it("answers in English, Malay and Chinese", () => {
    const a = answerFaq("what is the minimum wage now?")!;
    expect(a.text.en).toContain("RM1,700");
    expect(a.text.ms).toContain("RM1,700");
    expect(a.text.zh).toContain("RM1,700");
  });

  it("small talk gets a friendly reply instead of a new case", () => {
    expect(smallTalk("ok thanks")).not.toBeNull();
    expect(smallTalk("terima kasih")).not.toBeNull();
    expect(smallTalk("谢谢")).not.toBeNull();
    expect(smallTalk("hi")).not.toBeNull();
    expect(smallTalk("my boss is bad")).toBeNull();
    expect(isQuestion("my boss is bad")).toBe(false);
  });
});

describe("reading everyday messages", () => {
  it("Manglish: 'gaji 1700' without RM and 'x bayar'", () => {
    const r = runAgent({ message: "bos x bayar ot aku 10jam gaji 1700" });
    expect(r.facts).toMatchObject({ basicSalaryRm: 1700, otHours: 10, otPaidRm: 0 });
    expect(r.questions).toHaveLength(0);
    expect(r.totalRm).toBeGreaterThan(0);
  });

  it("Chinese hourly rate written before the amount: 一小时RM7", () => {
    expect(extractFacts("我是兼职，一小时RM7，这个月做了100小时", "part_time")).toMatchObject({ hourlyRateRm: 7, hoursThisMonth: 100 });
  });

  it("Tamil number words for months", () => {
    const r = runAgent({ message: "எனக்கு இரண்டு மாதம் சம்பளம் கொடுக்கவில்லை, சம்பளம் RM1800" });
    expect(r.facts.unpaidSalaryMonths).toBe(2);
    expect(r.totalRm).toBe(3600);
  });

  it("'gaji 2 bulan' is not read as a RM2 salary", () => {
    expect(extractFacts("gaji 2 bulan tak bayar", "employee").basicSalaryRm).toBeUndefined();
  });
});

describe("more questions people ask", () => {
  it.each([
    ["老板扣住我的护照可以吗？", "passport"],
    ["boss tahan passport saya", "passport"],
    ["boss paksa saya letak jawatan", "forced_resign"],
    ["老板叫我一天做12个小时合法吗？", "hours"],
    ["is 6 days a week legal?", "hours"],
    ["do I get paid if I work on Hari Raya?", "public_holiday"],
    ["my boss pays me cash, no payslip, is that ok?", "pay_method"],
    ["am I an employee or freelancer?", "employee_status"],
    ["freelancer client not paying, what can I do?", "freelance_unpaid"],
    ["what if I don't sign?", "dont_sign"],
    ["gaji saya selalu lewat", "pay_day"],
    ["majikan potong gaji sebab bisnes slow", "deduction"],
  ])("%s → %s", (q, id) => {
    expect(answerFaq(q)?.id).toBe(id);
  });
  it("'ok noted' is small talk", () => {
    expect(smallTalk("ok noted")).not.toBeNull();
  });
});
