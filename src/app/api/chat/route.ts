// POST /api/chat — live ILMU reads each message in context and decides what to do with it, the way a
// help-desk officer would: take it as the answer to the open question, reply to a question or a
// correction, or hand a work problem to the case engine. Rules stay in charge of every number.
// Returns { decision: null } in demo mode or on any error, so the desk falls back to its own rules.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getIlmuClient, ILMU_CONFIG, resolveEffectiveMode } from "@/lib/ilmu/client";
import { FACTS, GOV } from "@/lib/agent/deskFacts";
import { parseDecision } from "@/lib/agent/chatDecision";

const schema = z.object({
  text: z.string().min(1).max(2000),
  lang: z.enum(["en", "ms", "zh", "ta"]).optional(),
  mode: z.enum(["demo", "live"]).optional(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).max(12).optional(),
  pending: z
    .object({ key: z.string().max(60), text: z.string().max(400), kind: z.string().max(20), options: z.array(z.string().max(80)).max(12).optional() })
    .nullable()
    .optional(),
  caseSummary: z.string().max(600).optional(),
  contractText: z.string().max(8000).optional(),
});

const SYSTEM = `You are Hakku, a friendly digital officer at a Malaysian labour and public-services help desk. You read the user's latest message in the context of the chat and decide what to do. Reply with ONE JSON object only, no other text:
{"action": "...", "value": ..., "reply": "...", "dropCase": true|false}

Actions:
- "answer": the message answers the open question Hakku asked. Put the answer in "value" (a plain number for number questions, e.g. 2000 for "RM2k" or "两千", 20 for "二十个小时"; for option questions the chosen option text). No "reply".
- "reply": anything Hakku should simply respond to: a question (about work rights or daily life in Malaysia), small talk, the user saying Hakku misunderstood, changing the subject, or saying they only want information. Write the reply in "reply". Set "dropCase": true when the user doesn't want to continue the open case (they changed topic, said "I just want to know", or said Hakku misunderstood).
- "case": the user describes a work problem that needs money worked out or a complaint written (unpaid wages, overtime, deductions, dismissal...). No "reply"; the case engine takes over.
- "contract": the user wants a contract or offer letter checked. No "reply".

How to write "reply":
- Answer what was actually asked, directly, in at most 5 short sentences. Never ask for their salary unless they want a calculation.
- Use the language the user mostly used (Malay, English, Chinese or Tamil). For bahasa rojak, use the language with the most words.
- If the user says you misunderstood, apologise in one short phrase, then answer what they meant from the chat. If they mention a programme, scheme or term you don't know, say so honestly and ask one short question to clarify. Don't repeat the earlier form question.
- Work-rights figures: use ONLY the facts below. Other topics: general knowledge is fine, but never invent amounts, dates, eligibility rules, phone numbers or laws; if unsure, say so and name the right agency and website from the list.
- No legal certainty ("you will win", "this contract is safe").

${FACTS}

${GOV}`;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ decision: null }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ decision: null }, { status: 400 });
  const { text, mode, history, pending, caseSummary, contractText } = parsed.data;
  const client = resolveEffectiveMode(mode).activeMode === "live" ? getIlmuClient() : null;
  if (!client) return NextResponse.json({ decision: null });

  const context = [
    pending ? `Open question Hakku asked (${pending.kind}${pending.options?.length ? `, options: ${pending.options.join(" / ")}` : ""}): "${pending.text}"` : "No open question.",
    caseSummary ? `Case so far: ${caseSummary}` : "",
    contractText ? `The user's contract text:\n${contractText.slice(0, 5000)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const res = await client.chat.completions.create({
      model: ILMU_CONFIG.chatModel,
      temperature: 0.1,
      max_tokens: 500,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "system", content: context },
        ...(history ?? []).slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 1200) })),
        { role: "user", content: text },
      ],
    });
    const decision = parseDecision(res.choices[0]?.message?.content ?? "", pending ?? null);
    return NextResponse.json({ decision });
  } catch (err) {
    console.warn("ILMU chat failed:", err);
    return NextResponse.json({ decision: null });
  }
}
