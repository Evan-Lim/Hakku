// POST /api/agent — one-prompt agent. Any language in, formal BM report + portal fill plan out.
// Live mode: ILMU proposes facts for field-level validation. The engine owns
// the financial assessment, legal conclusions, formal letter and portal fields.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getIlmuClient, ILMU_CONFIG, resolveEffectiveMode } from "@/lib/ilmu/client";
import { runAgent } from "@/lib/agent/runAgent";
import { classifyCase, extractFacts, guardFactsAgainstText } from "@/lib/agent/understand";
import type { AgentCaseType, AgentFacts } from "@/lib/agent/types";

const CASE_TYPES = ["employee", "part_time", "gig_rider", "freelancer", "sme"] as const;

const agentSchema = z.object({
  message: z.string().min(1).max(4000),
  correction: z.string().trim().min(1).max(4000).optional(),
  mode: z.enum(["demo", "live"]).optional(),
  answers: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  caseTypeHint: z.enum(CASE_TYPES).optional(),
});

const EXTRACT_PROMPT = `You extract facts from a Malaysian worker's or business owner's message (any language: Malay, English, Chinese, Tamil, Manglish).
Handle common spelling typos naturally (e.g. "pert timme" -> caseType "part_time", "ovrtime" -> otHours, "salry" -> basicSalaryRm, "invoce" -> invoiceAmountRm).
Return ONLY JSON: {"caseType": one of ${CASE_TYPES.join("|")} or null, "facts": {basicSalaryRm, fixedAllowanceRm, unpaidSalaryMonths, unpaidSalaryRm, firedWithoutNotice, yearsOfService, penaltyDeductionRm, smeWorkerSalaryRm, smeForeignWorker, otHours, otPaidRm, optedOutLindung, hourlyRateRm, hoursThisMonth, hoursPerDay, daysWorked, partTimeScope, jurisdiction, bossSetsShifts, suspensionDays, averageDailyEarningsRm, pendingPayoutRm, daysSinceWorkCompleted, invoiceAmountRm, hasPaymentTerm, counterpartyName}}.
Only include a number if the user literally wrote it. Never compute, estimate or convert amounts. Omit unknown keys.`;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = agentSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid agent payload" }, { status: 400 });

  const data = parsed.data;
  const resolution = resolveEffectiveMode(data.mode);
  const client = resolution.activeMode === "live" ? getIlmuClient() : null;

  if (!client) {
    return NextResponse.json({ ...runAgent(data), fallbackNotice: resolution.fallbackNotice });
  }

  try {
    // 1) Understand with ILMU, then keep only numbers the user actually typed.
    const extraction = await client.chat.completions.create({
      model: ILMU_CONFIG.chatModel,
      temperature: 0,
      messages: [{ role: "system", content: EXTRACT_PROMPT }, { role: "user", content: data.message }],
    });
    const raw = extraction.choices[0]?.message?.content ?? "{}";
    const json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1) || "{}") as { caseType?: AgentCaseType | null; facts?: AgentFacts };
    // Deterministic specific roles (part_time, gig_rider, freelancer, sme) stay authoritative over
    // the LLM guess; generic "employee" or null lets ILMU's more specific classification win.
    const detType = classifyCase(data.message);
    const llmType = CASE_TYPES.includes(json.caseType as AgentCaseType) ? (json.caseType as AgentCaseType) : undefined;
    const caseTypeHint =
      data.caseTypeHint ??
      (detType && detType !== "employee" ? detType : llmType ?? detType ?? undefined);
    const llmFacts = guardFactsAgainstText(json.facts ?? {}, data.message, caseTypeHint ?? null);

    // Facts from ILMU only fill gaps where deterministic extractFacts found nothing;
    // explicit UI follow-up answers always win.
    const detFacts = extractFacts(data.message, caseTypeHint ?? null) as Record<string, unknown>;
    const genericParty = /^(?:client|clinet|klien|boss|bos|majikan|employer|company|syarikat|platform|pelanggan|hr|manager|老板|客户)$/i;
    const safeLlmFacts: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(llmFacts)) {
      if (v === undefined || v === null) continue;
      if (detFacts[k] !== undefined) continue;
      if (k === "hoursPerDay" && (detFacts.hoursThisMonth !== undefined || (typeof v === "number" && (v <= 0 || v > 24)))) continue;
      if (k === "optedOutLindung" && !/lindung|skbbk/i.test(data.message)) continue;
      if (k === "penaltyDeductionRm" && caseTypeHint === "employee" && detFacts.lindungDeductedRm !== undefined && v === detFacts.lindungDeductedRm) continue;
      if (k === "smeWorkerSalaryRm" && detFacts.stampInstrument !== undefined) continue;
      if (k === "jurisdiction" && v !== "sabah" && v !== "sarawak") continue;
      if (k === "counterpartyName" && (typeof v !== "string" || genericParty.test(v.trim()))) continue;
      safeLlmFacts[k] = v as string | number | boolean;
    }
    const answers = { ...safeLlmFacts, ...(data.answers ?? {}) };
    const result = runAgent({ ...data, caseTypeHint, answers });
    return NextResponse.json({ ...result, executionMode: "live", modelUsed: ILMU_CONFIG.chatModel });
  } catch (err) {
    console.warn("ILMU agent fallback triggered:", err);
    return NextResponse.json({ ...runAgent(data), fallbackNotice: "ILMU tidak dapat dihubungi; keputusan dijana oleh enjin Hakku." });
  }
}
