// Contract check pipeline: contract text → facts → rule check → what to ask HR → (if already
// signed and it is happening) a formal BM report for JTKSM. Pure; runs on the server or in the browser.

import { checkContract, extractContractFacts, type ContractCheck, type ContractFacts, type ContractFinding } from "@/lib/engines/contractEngine";
import { normalizeTypos } from "./typos";
import type { FormalBmReport } from "./types";

export interface ContractRequest {
  mode?: "demo" | "live";
  /** Contract text the user pasted, or the sample. */
  text?: string;
  /** A photo of the contract as a data URL (live mode reads it with ILMU vision). */
  imageBase64?: string;
  /** Pages of a scanned PDF as image data URLs (live mode reads each with ILMU vision). */
  images?: string[];
}

export interface ContractResponse extends ContractCheck {
  executionMode: "demo" | "live";
  modelUsed: string;
  fallbackNotice?: string;
  /** True when a photo was sent but could not be read (demo/static): ask for the text instead. */
  needsText?: boolean;
  facts: ContractFacts;
  /** The text Hakku read, so the user can see what was checked. */
  sourceText: string;
  hrMessage: { en: string; ms: string };
  /** For when the contract is signed and the employer is already doing what it says. */
  report: FormalBmReport | null;
  disclaimerEn: string;
  disclaimerMs: string;
}

export const CONTRACT_DISCLAIMER = {
  en: "Hakku checks your contract against the basic legal minimums. It is guidance, not legal advice, and it never tells you a contract is \"safe\". You decide whether to sign.",
  ms: "Hakku menyemak kontrak anda berdasarkan syarat minimum undang-undang. Ini panduan, bukan nasihat undang-undang, dan Hakku tidak pernah menyatakan kontrak itu \"selamat\". Anda yang memutuskan sama ada mahu menandatangani.",
};

/** A short sample contract with common problems, for the demo. All names are made up. */
export const SAMPLE_CONTRACT = `LETTER OF APPOINTMENT

Company: Kedai Contoh Sdn. Bhd. (sample)
Position: Sales Assistant (full-time)

1. Remuneration. Your basic monthly salary is RM1,500.00. Salary will be paid on or before the 10th of the following month. Your salary is inclusive of overtime and you shall not be entitled to any overtime claims.
2. Working hours. Monday to Saturday, 9.00 a.m. to 7.00 p.m., with a 1 hour lunch break.
3. Probation. You will be on probation for six (6) months.
4. Leave. You are entitled to 6 days of annual leave and 10 days of sick leave per year.
5. Deductions. RM20 will be deducted from your salary for each late arrival, and the cost of any damage or loss caused by you will be deducted from your wages.
6. Termination. You must give one (1) month notice to resign. The Company may terminate your employment by giving one (1) week notice.
7. You shall not work for any competitor or similar business within twelve (12) months after termination.
8. The Company will contribute to EPF and SOCSO as required by law.`;

const ask = (xs: ContractFinding[], lang: "en" | "ms") => xs.filter((x) => x.level !== "ok" && (lang === "en" ? x.askEn : x.askMs)).map((x, i) => `${i + 1}. ${lang === "en" ? x.askEn : x.askMs}`);

export function buildHrMessage(findings: ContractFinding[]): { en: string; ms: string } {
  const en = ask(findings, "en");
  const ms = ask(findings, "ms");
  return {
    en: en.length
      ? `Hi, thank you for the offer. Before I sign, could I check a few points in the contract?\n\n${en.join("\n")}\n\nThank you, and I look forward to joining the team.`
      : "Hi, thank you for the offer. I've read the contract and I'm happy to proceed. Could you share a signed copy for my records?",
    ms: ms.length
      ? `Salam sejahtera, terima kasih atas tawaran ini. Sebelum saya menandatangani, bolehkah saya mendapatkan penjelasan tentang beberapa perkara dalam kontrak?\n\n${ms.join("\n")}\n\nTerima kasih, saya tidak sabar untuk menyertai pasukan.`
      : "Salam sejahtera, terima kasih atas tawaran ini. Saya telah membaca kontrak dan bersedia untuk meneruskan. Bolehkah saya mendapatkan salinan yang ditandatangani untuk simpanan saya?",
  };
}

const CITE_MS: [RegExp, string][] = [
  [/Employment Act 1955/g, "Akta Kerja 1955"],
  [/Contracts Act 1950/g, "Akta Kontrak 1950"],
  [/Minimum Wages Order/g, "Perintah Gaji Minimum"],
  [/First Schedule/g, "Jadual Pertama"],
  [/EPF Act 1991/g, "Akta KWSP 1991"],
  [/SOCSO Act 1969/g, "Akta Keselamatan Sosial Pekerja 1969"],
  [/ & /g, " dan "],
];
export const citationMs = (c: string) => CITE_MS.reduce((s, [re, ms]) => s.replace(re, ms), c);

/** Formal BM complaint for JTKSM, only from the "risk" findings (terms below the law). */
export function buildContractReport(findings: ContractFinding[]): FormalBmReport | null {
  const risks = findings.filter((x) => x.level === "risk");
  if (!risks.length) return null;
  const items = risks.map((x, i) => `${i + 1}. ${x.titleMs}. ${x.explainMs}${x.citation ? ` (${citationMs(x.citation)})` : ""}`).join("\n");
  return {
    perkara: "Aduan: terma kontrak pekerjaan yang bercanggah dengan Akta Kerja 1955",
    body:
      `Tuan/Puan,\n\nSaya, [nama penuh], No. K/P [nombor kad pengenalan], bekerja sebagai [jawatan] di [nama syarikat], [alamat tempat kerja], sejak [tarikh mula bekerja].\n\n` +
      `Kontrak pekerjaan saya mengandungi terma berikut yang pada pendapat saya bercanggah dengan syarat minimum undang-undang, dan terma ini sedang dilaksanakan oleh majikan:\n\n${items}\n\n` +
      `Saya memohon pihak Tuan/Puan menyiasat perkara ini dan mengambil tindakan sewajarnya. Saya bersedia memberikan maklumat lanjut dan dokumen sokongan.\n\nSekian, terima kasih.\n\nYang benar,\n[nama penuh]\n[nombor telefon]`,
    lampiran: ["Salinan kontrak / surat tawaran pekerjaan", "Slip gaji terkini", "Rekod kehadiran atau mesej berkaitan (jika ada)"],
    amountsUsedRm: [],
    categoryMs: "Terma dan syarat perkhidmatan",
  };
}

export function runContractCheck(text: string, extraFacts: ContractFacts = {}, meta: Partial<Pick<ContractResponse, "executionMode" | "modelUsed" | "fallbackNotice">> = {}): ContractResponse {
  // Facts the AI found (already guarded) win; the rule-based reader fills the rest.
  const facts: ContractFacts = { ...extractContractFacts(text), ...extraFacts };
  const check = checkContract(facts);
  return {
    executionMode: meta.executionMode ?? "demo",
    modelUsed: meta.modelUsed ?? "hakku-contract-rules",
    fallbackNotice: meta.fallbackNotice,
    ...check,
    facts,
    sourceText: text.slice(0, 6000),
    hrMessage: buildHrMessage(check.findings),
    report: buildContractReport(check.findings),
    disclaimerEn: CONTRACT_DISCLAIMER.en,
    disclaimerMs: CONTRACT_DISCLAIMER.ms,
  };
}

export function needsTextResponse(meta: Partial<Pick<ContractResponse, "executionMode" | "modelUsed" | "fallbackNotice">> = {}): ContractResponse {
  return { ...runContractCheck(""), ...meta, needsText: true, findings: [], counts: { risk: 0, ask: 0, ok: 0 }, verdict: "ask", report: null };
}

/** Does this message talk about a contract / offer letter (any of our languages)? */
export function isContractQuestion(rawText: string): boolean {
  const text = normalizeTypos(rawText);
  if (text.length > 600) return true;
  const asksStampOrInvoice = /(invoice|invois|overdue|net\s*\d+|stamp\s*duty|duti\s*setem|e-duti\s*setem|印花税|\bstamp\b.{0,28}\b(?:contract|kontrak|lease|tenancy|sewa)\b|\bsetem\b.{0,28}\b(?:kontrak|sewa)\b)/i.test(text);
  const explicitContractCheck = /(check\s+(?:this|my|the|our|a)?\s*contract|contract\s+check|contract.{0,12}\bok\b|before.{0,15}sign|about to sign|semak\s+kontrak|tandatangan\s+kontrak|签合约|签合同)/i.test(text);
  if (asksStampOrInvoice && !explicitContractCheck) return false;
  return /\b(?:contract|agreement|offer letter|appointment letter|sign(?:ed|ing)?|kontrak|perjanjian|surat tawaran|surat lantikan|tandatangan)\b|合约|合同|签约|签名|签字|ஒப்பந்த/i.test(text);
}
