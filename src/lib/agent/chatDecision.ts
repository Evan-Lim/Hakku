// Reads ILMU's JSON decision for a chat message, defensively: anything malformed becomes null, so the
// desk falls back to its own rules instead of acting on a guess.

export type ChatDecision =
  | { action: "answer"; value: string }
  | { action: "correct"; key: string; value: string }
  | { action: "reply"; reply: string; dropCase: boolean }
  | { action: "case" }
  | { action: "contract" };

/**
 * Models often put real line breaks inside JSON strings or leave a trailing comma, which JSON.parse
 * rejects. Escape control characters inside strings and drop trailing commas, then parse.
 */
function looseJson(src: string): Record<string, unknown> | null {
  try {
    return JSON.parse(src) as Record<string, unknown>;
  } catch {
    /* tidy below */
  }
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (c === "\\") {
        out += c + (src[i + 1] ?? "");
        i++;
        continue;
      }
      if (c === '"') inStr = false;
      out += c === "\n" ? "\\n" : c === "\r" ? "" : c === "\t" ? " " : c;
    } else {
      if (c === '"') inStr = true;
      out += c;
    }
  }
  try {
    return JSON.parse(out.replace(/,\s*([}\]])/g, "$1")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function parseDecision(raw: string, pending: { kind: string; options?: string[] } | null, knownKeys: string[] = []): ChatDecision | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  const j = looseJson(raw.slice(start, end + 1));
  if (!j) return null;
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
  if (action === "correct") {
    // Only facts the case already has, and only plain numbers: a correction never invents a field.
    const key = String(j.key ?? "");
    const v = j.value;
    if (!knownKeys.includes(key) || v === undefined || v === null || (typeof v !== "number" && !/\d/.test(String(v)))) return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(n) || n < 0) return null;
    return { action: "correct", key, value: String(n) };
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

/**
 * "每天加班两个小时，做了一个月" gives a daily figure but no number of days. ILMU tends to assume
 * (e.g. 22 days); amounts must never rest on a guess, so Hakku asks for the days instead.
 */
const DAILY = /(每天|每日|天天|一天(?=\s*(?:加班|做|工作|都|大概|\d|[一二三四五六七八九十两]))|a day|per day|each day|every day|daily|sehari|setiap hari|tiap hari|satu hari)/gi;
const DAY_COUNT = /(\d+|[一二三四五六七八九十两百]+)\s*(?:个)?\s*(?:天|日|工作日|days?|hari)/i;
export function needsDayCount(text: string): boolean {
  if (!DAILY.test(text)) return false;
  DAILY.lastIndex = 0;
  return !DAY_COUNT.test(text.replace(DAILY, " "));
}
export const ASK_DAYS = {
  en: "About how many days did you do that? Tell me the number of days and I'll add up the hours.",
  ms: "Lebih kurang berapa hari anda buat begitu? Beritahu bilangan hari, saya kira jumlah jamnya.",
  zh: "你大概这样做了几天？告诉我天数，我帮你算总时数。",
  ta: "எத்தனை நாட்கள் அப்படி வேலை செய்தீர்கள்? நாட்களின் எண்ணிக்கையைச் சொல்லுங்கள், மொத்த மணிநேரத்தைக் கணக்கிடுகிறேன்.",
} as const;

/**
 * Phone numbers are the one thing a help desk must never get wrong. Keep only numbers from the
 * verified fact sheet; a sentence with any other number is dropped (or the number replaced).
 */
const PHONE = /(?:\+?6?0\d{1,2}[- ]?\d{3,4}[- ]?\d{3,4}|1-?[38]00-?\d{2}-?\d{3,4}|\b(?:999|997|112)\b)/g;
const digitsOf = (x: string) => x.replace(/\D/g, "");
export function keepVerifiedPhones(reply: string, verifiedText: string): string {
  const ok = new Set((verifiedText.match(PHONE) ?? []).map(digitsOf));
  const bad = (sentence: string) => (sentence.match(PHONE) ?? []).some((n) => !ok.has(digitsOf(n)));
  if (!bad(reply)) return reply;
  const parts = reply.match(/[^.。!！?？]+[.。!！?？]?/g) ?? [reply];
  const kept = parts.filter((p) => !bad(p));
  if (kept.length && kept.join("").trim().length > 0) return kept.join("").trim();
  return reply.replace(PHONE, (n) => (ok.has(digitsOf(n)) ? n : "")).replace(/\s{2,}/g, " ").trim();
}
