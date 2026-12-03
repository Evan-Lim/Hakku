import { describe, expect, it } from "vitest";
import { createTrackedCase, daysUntilFollowUp, followUpDays, nextStepIfNoReply, sortCases, updateStatus } from "@/lib/agent/tracker";

const NOW = new Date("2026-12-04T10:00:00+08:00");

describe("case tracker", () => {
  it("gives a message one week and an agency complaint two weeks", () => {
    expect(followUpDays("wa")).toBe(7);
    expect(followUpDays("email")).toBe(7);
    expect(followUpDays("jtk")).toBe(14);
    const c = createTrackedCase({ channel: "wa", caseType: "employee", perkara: "Gaji", totalRm: 120, now: NOW });
    expect(daysUntilFollowUp(c, NOW)).toBe(7);
    expect(daysUntilFollowUp(c, new Date("2026-12-12T10:00:00+08:00"))).toBe(-1);
  });

  it("never stores a negative amount", () => {
    expect(createTrackedCase({ channel: "email", caseType: "freelancer", perkara: "x", totalRm: -5, now: NOW }).totalRm).toBe(0);
  });

  it("routes the next step by case type", () => {
    const base = { perkara: "x", totalRm: 1, now: NOW };
    expect(nextStepIfNoReply(createTrackedCase({ ...base, channel: "wa", caseType: "employee" })).url).toContain("workforworkers");
    expect(nextStepIfNoReply(createTrackedCase({ ...base, channel: "wa", caseType: "gig_rider" })).en).toContain("60 days");
    expect(nextStepIfNoReply(createTrackedCase({ ...base, channel: "email", caseType: "freelancer" })).en).toContain("RM5,000");
    expect(nextStepIfNoReply(createTrackedCase({ ...base, channel: "jtk", caseType: "gig_rider" })).en).toContain("JTKSM");
  });

  it("lists open cases first, soonest follow-up first", () => {
    const a = createTrackedCase({ channel: "jtk", caseType: "employee", perkara: "a", totalRm: 1, now: NOW });
    const b = createTrackedCase({ channel: "wa", caseType: "employee", perkara: "b", totalRm: 1, now: new Date(NOW.getTime() + 1000) });
    const c = { ...createTrackedCase({ channel: "wa", caseType: "employee", perkara: "c", totalRm: 1, now: new Date(NOW.getTime() - 5000) }), status: "paid" as const };
    expect(sortCases([a, c, b]).map((x) => x.perkara)).toEqual(["b", "a", "c"]);
    expect(updateStatus([a, b], b.id, "escalated").find((x) => x.id === b.id)?.status).toBe("escalated");
  });
});
