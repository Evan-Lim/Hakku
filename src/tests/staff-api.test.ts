import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/staff/route";

async function post(body: unknown) {
  const request = new NextRequest("http://localhost/api/staff", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `test-${Math.random()}` },
    body: JSON.stringify(body),
  });
  return POST(request);
}

describe("POST /api/staff input validation", () => {
  it("rejects unknown facts, invalid enums, and out-of-range values", async () => {
    for (const facts of [
      { hourlyRateRm: 7.6, administrator: true },
      { location: "mars" },
      { hourlyRateRm: 100_001 },
      { hoursThisMonth: Number.POSITIVE_INFINITY },
      { counterpartyName: "x".repeat(161) },
    ]) {
      const response = await post({ mode: "demo", lang: "en", userInput: "Hello", facts });
      expect(response.status).toBe(400);
    }
  });

  it("rejects facts from another category while allowing an explicit category switch", async () => {
    const mismatched = await post({
      mode: "demo", lang: "en", category: "worker", userInput: "Check my case", facts: { smeFocus: "payroll" },
    });
    expect(mismatched.status).toBe(400);

    const switching = await post({
      mode: "demo", lang: "en", category: "worker", userInput: "Actually I am the employer checking payroll", facts: { smeFocus: "payroll" },
    });
    expect(switching.status).toBe(200);
  });

  it("rejects oversized history but allows the recent 24-message API window", async () => {
    const item = { role: "user", text: "Still checking my hourly pay." };
    const tooLong = await post({ mode: "demo", lang: "en", userInput: "Check this", history: Array(25).fill(item) });
    expect(tooLong.status).toBe(400);

    const accepted = await post({ mode: "demo", lang: "en", userInput: "Check this", history: Array(24).fill(item) });
    expect(accepted.status).toBe(200);
  });

  it("persists a pending hourly-rate correction across API turns until clarified", async () => {
    const initialResponse = await post({
      mode: "demo", lang: "en",
      userInput: "I am a part-time event worker in Selangor, hourly rate RM7.20, total 36 hours, boss sets shifts.",
    });
    const initial = await initialResponse.json();
    expect(initial.action).toBe("resolve");
    expect(initial.report.confirmedTotalRm).toBe(54.72);

    const pendingResponse = await post({
      mode: "demo", lang: "en", category: initial.category, facts: initial.facts,
      userInput: "My hourly rate is RM7.60 or RM8.00, not sure.",
    });
    const pending = await pendingResponse.json();
    expect(pending.pendingCorrection).toBe(true);
    expect(pending.facts.pendingCorrectionField).toBe("hourlyRateRm");
    expect(pending.report).toBeUndefined();

    const followUpResponse = await post({
      mode: "demo", lang: "en", category: pending.category, facts: pending.facts,
      userInput: "What should I do next?",
    });
    const followUp = await followUpResponse.json();
    expect(followUp.pendingCorrection).toBe(true);
    expect(followUp.facts.hourlyRateRm).toBe(7.2);
    expect(followUp.report).toBeUndefined();

    const clarifiedResponse = await post({
      mode: "demo", lang: "en", category: followUp.category, facts: followUp.facts,
      userInput: "RM7.60",
    });
    const clarified = await clarifiedResponse.json();
    expect(clarified.action).toBe("resolve");
    expect(clarified.facts.hourlyRateRm).toBe(7.6);
    expect(clarified.facts.pendingCorrectionField).toBeUndefined();
    expect(clarified.report.confirmedTotalRm).toBe(40.32);
    expect(clarified.report.politeStep1Message).toContain("RM40.32");
  });
});
