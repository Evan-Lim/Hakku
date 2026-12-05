// POST /api/ask — answer a general work-rights question in the user's language (live ILMU only).
// Grounded in a fixed fact sheet; the model must not invent numbers or give legal advice.
// Returns { answer: null } in demo mode or on any error, so the desk falls back to its own reply.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getIlmuClient, ILMU_CONFIG, resolveEffectiveMode } from "@/lib/ilmu/client";

const schema = z.object({
  question: z.string().min(1).max(1000),
  lang: z.enum(["en", "ms", "zh", "ta"]).optional(),
  mode: z.enum(["demo", "live"]).optional(),
  contractText: z.string().max(8000).optional(),
});

const FACTS = `Malaysian employment facts (Employment Act 1955 as amended 2022, Minimum Wages Order 2024):
- Minimum wage RM1,700/month, RM8.72/hour; daily RM65.38 (6-day week), RM78.46 (5-day), RM98.08 (4-day). All employers since 1 Aug 2025, locals and foreign workers (not domestic workers or apprentices).
- Normal hours max 8/day or 45/week; 30-min break after 5 hours; 1 rest day/week.
- Overtime (wages up to RM4,000, or manual workers/drivers at any wage): at least 1.5x hourly rate normal day, 2x rest day, 3x public holiday. Max 104 OT hours/month.
- Wages paid within 7 days after the wage period (s.19). Deductions only as allowed by s.22/s.24 (EPF, SOCSO, EIS, tax, advances, overpayment, written-consent items for the employee's benefit); fines for lateness/mistakes generally not allowed.
- Annual leave 8/12/16 days (<2y, 2-5y, >5y); sick leave 14/18/22 days plus up to 60 days hospitalisation; maternity 98 days; paternity 7 days (married, 12 months' service); 11 paid public holidays (5 fixed).
- Notice per contract and equal for both sides; if silent 4/6/8 weeks (<2y, 2-5y, >5y). Termination benefits after 12 months if not dismissed for misconduct. Unfair dismissal claim at the Industrial Relations Department within 60 days.
- EPF: employer 13% (wage <= RM5,000) or 12%, employee 11%. SOCSO and EIS also compulsory.
- Non-compete after leaving is generally void (Contracts Act 1950 s.28).
- Complaints about wages/leave/OT: Labour Department (JTKSM) via the Working for Workers portal.`;

const SYSTEM = `You are Hakku, a friendly work-rights helper for workers in Malaysia. Answer the user's question in at most 4 short sentences, in the SAME language they wrote in (Malay, English, Chinese or Tamil; plain words, no jargon).
Use ONLY the facts below or the user's contract text if given. If the answer is not covered, say you're not sure and suggest asking the Labour Department (JTKSM) or HR. Never invent numbers, sections or laws. Never say a contract is "safe". End with one practical next step when useful.
${FACTS}`;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ answer: null }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ answer: null }, { status: 400 });
  const { question, mode, contractText } = parsed.data;
  const client = resolveEffectiveMode(mode).activeMode === "live" ? getIlmuClient() : null;
  if (!client) return NextResponse.json({ answer: null });
  try {
    const res = await client.chat.completions.create({
      model: ILMU_CONFIG.chatModel,
      temperature: 0.2,
      max_tokens: 350,
      messages: [
        { role: "system", content: SYSTEM },
        ...(contractText ? [{ role: "system" as const, content: `The user's contract text:\n${contractText.slice(0, 6000)}` }] : []),
        { role: "user", content: question },
      ],
    });
    const answer = res.choices[0]?.message?.content?.trim() || null;
    return NextResponse.json({ answer });
  } catch (err) {
    console.warn("ILMU ask failed:", err);
    return NextResponse.json({ answer: null });
  }
}
