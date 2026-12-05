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
  classifyStaffCategory,
  guardStaffFactsAgainstText,
  runStaffTurn,
  scrubPiiText,
} from "@/lib/staff/staffEngine";
import type { StaffCaseFacts, StaffCategory, StaffSubIssue } from "@/lib/staff/types";
import { STAFF_API_HISTORY_LIMIT } from "@/lib/staff/types";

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

const boundedNumber = (max = 10_000_000) => z.number().finite().min(0).max(max);
const staffFactsSchema = z.object({
  pendingCorrectionField: z.enum(["hourlyRateRm"]).optional(),
  categoryConfirmed: z.boolean().optional(),
  subIssue: z.enum(SUB_ISSUES).optional(),
  location: z.enum(["peninsular", "sabah", "sarawak"]).optional(),
  counterpartyName: z.string().max(160).optional(),
  referenceIds: z.array(z.string().max(100)).max(20).optional(),
  employmentType: z.enum(["full_time", "part_time"]).optional(),
  basicSalaryRm: boundedNumber().optional(), fixedAllowanceRm: boundedNumber().optional(), unpaidAllowanceRm: boundedNumber().optional(),
  unpaidMonths: boundedNumber(120).optional(), terminatedWithoutNotice: z.boolean().optional(), yearsOfService: boundedNumber(80).optional(),
  noticeWeeks: boundedNumber(520).optional(), otHours: boundedNumber(10000).optional(), otType: z.enum(["normal", "rest", "ph"]).optional(),
  otPaidRm: boundedNumber().optional(), manualOrDriver: z.boolean().optional(), lindungOptedOut: z.boolean().optional(),
  lindungDeductedRm: boundedNumber().optional(), epfNotDeducted: z.boolean().optional(), extraChecked: z.boolean().optional(),
  hourlyRateRm: boundedNumber(100_000).optional(), hoursThisMonth: boundedNumber(10000).optional(), hoursPerDay: boundedNumber(24).optional(),
  daysWorked: boundedNumber(366).optional(), partTimeScope: z.enum(["event", "monthly"]).optional(), bossSetsShifts: z.boolean().optional(),
  riderIssue: z.enum(["payout", "suspension", "both"]).optional(), pendingPayoutRm: boundedNumber().optional(),
  daysSinceWorkCompleted: boundedNumber(10000).optional(), hasAgreedPayoutTerm: z.boolean().optional(), contractPaymentDays: boundedNumber(10000).optional(),
  suspensionDays: boundedNumber(10000).optional(), averageDailyEarningsRm: boundedNumber(100000).optional(),
  inquiryOutcome: z.enum(["no_reason", "ongoing", "no_fault"]).optional(), suspensionAlreadyPaidRm: boundedNumber().optional(),
  wrongfulDeductionRm: boundedNumber().optional(), hiredVia: z.enum(["direct_client", "platform"]).optional(), invoiceAmountRm: boundedNumber().optional(),
  hasPaymentTerm: z.boolean().optional(), smeFocus: z.enum(["payroll", "stamp_lease", "stamp_contract"]).optional(),
  staffCitizenship: z.enum(["local", "foreign", "mixed"]).optional(), staffBasicSalaryRm: boundedNumber().optional(),
  stampMonthlyRm: boundedNumber().optional(), stampYears: boundedNumber(100).optional(), signedDaysAgo: boundedNumber(10000).optional(),
  alreadyStamped: z.boolean().optional(), duplicateCopies: boundedNumber(1000).optional(),
}).strict();

const staffTurnSchema = z.object({
  lang: z.enum(["en", "ms"]).default("en"),
  userInput: z.string().min(1).max(4000),
  mode: z.enum(["live", "demo"]).optional(),
  category: z.enum(CATEGORIES).nullable().optional(),
  facts: staffFactsSchema.optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(4000),
      })
    )
    .max(STAFF_API_HISTORY_LIMIT)
    .optional(),
}).superRefine((value, ctx) => {
  const category = value.category;
  if (!category || category === "unclassified" || !value.facts) return;
  const explicitSwitch =
    /^[1-4]\.(?!\d)/.test(value.userInput.trim()) ||
    /(?:actually|sebenarnya|maaf|sorry).{0,35}(?:boss|employer|majikan|freelancer|rider|pekerja|worker|staf)/i.test(value.userInput);
  if (explicitSwitch) return;

  const shared = new Set(["categoryConfirmed", "subIssue", "location", "counterpartyName", "referenceIds", "pendingCorrectionField"]);
  const categoryFields: Record<Exclude<(typeof CATEGORIES)[number], "unclassified">, Set<string>> = {
    worker: new Set(["employmentType", "basicSalaryRm", "fixedAllowanceRm", "unpaidAllowanceRm", "unpaidMonths", "terminatedWithoutNotice", "yearsOfService", "noticeWeeks", "otHours", "otType", "otPaidRm", "manualOrDriver", "lindungOptedOut", "lindungDeductedRm", "epfNotDeducted", "extraChecked", "hourlyRateRm", "hoursThisMonth", "hoursPerDay", "daysWorked", "partTimeScope", "bossSetsShifts"]),
    gig_rider: new Set(["riderIssue", "pendingPayoutRm", "daysSinceWorkCompleted", "hasAgreedPayoutTerm", "contractPaymentDays", "suspensionDays", "averageDailyEarningsRm", "inquiryOutcome", "suspensionAlreadyPaidRm", "wrongfulDeductionRm"]),
    freelancer: new Set(["hiredVia", "invoiceAmountRm", "hasPaymentTerm", "daysSinceWorkCompleted"]),
    sme: new Set(["smeFocus", "staffCitizenship", "staffBasicSalaryRm", "stampMonthlyRm", "stampYears", "signedDaysAgo", "alreadyStamped", "duplicateCopies"]),
  };
  const allowed = categoryFields[category];
  for (const key of Object.keys(value.facts)) {
    if (!shared.has(key) && !allowed.has(key)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["facts", key], message: `Fact ${key} does not apply to ${category}` });
    }
  }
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
const MAX_BODY_BYTES = 128 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_REQUESTS = 40;
const recentRequestBuckets = new Map<string, { start: number; count: number }>();

export async function POST(req: NextRequest) {
  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }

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

  const actualLength = new TextEncoder().encode(JSON.stringify(rawBody)).byteLength;
  if (actualLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }

  const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const clientIp = req.headers.get("x-real-ip") ?? forwardedFor ?? "unknown";
  const now = Date.now();
  const bucket = recentRequestBuckets.get(clientIp);
  if (bucket && now - bucket.start < RATE_LIMIT_WINDOW_MS && bucket.count >= RATE_LIMIT_REQUESTS) {
    return NextResponse.json({ error: "Too many requests; try again shortly." }, { status: 429 });
  }
  if (!bucket || now - bucket.start >= RATE_LIMIT_WINDOW_MS) {
    recentRequestBuckets.set(clientIp, { start: now, count: 1 });
  } else {
    bucket.count += 1;
  }
  if (recentRequestBuckets.size > 2000) {
    for (const [key, value] of recentRequestBuckets) {
      if (now - value.start >= RATE_LIMIT_WINDOW_MS) recentRequestBuckets.delete(key);
    }
    while (recentRequestBuckets.size > 2000) {
      const oldestKey = recentRequestBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      recentRequestBuckets.delete(oldestKey);
    }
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

    const guardedFacts = guardStaffFactsAgainstText(
      parsedJson.facts ?? {},
      data.userInput
    );
    const mergedFacts: StaffCaseFacts = {
      ...guardedFacts,
      ...(data.facts as StaffCaseFacts),
      ...(parsedJson.categoryConfirmed === false && !baseReq.facts.categoryConfirmed
        ? { categoryConfirmed: false }
        : {}),
    };

    const groundedCategory = classifyStaffCategory(data.userInput, data.category, data.facts as StaffCaseFacts | undefined);
    const validCategory =
      parsedJson.category && CATEGORIES.includes(parsedJson.category) && parsedJson.categoryConfirmed &&
      groundedCategory.confirmed && groundedCategory.category === parsedJson.category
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
    if (result.action === "ask" && !result.pendingCorrection) {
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
