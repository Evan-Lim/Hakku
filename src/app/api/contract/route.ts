// POST /api/contract — check an employment contract before signing.
// Live: ILMU vision reads the photo, ILMU chat finds the terms (only numbers that appear in the
// text are kept). The legal check itself is always the rule engine in src/lib/engines/contractEngine.ts.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getIlmuClient, ILMU_CONFIG, resolveEffectiveMode } from "@/lib/ilmu/client";
import { guardContractFacts, type ContractFacts } from "@/lib/engines/contractEngine";
import { needsTextResponse, runContractCheck } from "@/lib/agent/contract";

const schema = z
  .object({
    mode: z.enum(["demo", "live"]).optional(),
    text: z.string().max(20000).optional(),
    imageBase64: z
      .string()
      .max(8_000_000)
      .regex(/^data:image\/(png|jpe?g|webp);base64,/)
      .optional(),
    /** Pages of a scanned PDF, rendered to images in the browser (max 5). */
    images: z
      .array(z.string().max(4_000_000).regex(/^data:image\/(png|jpe?g|webp);base64,/))
      .max(5)
      .optional(),
  })
  .refine((b) => (b.text && b.text.trim()) || b.imageBase64 || b.images?.length, { message: "text or an image is required" });

const OCR_PROMPT =
  "Transcribe every word of this employment contract or offer letter exactly as written, keeping clause numbers and amounts. Replace any identity card (IC/MyKad) or passport number with [IC]. Return the text only.";

const EXTRACT_PROMPT = `You read Malaysian employment contracts (English or Malay). Return ONLY JSON with any of these keys you can find:
{"employmentType": "full_time"|"part_time"|"freelance"|"intern"|"contract", "monthlySalaryRm": number, "hourlyRateRm": number, "hoursPerDay": number, "hoursPerWeek": number, "daysPerWeek": number, "otNotPaid": boolean, "otRateMultiplier": number, "annualLeaveDays": number, "sickLeaveDays": number, "probationMonths": number, "paymentDay": number, "penaltyDeduction": boolean, "trainingBondRm": number, "nonCompeteMonths": number, "epfMentioned": boolean, "socsoMentioned": boolean}
Rules: only include a number if it is written in the contract. Never compute, guess or convert. otNotPaid is true only if the contract says overtime is not paid or is included in salary. penaltyDeduction is true only for fines or salary cuts (lateness, mistakes, damage). Omit anything not stated.`;

const TYPES = ["full_time", "part_time", "freelance", "intern", "contract"];

function parseJson(raw: string): Record<string, unknown> {
  try {
    const s = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    return s ? (JSON.parse(s) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid contract request" }, { status: 400 });
  const { mode } = parsed.data;
  const pageImages = [parsed.data.imageBase64, ...(parsed.data.images ?? [])].filter((x): x is string => Boolean(x));
  let text = parsed.data.text?.trim() ?? "";

  const resolution = resolveEffectiveMode(mode);
  const client = resolution.activeMode === "live" ? getIlmuClient() : null;

  if (!client) {
    if (!text) return NextResponse.json(needsTextResponse({ fallbackNotice: resolution.fallbackNotice }));
    return NextResponse.json(runContractCheck(text, {}, { fallbackNotice: resolution.fallbackNotice }));
  }

  try {
    let model: string = ILMU_CONFIG.chatModel;
    // 1) Read the photo (or each page of a scanned PDF).
    if (pageImages.length) {
      const reads = await Promise.all(
        pageImages.map(async (url) => {
          const ocr = await client.chat.completions.create({
            model: ILMU_CONFIG.visionModel,
            temperature: 0,
            messages: [{ role: "user", content: [{ type: "text", text: OCR_PROMPT }, { type: "image_url", image_url: { url } }] }],
          });
          return ocr.choices[0]?.message?.content?.trim() ?? "";
        })
      );
      text = [text, ...reads].filter(Boolean).join("\n\n");
      model = `${ILMU_CONFIG.visionModel} + ${ILMU_CONFIG.chatModel}`;
    }
    if (!text) return NextResponse.json(needsTextResponse({ executionMode: "live", modelUsed: ILMU_CONFIG.visionModel }));

    // 2) Find the terms, keeping only numbers that are really in the text.
    const extraction = await client.chat.completions.create({
      model: ILMU_CONFIG.chatModel,
      temperature: 0,
      messages: [{ role: "system", content: EXTRACT_PROMPT }, { role: "user", content: text.slice(0, 12000) }],
    });
    const raw = parseJson(extraction.choices[0]?.message?.content ?? "{}");
    if (typeof raw.employmentType === "string" && !TYPES.includes(raw.employmentType)) delete raw.employmentType;
    const facts = guardContractFacts(raw as ContractFacts, text);

    return NextResponse.json(runContractCheck(text, facts, { executionMode: "live", modelUsed: model }));
  } catch (err) {
    console.warn("ILMU contract fallback triggered:", err);
    if (!text) return NextResponse.json(needsTextResponse({ fallbackNotice: "ILMU could not be reached, so the photo could not be read. Please paste the text." }));
    return NextResponse.json(runContractCheck(text, {}, { fallbackNotice: "ILMU could not be reached; Hakku's rule engine checked the text." }));
  }
}
