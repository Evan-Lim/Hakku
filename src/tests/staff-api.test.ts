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
      { hourlyRateRm: 201 },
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
});
