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
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).max(12).optional(),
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

const GOV = `Where to go for everyday matters in Malaysia (agency, website, hotline):
- Income tax, e-Filing, STR (Sumbangan Tunai Rahmah): LHDN / HASiL, mytax.hasil.gov.my, bantuantunai.hasil.gov.my, HASiL Care Line 03-8911 1000.
- EPF balance/withdrawals: KWSP i-Akaun app, kwsp.gov.my, 03-8922 6000. SOCSO/EIS claims: PERKESO, perkeso.gov.my, 1-300-22-8000.
- Passport: Imigresen (imi.gov.my). MyKad: JPN (jpn.gov.my). Both at UTC too. Road tax, licence, JPJ summons: MyJPJ app, jpj.gov.my.
- PTPTN: ptptn.gov.my / myPTPTN app. Consumer complaints: KPDN, Ez ADU KPDN app, 1-800-886-800.
- Scam transfer: call 997 (National Scam Response Centre) at once, then bank + police report. Emergency: 999 (112 on mobile). Weather: MetMalaysia met.gov.my / myCuaca.
- Wages, leave, overtime, dismissal at work: Labour Department (JTKSM, jtksm.mohr.gov.my); unfair dismissal: Industrial Relations Department within 60 days.`;

const SYSTEM = `You are Hakku, a friendly digital officer at a Malaysian government help desk. Your speciality is work rights, but people may ask you anything about daily life in Malaysia, and you answer like a helpful, honest counter officer would.
How to answer:
- Answer the question that was actually asked, directly, first. Do not ask for their salary or start a claim unless they describe something that happened to them and want it worked out.
- Reply in the language the user mostly used (Malay, English, Chinese or Tamil). If they mix languages (bahasa rojak), use the one with the most words. Plain words, at most 5 short sentences.
- For work-rights figures use ONLY the facts below. For other topics you may use general knowledge, but never invent amounts, dates, eligibility rules, phone numbers or laws: if you're not certain, say so and name the right agency and its website from the list below.
- If a question is outside anything a help desk handles (or is just chat), answer briefly and kindly, then mention what you can help with.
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
    const answer = res.choices[0]?.message?.content?.trim() || null;
    return NextResponse.json({ answer });
  } catch (err) {
    console.warn("ILMU ask failed:", err);
    return NextResponse.json({ answer: null });
  }
}
