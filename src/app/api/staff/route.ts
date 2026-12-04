// POST /api/staff — Virtual Staff conversational endpoint (4 Hakku categories).
// Uses YTL ILMU (ilmu-v3.1) when ILMU_API_KEY is configured (unless mode === "demo")
// to differentiate categories/sub-issues, extract stated facts, and phrase warm follow-ups —
// while deterministic TypeScript enforces every required question, RM calculation, and law citation
// with an 8-second timeout fallback.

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
import type { StaffCaseFacts, StaffCategory, StaffSubIssue } from "@/lib/staff/types";

const CATEGORIES = ["worker", "gig_rider", "freelancer", "sme", "unclassified"] as const;
const SUB_ISSUES = [
  "unpaid_ot_minwage",
  "unpaid_wages_termination",
  "part_time_hourly",
  "gig_payout_suspension",
  "freelance_invoice",
  "sme_payroll_foreign",
  "sme_payroll_local",
  "sme_payroll_mixed",
  "sme_stamp_duty",
  "unknown",
] as const;

const staffTurnSchema = z.object({
  lang: z.enum(["en", "ms"]).default("en"),
  userInput: z.string().min(1).max(4000),
  mode: z.enum(["live", "demo"]).optional(),
  category: z.enum(CATEGORIES).nullable().optional(),
  facts: z.record(z.unknown()).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(4000),
      })
    )
    .max(24)
    .optional(),
});

const CLASSIFY_EXTRACT_PROMPT = `You are Hakku, a Malaysian workplace rights virtual staff assistant covering 4 exact categories:
1. "worker": salaried employee (unpaid OT, minimum wage, unpaid wages, fired without notice, LINDUNG 24 Jam, EPF) OR part-time hourly worker
2. "gig_rider": delivery rider / p-hailing driver (Grab, Lalamove, Foodpanda, ShopeeFood) with late payout or suspension
3. "freelancer": independent freelancer / creative / tutor with direct client or platform invoice
4. "sme": SME boss / employer checking staff payroll (2% foreign EPF / PERKESO) or Stamp Duty (lease / contract)
5. "unclassified": ambiguous / insufficient detail (e.g. bare "no pay ot" or "salary issue" without saying whether user is worker or boss!)

Return ONLY valid JSON:
{
  "category": one of ${CATEGORIES.join("|")},
  "categoryConfirmed": boolean (false if short/ambiguous like "no pay ot" where worker vs employer isn't explicit yet!),
  "subIssue": one of ${SUB_ISSUES.join("|")},
  "facts": {
    "location": "peninsular"|"sabah"|"sarawak",
    "employmentType": "full_time"|"part_time",
    "basicSalaryRm": number,
    "unpaidAllowanceRm": number,
    "unpaidMonths": number,
    "terminatedWithoutNotice": boolean,
    "yearsOfService": number,
    "noticeWeeks": number,
    "otHours": number,
    "otType": "normal"|"rest"|"ph",
    "otPaidRm": number,
    "manualOrDriver": boolean,
    "lindungOptedOut": boolean,
    "lindungDeductedRm": number,
    "epfNotDeducted": boolean,
    "hourlyRateRm": number,
    "hoursThisMonth": number,
    "hoursPerDay": number,
    "daysWorked": number,
    "partTimeScope": "event"|"monthly",
    "bossSetsShifts": boolean,
    "riderIssue": "payout"|"suspension"|"both",
    "pendingPayoutRm": number,
    "daysSinceWorkCompleted": number,
    "suspensionDays": number,
    "averageDailyEarningsRm": number,
    "inquiryOutcome": "no_reason"|"ongoing"|"no_fault",
    "suspensionAlreadyPaidRm": number,
    "wrongfulDeductionRm": number,
    "hiredVia": "direct_client"|"platform",
    "invoiceAmountRm": number,
    "hasPaymentTerm": boolean,
    "contractPaymentDays": number,
    "smeFocus": "payroll"|"stamp_lease"|"stamp_contract",
    "staffCitizenship": "local"|"foreign"|"mixed",
    "staffBasicSalaryRm": number,
    "stampMonthlyRm": number,
    "stampYears": number,
    "signedDaysAgo": number,
    "counterpartyName": string,
    "referenceIds": string[]
  }
}
CRITICAL: Only extract numbers literally written by the user. Never invent, compute, or estimate Ringgit amounts. Omit unknown keys.`;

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
    category: data.category ?? null,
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
            category?: StaffCategory;
            categoryConfirmed?: boolean;
            subIssue?: StaffSubIssue;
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
      ...(parsedJson.categoryConfirmed === false && !baseReq.facts.categoryConfirmed
        ? { categoryConfirmed: false }
        : {}),
    };

    const validCategory =
      parsedJson.category && CATEGORIES.includes(parsedJson.category) && parsedJson.categoryConfirmed
        ? parsedJson.category
        : undefined;
    const validSub =
      parsedJson.subIssue && SUB_ISSUES.includes(parsedJson.subIssue) && parsedJson.subIssue !== "unknown"
        ? parsedJson.subIssue
        : undefined;

    const result = runStaffTurn({
      ...baseReq,
      facts: mergedFacts,
      categoryOverride: validCategory,
      subIssueOverride: validSub,
      executionMode: "live",
      modelUsed: ILMU_CONFIG.chatModel,
    });

    // Warm phrasing for clarifying question (retains deterministic question clarity & numbers)
    if (result.action === "ask") {
      try {
        const phrasingPrompt =
          data.lang === "ms"
            ? "Anda ialah Hakku, pembantu maya hak pekerja yang mesra. Padankan nada pengguna (tenangkan jika panik/kecewa, mesra jika santai/Manglish) dan tulis semula soalan susulan ini dalam 1-2 ayat semula jadi dalam Bahasa Melayu. JANGAN ubah maksud atau sebarang angka RM."
            : "You are Hakku, a warm Malaysian virtual workplace rights helper. Match the user's emotional tone (calming if panicked/angry, reassuring if unsure, approachable for Manglish) and rewrite this follow-up question in 1-2 natural sentences without changing its exact meaning or any RM figures.";
        const phrased = await client.chat.completions.create(
          {
            model: ILMU_CONFIG.chatModel,
            temperature: 0.2,
            messages: [
              { role: "system", content: phrasingPrompt },
              {
                role: "user",
                content: `Latest user message: ${scrubPiiText(data.userInput)}\nNext question to ask: ${result.replyText}`,
              },
            ],
          },
          { signal: controller.signal }
        );
        const niceReply = phrased.choices[0]?.message?.content?.trim();
        if (niceReply && niceReply.length > 12 && niceReply.length < 400) {
          result.replyText = niceReply;
        }
      } catch {
        // Keep deterministic replyText cleanly
      }
    } else if (result.report && result.narration) {
      try {
        const polishNarrationPrompt =
          data.lang === "ms"
            ? "Haluskan ayat penerangan undang-undang ini dalam 1-2 ayat yang jelas dan mesra. JANGAN ubah atau tambah sebarang jumlah RM atau nombor seksyen."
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
