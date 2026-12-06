import { describe, expect, it } from "vitest";
import { parseDecision } from "@/lib/agent/chatDecision";
import { hasContentBeyond, misunderstood, offTopicForNumber } from "@/lib/agent/faq";
import { interpretAnswer } from "@/lib/agent/answers";

describe("ILMU chat decisions are read safely", () => {
  const num = { kind: "number" };
  it("reads answers, replies, cases and contracts", () => {
    expect(parseDecision('{"action":"answer","value":"RM2,000"}', num)).toEqual({ action: "answer", value: "2000" });
    expect(parseDecision('Sure! {"action":"reply","reply":"最低时薪是 RM8.72。","dropCase":false}', null)).toEqual({ action: "reply", reply: "最低时薪是 RM8.72。", dropCase: false });
    expect(parseDecision('{"action":"case"}', null)).toEqual({ action: "case" });
    expect(parseDecision('{"action":"contract"}', null)).toEqual({ action: "contract" });
  });
  it("rejects anything it can't trust", () => {
    expect(parseDecision("not json", num)).toBeNull();
    expect(parseDecision('{"action":"answer","value":"lots"}', num)).toBeNull();
    expect(parseDecision('{"action":"answer","value":5}', null)).toBeNull();
    expect(parseDecision('{"action":"reply","reply":""}', null)).toBeNull();
    expect(parseDecision('{"action":"delete_everything"}', null)).toBeNull();
  });
});

describe("Hakku notices when it misunderstood", () => {
  it.each(["你为什么是听不懂？我问你怎么不听懂？其实我讲face mask这个program", "不是这个", "我讲的是face mask program", "that's not what I meant", "bukan itu, saya tanya pasal cuti sakit", "tak faham ke"])("%s", (t) => {
    expect(misunderstood(t)).toBe(true);
  });
  it("finds what's left to answer after the complaint", () => {
    expect(hasContentBeyond("你为什么是听不懂？其实我讲face mask这个program")).toBe(true);
    expect(hasContentBeyond("你听不懂")).toBe(false);
  });
  it("tells an off-topic reply from a rough number", () => {
    expect(offTopicForNumber("我讲的是 face mask program")).toBe(true);
    expect(offTopicForNumber("大概二十个小时")).toBe(false);
    expect(offTopicForNumber("很多")).toBe(false);
  });
  it("'they didn't pay' is RM0 for a paid-amount question", () => {
    expect(interpretAnswer("otPaidRm", "老板没有付我加班费", "employee")).toEqual({ kind: "value", value: 0 });
    expect(interpretAnswer("otPaidRm", "tak bayar langsung", "employee")).toEqual({ kind: "value", value: 0 });
    expect(interpretAnswer("basicSalaryRm", "没有付", "employee").kind).not.toBe("value");
  });
});
