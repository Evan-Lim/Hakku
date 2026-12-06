// POST /api/ask — answer a general work-rights question in the user's language (live ILMU only).
// Grounded in a fixed fact sheet; the model must not invent numbers or give legal advice.
// Returns { answer: null } in demo mode or on any error, so the desk falls back to its own reply.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getIlmuClient, ILMU_CONFIG, resolveEffectiveMode } from "@/lib/ilmu/client";
import { FACTS, GOV } from "@/lib/agent/deskFacts";
import { keepVerifiedPhones } from "@/lib/agent/chatDecision";

const schema = z.object({
  question: z.string().min(1).max(1000),
  lang: z.enum(["en", "ms", "zh", "ta"]).optional(),
  mode: z.enum(["demo", "live"]).optional(),
  contractText: z.string().max(8000).optional(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).max(12).optional(),
});

const SYSTEM = `You are Hakku, a friendly digital officer at a Malaysian government help desk. Your speciality is work rights, but people may ask you anything about daily life in Malaysia, and you answer like a helpful, honest counter officer would.
How to answer:
- Answer the question that was actually asked, directly, first. Do not ask for their salary or start a claim unless they describe something that happened to them and want it worked out.
- Reply in the language the user mostly used (Malay, English, Chinese or Tamil). If they mix languages (bahasa rojak), use the one with the most words. Plain words, at most 5 short sentences.
- For work-rights figures use ONLY the facts below. For other topics you may use general knowledge, but never invent amounts, dates, eligibility rules, phone numbers or laws: if you're not certain, say so and name the right agency and its website from the list below.
- If a question is outside anything a help desk handles (or is just chat), answer briefly and kindly, then mention what you can help with.
- If the user says you misunderstood, don't repeat your earlier question: work out from the chat what they really meant and answer that. If it's about a programme, scheme or term you don't know, say so plainly and ask one short question to clarify.
- Never give legal certainty ("you will win", "this contract is safe"). End with one practical next step when useful.
${FACTS}

${GOV}`;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ answer: null }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ answer: null }, { status: 400 });
  const { question, mode, contractText, history } = parsed.data;
  const client = resolveEffectiveMode(mode).activeMode === "live" ? getIlmuClient() : null;
  if (!client) return NextResponse.json({ answer: null });
  try {
    const res = await client.chat.completions.create({
      model: ILMU_CONFIG.chatModel,
      temperature: 0.2,
      max_tokens: 450,
      messages: [
        { role: "system", content: SYSTEM },
        ...(contractText ? [{ role: "system" as const, content: `The user's contract text:\n${contractText.slice(0, 6000)}` }] : []),
        ...(history ?? []).slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 1200) })),
        { role: "user", content: question },
      ],
    });
    const raw = res.choices[0]?.message?.content?.trim() || null;
    const answer = raw ? keepVerifiedPhones(raw, FACTS + GOV) : null;
    return NextResponse.json({ answer });
  } catch (err) {
    console.warn("ILMU ask failed:", err);
    return NextResponse.json({ answer: null });
  }
}
