import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as checkContract } from "@/app/api/contract/route";
import { POST as assessCase } from "@/app/api/agent/route";
import { runAgent } from "@/lib/agent/runAgent";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/ilmu/client", () => ({
  ILMU_CONFIG: { chatModel: "test-chat", visionModel: "test-vision" },
  getIlmuClient: () => ({ chat: { completions: { create } } }),
  resolveEffectiveMode: (mode: "demo" | "live" = "demo") => ({ activeMode: mode }),
}));

function post(path: string, body: object) {
  return new NextRequest(`http://localhost/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function modelResponse(value: object) {
  create.mockResolvedValue({ choices: [{ message: { content: JSON.stringify(value) } }] });
}

describe("Hakku route reliability with mocked ILMU", () => {
  beforeEach(() => create.mockReset());

  it("keeps deterministic contract facts despite conflicting model output", async () => {
    modelResponse({ monthlySalaryRm: 8, annualLeaveDays: 14, sickLeaveDays: 8, otNotPaid: true, noticeWeeks: [999], unknownField: "x" });
    const text = "Basic salary RM2500. Annual leave 8 days. Sick leave 14 days. EPF and SOCSO.";
    const res = await checkContract(post("contract", { text, mode: "live" }));
    expect(res.status).toBe(200);
    const live = await res.json();
    expect(live.executionMode).toBe("live");
    expect(live.facts).toEqual({ monthlySalaryRm: 2500, annualLeaveDays: 8, sickLeaveDays: 14, epfMentioned: true, socsoMentioned: true });
  });

  it("keeps formal wording and portal text deterministic and correct after a correction", async () => {
    modelResponse({ caseType: "part_time", facts: { hourlyRateRm: 36, hoursThisMonth: 7.2, bossSetsShifts: false } });
    const request = {
      message: "I am a part-time worker in Selangor. My hourly rate is RM7.20 and I worked 36 hours this month.",
      answers: { caseType: "part_time", hourlyRateRm: 7.2, hoursThisMonth: 36, bossSetsShifts: true },
      correction: "Correction: my hourly rate is RM7.60 and I worked 40 hours.",
    };
    const res = await assessCase(post("agent", { ...request, mode: "live" }));
    expect(res.status).toBe(200);
    const live = await res.json();
    const demo = runAgent(request);
    expect(live.executionMode).toBe("live");
    expect(live.facts).toMatchObject({ hourlyRateRm: 7.6, hoursThisMonth: 40, bossSetsShifts: true });
    expect(live.totalRm).toBe(44.8);
    expect(live.report.body).toContain("RM44.80");
    expect(live.report).toEqual(demo.report);
    expect(live.portals).toEqual(demo.portals);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("returns a clarification and no draft for an ambiguous correction", async () => {
    const res = await assessCase(post("agent", {
      message: "I am a part-time worker in Selangor. My hourly rate is RM7.20 and I worked 36 hours this month.",
      answers: { caseType: "part_time", hourlyRateRm: 7.2, hoursThisMonth: 36, bossSetsShifts: true },
      correction: "My hourly rate is RM7.60 or RM8.00, I worked 40 hours.",
      mode: "demo",
    }));
    expect(res.status).toBe(200);
    const pending = await res.json();
    expect(pending.questions[0].key).toBe("hourlyRateRm");
    expect(pending.facts).toMatchObject({ hourlyRateRm: 7.2, hoursThisMonth: 40 });
    expect(pending.report).toBeNull();
    expect(pending.portals).toEqual([]);
  });
});
