// Reads ILMU's JSON decision for a chat message, defensively: anything malformed becomes null, so the
// desk falls back to its own rules instead of acting on a guess.

export type ChatDecision =
  | { action: "answer"; value: string }
  | { action: "reply"; reply: string; dropCase: boolean }
  | { action: "case" }
  | { action: "contract" };

export function parseDecision(raw: string, pending: { kind: string; options?: string[] } | null): ChatDecision | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const action = String(j.action ?? "").toLowerCase();
  if (action === "answer") {
    if (!pending) return null;
    const v = j.value;
    if (v === undefined || v === null || String(v).trim() === "") return null;
    if (pending.kind === "number") {
      if (typeof v !== "number" && !/\d/.test(String(v))) return null;
      const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(n) || n < 0) return null;
      return { action: "answer", value: String(n) };
    }
    return { action: "answer", value: String(v).trim().slice(0, 200) };
  }
  if (action === "reply") {
    const reply = typeof j.reply === "string" ? j.reply.trim() : "";
    if (!reply) return null;
    return { action: "reply", reply: reply.slice(0, 1500), dropCase: j.dropCase === true };
  }
  if (action === "case") return { action: "case" };
  if (action === "contract") return { action: "contract" };
  return null;
}
