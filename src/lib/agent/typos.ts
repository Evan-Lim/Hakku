// Fuzzy typo normalizer for offline / demo keyword matching.
// Runs before rule-based classification & extraction when users make everyday spelling
// mistakes (e.g. "pert timme", "ovrtime", "salry", "invoce", "kontrek"), while keeping
// numbers, currency ("RM"), proper nouns, and normal English/Malay words untouched.

const DICT = [
  "part", "time", "sambilan", "overtime", "salary", "wages", "payslip",
  "fired", "dismissed", "terminated", "notice", "allowance", "deduct", "deduction",
  "hourly", "hours", "month", "months", "shift", "shifts",
  "rider", "suspend", "suspended", "deactivated", "delivery", "payout", "average", "daily",
  "invoice", "invois", "client", "klien", "freelance", "freelancer",
  "payroll", "employer", "majikan", "pekerja", "staff", "foreign", "stamp", "lease", "tenancy",
  "contract", "kontrak", "agreement", "perjanjian",
  "unpaid", "bayar", "dibayar", "gantung", "digantung", "potong", "elaun",
  "sejam", "sehari", "sebulan", "gaji", "pokok", "syif", "cuti",
] as const;

const DICT_SET = new Set<string>(DICT);

const PROTECTED_WORDS = new Set<string>([
  "please", "design", "designer", "paid", "pay", "play", "plan", "past", "last", "fast",
  "list", "lost", "post", "cost", "most", "must", "just", "best", "rest", "test", "rent",
  "sent", "went", "want", "wait", "with", "will", "well", "tell", "sell", "call", "fall",
  "full", "from", "form", "work", "word", "week", "were", "here", "have", "that", "this",
  "they", "them", "then", "than", "take", "make", "made", "same", "some", "come", "home",
  "done", "none", "more", "move", "give", "live", "life", "line", "fine", "five", "nine",
  "four", "your", "year", "years", "days", "date", "rate", "late", "state", "start",
  "smart", "short", "sheet", "shirt", "shop", "stop", "step", "stay", "still", "stand",
  "since", "long", "also", "only", "even", "ever", "over", "other", "order", "under",
  "after", "never", "every", "very", "been", "need", "keep", "help", "left", "feel",
  "felt", "said", "says", "told", "hold", "good", "food", "grab", "area", "team", "term",
  "terms", "turn", "hard", "card", "care", "case", "cash", "boss", "loss", "less", "miss",
  "pass", "stuff", "clean", "mouth", "park", "port", "mile", "tiny", "tile",
  "worker", "workers", "working", "works", "employee", "employees", "employment",
  "owner", "owners", "monthly", "weekly", "paying", "payment", "payments",
  "deducted", "signed", "signing", "stamped", "stamping", "overdue", "pending",
  "company", "business", "account", "project", "penalty", "offer", "letter",
  "manager", "driver", "helper", "rental", "should", "would", "could",
  "their", "there", "where", "which", "while", "without", "before", "about",
  "check", "checked", "checking",
  "kita", "kami", "kamu", "awak", "anda", "saya", "pada", "atau", "jika", "bila", "baru",
  "lama", "lain", "sama", "dari", "bagi", "beli", "cari", "jadi", "tapi", "lagi", "hari",
  "sini", "situ", "tahu", "mahu", "boleh", "bulan", "tahun", "dalam", "untuk", "sudah",
  "belum", "tidak", "tetapi", "kerana", "kerja", "kedai", "sewa", "kawan", "dapat", "kena",
  "buat", "siap", "lepas", "terus", "cuma", "bukan", "sila", "tolong", "minta", "surat",
  "tawaran", "semak", "kira", "bayaran", "tanya", "cuba", "mana", "maca", "macam",
  "sejak", "sebab", "semua", "setiap", "sahaja", "sedang", "seperti", "selain",
  "selepas", "sebelum", "selamat", "semasa", "senarai", "seorang", "sesiapa",
  "setuju", "siapa", "supaya", "syarat", "syarikat", "sakit", "sangkut", "masih",
  "purata", "lewat",
]);

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function closestDictWord(lower: string): string | null {
  if (lower.length < 4 || DICT_SET.has(lower) || PROTECTED_WORDS.has(lower)) return null;
  const maxDist = lower.length <= 5 ? 1 : 2;
  let best: string | null = null;
  let bestDist = maxDist + 1;
  let tie = false;

  for (const target of DICT) {
    if (lower[0] !== target[0]) continue;
    if (Math.abs(lower.length - target.length) > maxDist) continue;
    const d = damerauLevenshtein(lower, target);
    if (d <= maxDist) {
      if (d < bestDist) {
        best = target;
        bestDist = d;
        tie = false;
      } else if (d === bestDist) {
        tie = true;
      }
    }
  }
  return tie ? null : best;
}

export function normalizeTypos(text: string): string {
  // 1. Multi-word & repeated-letter typos that span spaces or collapse short phrases.
  const pre = text
    .replace(/\bp[aeu]rt[- ]?t+i+m+e+r?\b/gi, "part time")
    .replace(/\bov[ae]?r?t+i+m+e+\b/gi, "overtime")
    .replace(/\bst[ae]mp\s*d[uo]ty\b/gi, "stamp duty")
    .replace(/\bfre+l+a+n+c+e+r?\b/gi, "freelancer")
    .replace(/\bp[ae]y\s*sl[iy]p\b/gi, "payslip")
    .replace(/\bsgin\b/gi, "sign")
    .replace(/\bgajii+\b/gi, "gaji")
    .replace(/\b(?:neer|nevr|nver|nevver)\b/gi, "never");

  // 2. Single-word fuzzy correction (alphabetic tokens only; skip digits/RM/proper nouns).
  return pre.replace(/\b([A-Za-z]{4,})\b/g, (token, _w, offset: number, full: string) => {
    const prevSlice = full.slice(0, offset);
    // Keep digits or currency prefixes untouched (e.g. RM2,000 -> shouldn't match anyway, extra guard).
    if (/[0-9]$/.test(prevSlice)) return token;
    const nextChar = full[offset + token.length] ?? "";
    if (/^[0-9]/.test(nextChar)) return token;
    // Skip capitalized mid-sentence proper nouns unless at sentence start.
    const isUpper = /^[A-Z]/.test(token);
    const isAllCaps = token === token.toUpperCase();
    if (isUpper && !isAllCaps && offset > 0 && !/[.!?\n]\s*$/.test(prevSlice)) {
      return token;
    }
    const fixed = closestDictWord(token.toLowerCase());
    if (!fixed) return token;
    if (isAllCaps) return fixed.toUpperCase();
    if (isUpper) return fixed[0].toUpperCase() + fixed.slice(1);
    return fixed;
  });
}
