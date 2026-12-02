// POST /api/staff — Virtual Staff conversational endpoint.
// Uses YTL ILMU (ilmu-v3.1) when ILMU_API_KEY is configured (unless mode === "demo")
// to differentiate user scenarios, handle messy multilingual/Manglish text, and phrase
// warm virtual-staff responses — while keeping ALL RM calculations, legal citations,
// and missing-question gates 100% deterministic in TypeScript with an 8s timeout fallback.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getIlmuClient,
  hasLiveIlmuCredentials,
  ILMU_CONFIG,
  resolveEffectiveMode,
} from "@/lib/ilmu/client";
import {
  checkAmountsPreserved,
  guardStaffFactsAgainstText,
  runStaffTurn,
  scrubPiiText,
} from "@/lib/staff/staffEngine";
import type { StaffCaseFacts, StaffScenario } from "@/lib/staff/types";

const SCENARIOS = [
  "unpaid_wages_termination",
  "unpaid_ot_minwage",
  "part_time_underpay",
  "gig_rider",
  "freelancer_invoice",
  "employer_compliance",
  "ambiguous",
] as const;

const staffTurnSchema = z.object({
  lang: z.enum(["en", "ms"]).default("en"),
  userInput: z.string().min(1).max(4000),
  mode: z.enum(["live", "demo"]).optional(),
  scenario: z.enum(SCENARIOS).nullable().optional(),
  facts: z.record(z.unknown()).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(4000),
      })
    )
    .max(20)
    .optional(),
});

const CLASSIFY_EXTRACT_PROMPT = `You are Hakku, a warm Malaysian workplace rights virtual staff assistant.
Read the conversation and latest user message (which may be English, Bahasa Melayu, Manglish, Chinese, or Tamil).
Differentiate which scenario fits best:
- "unpaid_wages_termination": monthly unpaid wages and/or fired without notice
- "unpaid_ot_minwage": unpaid overtime (OT), rest day/PH OT, or monthly basic pay below RM1,700
- "part_time_underpay": hourly / part-time rate issues or shift scheduling
- "gig_rider": delivery rider (Grab, Foodpanda, Lalamove, ShopeeFood, etc.) unpaid payout or account suspension
- "freelancer_invoice": direct client / freelance invoice overdue or payment term check
- "employer_compliance": ONLY when user explicitly says they are the employer/boss checking rules for their staff (NEVER assume employer from short complaints like "no pay ot"!)
- "ambiguous": unclear / greeting / general help

Return ONLY valid JSON:
{
  "scenario": one of ${SCENARIOS.join("|")},
  "facts": {
    "role": "worker"|"rider"|"freelancer"|"employer",
    "location": "peninsular"|"sabah"|"sarawak",
    "basicSalaryRm": number,
    "unpaidMonths": number,
    "terminatedWithoutNotice": boolean,
    "otHours": number,
    "otType": "normal"|"rest"|"ph",
    "manualOrDriver": boolean,
    "hourlyRateRm": number,
    "hoursThisMonth": number,
    "bossSetsShifts": boolean,
    "pendingPayoutRm": number,
    "daysSinceWorkCompleted": number,
    "suspensionDays": number,
    "averageDailyEarningsRm": number,
    "invoiceAmountRm": number,
    "contractPaymentDays": number,
    "viaPlatform": boolean,
    "counterpartyName": string
  }
}
CRITICAL: Only include numbers the user literally wrote (or word numbers like "two months" -> 2). Never invent or compute money. Omit unknown keys.`;

const LIVE_TIMEOUT_MS = 8000;

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = staffTurnSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid staff turn payload" }, { status: 400 });
  }

  const data = parsed.data;
  const requestedMode = data.mode ?? (hasLiveIlmuCredentials() ? "live" : "demo");
  const resolution = resolveEffectiveMode(requestedMode);
  const client = resolution.activeMode === "live" ? getIlmuClient() : null;

  const baseReq = {
    lang: data.lang,
    userInput: data.userInput,
    scenario: data.scenario ?? null,
    facts: (data.facts ?? {}) as StaffCaseFacts,
    history: data.history,
  };

  if (!client) {
    return NextResponse.json(
      runStaffTurn({
        ...baseReq,
        executionMode: "demo",
        fallbackNotice: resolution.fallbackNotice,
      })
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_TIMEOUT_MS);

  try {
    const historyTranscript = [
      ...(data.history ?? []).map((h) => `${h.role}: ${scrubPiiText(h.text)}`),
      `user: ${scrubPiiText(data.userInput)}`,
    ].join("\n");

    const llmClassify = await client.chat.completions.create(
      {
        model: ILMU_CONFIG.chatModel,
        temperature: 0,
        messages: [
          { role: "system", content: CLASSIFY_EXTRACT_PROMPT },
          { role: "user", content: historyTranscript },
        ],
      },
      { signal: controller.signal }
    );

    const rawJsonText = llmClassify.choices[0]?.message?.content ?? "{}";
    const startIdx = rawJsonText.indexOf("{");
    const endIdx = rawJsonText.lastIndexOf("}");
    const parsedJson =
      startIdx !== -1 && endIdx > startIdx
        ? (JSON.parse(rawJsonText.slice(startIdx, endIdx + 1)) as {
            scenario?: StaffScenario;
            facts?: Partial<StaffCaseFacts>;
          })
        : {};

    const fullConversationText = [
      ...(data.history ?? []).filter((h) => h.role === "user").map((h) => h.text),
      data.userInput,
    ].join(" ");

    const guardedFacts = guardStaffFactsAgainstText(
      parsedJson.facts ?? {},
      fullConversationText
    );
    const mergedFacts: StaffCaseFacts = {
      ...(data.facts as StaffCaseFacts),
      ...guardedFacts,
    };

    const validScenario =
      parsedJson.scenario && SCENARIOS.includes(parsedJson.scenario)
        ? parsedJson.scenario
        : undefined;

    const result = runStaffTurn({
      ...baseReq,
      facts: mergedFacts,
      scenarioOverride: validScenario,
      executionMode: "live",
      modelUsed: ILMU_CONFIG.chatModel,
    });

    // Optional warm natural-language phrasing for clarifying questions (never touches RM numbers on reports)
    if (result.action === "ask") {
      try {
        const phrasingPrompt =
          data.lang === "ms"
            ? "Anda ialah Hakku, pembantu maya hak pekerja yang mesra. Tulis semula soalan susulan ini supaya kedengaran semula jadi dan empati dalam Bahasa Melayu (maks 2 ayat). Jangan ubah maksud atau nombor."
            : "You are Hakku, a warm Malaysian virtual workplace helper. Rewrite this follow-up question in 1-2 natural, empathetic sentences without changing its meaning or any RM figures.";
        const phrased = await client.chat.completions.create(
          {
            model: ILMU_CONFIG.chatModel,
            temperature: 0.2,
            messages: [
              { role: "system", content: phrasingPrompt },
              { role: "user", content: result.replyText },
            ],
          },
          { signal: controller.signal }
        );
        const niceReply = phrased.choices[0]?.message?.content?.trim();
        if (niceReply && niceReply.length > 10 && niceReply.length < 400) {
          result.replyText = niceReply;
        }
      } catch {
        // Keep deterministic replyText cleanly if optional phrasing skips/times out
      }
    } else if (result.report && result.narration) {
      // Optional polish of legal explanation narration only if RM amounts match 100%
      try {
        const polishNarrationPrompt =
          data.lang === "ms"
            ? "Haluskan ayat penerangan undang-undang ini supaya mesra dan jelas dalam 1-2 ayat. JANGAN ubah atau tambah sebarang jumlah RM atau nombor seksyen."
            : "Refine this 1-2 sentence workplace law explanation to sound warm and clear. Do NOT alter, add, or remove any RM amounts or section numbers.";
        const polished = await client.chat.completions.create(
          {
            model: ILMU_CONFIG.chatModel,
            temperature: 0.15,
            messages: [
              { role: "system", content: polishNarrationPrompt },
              { role: "user", content: result.narration.lawText },
            ],
          },
          { signal: controller.signal }
        );
        const lawCandidate = polished.choices[0]?.message?.content?.trim();
        const origNums = (result.narration.lawText.match(/RM\s?[0-9][0-9,]*(?:\.[0-9]{1,2})?/gi) ?? []).map((s) =>
          Number(s.replace(/RM\s?|,/gi, ""))
        );
        if (
          lawCandidate &&
          lawCandidate.length > 15 &&
          lawCandidate.length < 360 &&
          (origNums.length === 0 || checkAmountsPreserved(lawCandidate, origNums))
        ) {
          result.narration.lawText = lawCandidate;
        }
      } catch {
        // Keep deterministic narration cleanly
      }
    }

    clearTimeout(timer);
    return NextResponse.json(result);
  } catch (err) {
    clearTimeout(timer);
    console.warn("Live ILMU /api/staff fallback triggered:", err);
    return NextResponse.json(
      runStaffTurn({
        ...baseReq,
        executionMode: "demo",
        fallbackNotice:
          data.lang === "ms"
            ? "YTL ILMU tidak sempat dicapai dalam 8s; enjin peraturan Hakku digunakan."
            : "YTL ILMU timed out or was unreachable; Hakku deterministic rules answered safely.",
      })
    );
  }
}
