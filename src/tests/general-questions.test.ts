import { describe, expect, it } from "vitest";
import { answerFaq, isGeneralQuestion, justAsking, looksLikeClaim, smallTalk } from "@/lib/agent/faq";
import { answerGov } from "@/lib/agent/gov";

// A question gets an answer; only a story of what happened becomes a case to calculate.
describe("general questions are answered, not turned into a pay form", () => {
  it.each([
    ["最低的时薪是多少", "min_wage"],
    ["最低时薪是多少？", "min_wage"],
    ["what is the minimum hourly wage", "min_wage"],
    ["saya cuma nak tahu gaji minimum", "min_wage"],
    ["我不知道，我只是想知道最低薪是多少", "min_wage"],
    ["一天最多可以工作几个小时", "hours"],
    ["公共假期有哪些", "public_holiday"],
    ["老板可以扣我工资吗", "deduction"],
    ["辞职要提前多久通知", "notice"],
    ["试用期可以随时被炒吗", "probation"],
    ["JTKSM 在哪里", "report"],
  ])("%s → %s", (q, id) => {
    expect(answerFaq(q)?.id).toBe(id);
  });

  it.each([
    ["怎么报税", "tax"],
    ["how to apply for STR", "str"],
    ["perlu bayar cukai kalau gaji 3000?", "tax"],
    ["EPF 怎么提款", "epf_withdraw"],
    ["我的护照过期了怎么办", "passport_ic"],
    ["被骗了钱怎么办", "scam"],
    ["外劳可以换工作吗", "foreign_worker_transfer"],
    ["how much is road tax for myvi", "jpj"],
  ])("%s → government directory %s", (q, id) => {
    expect(answerGov(q)?.id).toBe(id);
  });

  it("an employer keeping your passport is still the work-rights answer, renewing one is not", () => {
    expect(answerFaq("老板扣我的护照")?.id).toBe("passport");
    expect(answerFaq("how to renew my passport")).toBeNull();
  });

  it("questions without a ready answer still count as questions (ILMU answers them live)", () => {
    expect(isGeneralQuestion("哪里可以买便宜的手机")).toBe(true);
    expect(isGeneralQuestion("rumah sewa naik harga boleh ke")).toBe(true);
    expect(isGeneralQuestion("what is EIS?")).toBe(true);
  });

  it("stories with amounts stay cases", () => {
    expect(isGeneralQuestion("我的boss没有pay我OT，20个小时，salary RM2000")).toBe(false);
    expect(isGeneralQuestion("boss saya tak bayar OT, I kerja 20 jam")).toBe(false);
    expect(looksLikeClaim("我试用期被炒了，公司没给通知")).toBe(true);
    expect(looksLikeClaim("试用期可以随时被炒吗")).toBe(false);
  });

  it("'I just want to know' is recognised in every language", () => {
    expect(justAsking("我不知道，我只是想知道最低薪是多少")).toBe(true);
    expect(justAsking("I just want to know the minimum wage")).toBe(true);
    expect(justAsking("saya cuma nak tahu gaji minimum")).toBe(true);
    expect(justAsking("我的薪水是RM1500")).toBe(false);
  });

  it("'what can you do' gets an introduction", () => {
    expect(smallTalk("what can you do")?.en).toMatch(/Hakku/);
    expect(smallTalk("你可以帮我做什么")?.zh).toMatch(/Hakku/);
  });
});
