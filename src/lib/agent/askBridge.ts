"use client";

// Client call for /api/ask. On the static Netlify site (no API routes) it returns null,
// and the desk uses its built-in answers instead.

import type { ChatDecision } from "./chatDecision";

const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";

export async function askHakku(req: { question: string; lang?: "en" | "ms" | "zh" | "ta"; mode?: "demo" | "live"; contractText?: string; history?: { role: "user" | "assistant"; content: string }[] }): Promise<string | null> {
  if (IS_STATIC_EXPORT || req.mode === "demo") return null;
  try {
    const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
    if (!res.ok) return null;
    const data = (await res.json()) as { answer?: string | null };
    return data.answer?.trim() || null;
  } catch {
    return null;
  }
}

/** Live ILMU decides what a chat message is (answer / reply / case / contract). Null = use the rules. */
export async function chatHakku(req: {
  text: string;
  lang?: "en" | "ms" | "zh" | "ta";
  mode?: "demo" | "live";
  history?: { role: "user" | "assistant"; content: string }[];
  pending?: { key: string; text: string; kind: string; options?: string[] } | null;
  caseSummary?: string;
  knownKeys?: string[];
  contractText?: string;
}): Promise<ChatDecision | null> {
  if (IS_STATIC_EXPORT || req.mode !== "live") return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req), signal: ctrl.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { decision?: ChatDecision | null };
    return data.decision ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
