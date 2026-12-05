"use client";

// Client call for /api/ask. On the static Netlify site (no API routes) it returns null,
// and the desk uses its built-in answers instead.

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
