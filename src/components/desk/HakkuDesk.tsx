"use client";

// Hakku desk (v6 design): one helper you can ask anything about your job.
// - "Is this contract OK?" → read the contract (ILMU vision) → check each term with the rule engine
//   → questions for HR → if already signed and happening, a formal BM report for JTKSM.
// - "My boss didn't pay me" → the one-prompt agent (engines calculate) → formal BM report.
// The user always checks and presses send. Hakku is not a government agency.

import "./desk.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useHakku } from "@/lib/store/HakkuContext";
import { callContractCheck, callHakkuAgent } from "@/lib/agent/agentBridge";
import { isPdf, readPdf } from "@/lib/pdf/readPdf";
import { isContractQuestion, SAMPLE_CONTRACT, type ContractResponse } from "@/lib/agent/contract";
import { detectTalkLang, type TalkLang } from "@/lib/agent/language";
import { classifyCase } from "@/lib/agent/understand";
import { buildGmailComposeUrl, buildJtksmReportPack, isValidEmail, saveReportPack } from "@/lib/agent/handoff";
import { createTrackedCase, daysUntilFollowUp, loadCases, nextStepIfNoReply, saveCases, sortCases, updateStatus, type TrackChannel, type TrackedCase } from "@/lib/agent/tracker";
import type { AgentCaseType, AgentQuestion, AgentRequest, AgentResponse } from "@/lib/agent/types";
import { callIlmuAsr, callIlmuStatus, callIlmuTts } from "@/lib/ilmu/browserBridge";
import { createRecognizer, speak, speechLangFor, stopSpeaking } from "@/components/agent/speech";
import { SCENE_SVG } from "./scene";

type Lc = "en" | "ms";
type Stage = "listen" | "ask" | "read" | "law" | "calc" | "write" | "confirm";
type Mode = null | "contract" | "complaint";
type Cap = { w: "h" | "u"; text: string; audio?: string };
type Chip = { label: string; act?: "upload" | "sample" | "paste" | "signed" | "new" | "contract"; value?: string };
type Doc = { id: number; name: string; size: number; kind: "contract" | "payslip" | "other"; url: string | null; file?: File; textContent?: string };
type Pending = { kind: "gmail" | "copy" | "portal" | "lapor"; target: "hr" | "report" | "complaint" } | null;
type SpeechLang = "auto" | "ms" | "en" | "zh" | "ta";

const RATES = [0.75, 1, 1.25, 1.5];
const STAGES: Stage[] = ["listen", "ask", "read", "law", "calc", "write", "confirm"];
const SPEECH: [SpeechLang, string, string][] = [["ms", "BM", "ms-MY"], ["en", "EN", "en-MY"], ["zh", "中文", "zh-CN"], ["ta", "தமிழ்", "ta-IN"]];
const rm = (n: number) => "RM" + n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Enough to act on: 3+ Chinese characters, or 2+ words. A single "我" or "hello" is not. */
const isMeaningful = (text: string) => {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length;
  const words = text.split(/\s+/).filter((w) => /[A-Za-z0-9\u0B80-\u0BFF]/.test(w)).length;
  return cjk >= 3 || words >= 2;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

const T = {
  en: {
    steps: "Steps", tag: "Your work rights helper", voice: "Voice reply", report: "Report",
    sideH: "Case steps", casesH: "My cases", sideHint: "What Hakku is doing now.", newc: "New case", send: "Send",
    ph: "Ask Hakku anything about your job…", you: "You", sign: "not a government agency", b3: "Please check", askQ: "Quick question…", writeH: "COMPLAINT DRAFT",
    st: { listen: "Listen", ask: "Ask", read: "Read document", law: "Check the law", calc: "Calculate", write: "Write it up", confirm: "Your check" } as Record<Stage, string>,
    pill: { listen: "Listening", ask: "Waiting for you", read: "Reading your document", law: "Checking the law", calc: "Calculating", write: "Writing", confirm: "Waiting for your check" } as Record<Stage, string>,
    greet: "Hi, I'm Hakku. Ask me anything about your job: a contract you're about to sign, your pay, overtime or leave. Talk or type, in any language.",
    contractAsk: "Sure, let's check it before you sign. Send me a photo of the contract, or paste its text.",
    reading: "Let me read your contract.",
    needText: "I couldn't read that photo here. Please paste the contract text, or try the sample contract.",
    checking: "Now I'm checking each term against the Employment Act 1955.",
    vRisk: (r: number, a: number) => `I found ${plural(r, "term")} below the legal minimum${a ? `, and ${a} more to ask about` : ""}. I'd ask HR before you sign. I've written the questions for you on the right.`,
    vAsk: (a: number) => `Nothing is below the legal minimum, but ${plural(a, "point")} ${a === 1 ? "is" : "are"} worth asking about before you sign. Your questions for HR are on the right.`,
    vOk: "The basics are in line with the law. I can't promise every clause is fair, so read it once more before you sign.",
    looking: "Let me look into that.",
    lawCheck: "Checking the Employment Act and the rules for your case.",
    owed: (n: number, c: number) => `By my count you're owed ${rm(n)} now${c > 0 ? `, and ${rm(c)} more may be owed later` : ""}.`,
    noMoney: "I didn't find money owed from what you told me, but I've written down what to do next.",
    noMatch: "I can't work out a claim from that yet. If it's about a contract, tap \"Check my contract\". If it's about pay, tell me your basic salary and what wasn't paid, for example \"20 hours of overtime, not paid\".",
    checkContract: "Check my contract", replay: "Hear again", editMine: "Edit", showAll: "Show all", heardFull: "What Hakku heard", playMine: "Play my recording", speed: "Voice speed",
    reportReady: "Your report is on the right. Check every line, then choose how to send it. You always press send yourself.",
    pasteNudge: "Paste the contract text here, or upload a photo of it.",
    chips0: ["HR wants me to sign a contract. Is it OK?", "HR叫我签合约，这个ok吗？", "I worked 20 hours overtime last month but OT was not paid. My basic salary is RM2,000."],
    upload: "Upload a photo of my contract", sample: "Try a sample contract", paste: "Paste the text", signedChip: "I already signed, and they're doing this", newChip: "Start a new case",
    tabEv: "Documents", tabRep: "Report",
    dropH: "Drop your contract or payslip (PDF or photo)", dropS: "or tap to choose (PDF, JPG or PNG).",
    pasteH: "Or paste the contract text", pasteBtn: "Check this text",
    kinds: { contract: "Contract or offer letter", payslip: "Payslip", other: "Other document" },
    readThis: "Check this contract", pdfNote: "I couldn't read this PDF. Take a photo of each page, or paste the text.", pdfLocked: "This PDF has a password. Open it, save a copy without the password, or paste the text.",
    tooBig: (n: string) => `${n} is over 10 MB, so it was skipped.`,
    verdict: { risk: "Don't sign yet", ask: "Ask HR first", ok: "No problems found in the basics" },
    verdictSub: { risk: "Some terms are below the legal minimum.", ask: "Some points are unclear or unusual.", ok: "Hakku checked the legal minimums only." },
    lv: { risk: "Below the law", ask: "Ask about this", ok: "OK" },
    askHrH: "Your message to HR", copy: "Copy (for WhatsApp)", to: "To", toPh: "hr@company.com", gmail: "Open in Gmail", emailNeed: "Type an email address to open Gmail.",
    signedH: "Already signed, and the company is doing this?", signedSub: "Hakku wrote a formal report for the Labour Department (JTKSM). Fill in the [brackets], check it, then send it yourself.",
    noReport: "Nothing here is below the legal minimum, so there's nothing to report.",
    wfw: "Copy and open Working for Workers (JTKSM)", lapor: "Prepare the JTKSM report",
    owedNow: "Owed now", later: "Possible later, not in the total", total: "Total owed now", how: "How we worked it out",
    mTitle: "Check before sending", mCheck: "I have checked that the details are correct", cancel: "Cancel", go: "Continue",
    mText: { gmail: "This opens a Gmail draft. Nothing is sent until you press Send in Gmail.", copy: "This copies the text so you can paste it into WhatsApp.", portal: "This copies your report and opens the JTKSM Working for Workers portal. You log in and submit it yourself.", lapor: "This opens the JTKSM report page with your case filled in." },
    sent: "Done. I've saved this case to My cases and I'll show you when to follow up.",
    copied: "Copied. Paste it into WhatsApp or the form.",
    noCases: "No cases yet. They appear here after you send something.",
    due: (n: number) => (n > 1 ? `Follow up in ${n} days` : n === 1 ? "Follow up tomorrow" : n === 0 ? "Follow up today" : `Follow-up ${-n} day${n === -1 ? "" : "s"} late`),
    paid: "Sorted", noReply: "No reply yet", resolved: "Resolved", next: "Next step", open: "Open",
    micNo: "I can't use the microphone here, so please type.", speakIn: "Speak in",
    micDenied: "Microphone access is blocked. Please allow mic permission in your browser.",
    micSwitched: "ILMU voice is unavailable right now — switched to browser voice. Tap the mic again to speak.",
    addedDoc: (n: string) => `${n} added to Documents.`,
    autoLang: "Auto: BM · EN · 中文",
    recHint: "I'm listening. I'll send it when you stop talking, or tap the mic to finish.",
    transcribing: "Writing down what you said…",
    noSpeech: "I didn't hear anything. Check your mic and try again.",
    tooShort: (x: string) => `I only heard "${x}". Please say a bit more, or type it.`,
    tellMore: "Tell me a bit more: what happened at work, or what should I check for you?",
    edit: "You can edit the text before sending.", disclaimer: "Guidance, not legal advice. Hakku is not a government agency.",
    sampleNote: "Sample contract with made-up names.", checked: "What Hakku read",
  },
  ms: {
    steps: "Langkah", tag: "Pembantu hak pekerja anda", voice: "Balasan suara", report: "Laporan",
    sideH: "Langkah kes", casesH: "Kes saya", sideHint: "Apa yang Hakku sedang buat.", newc: "Kes baharu", send: "Hantar",
    ph: "Tanya Hakku apa sahaja tentang kerja anda…", you: "Anda", sign: "bukan agensi kerajaan", b3: "Sila semak", askQ: "Soalan ringkas…", writeH: "LAPORAN ADUAN",
    st: { listen: "Dengar", ask: "Tanya", read: "Baca dokumen", law: "Semak undang-undang", calc: "Kira", write: "Tulis", confirm: "Semakan anda" } as Record<Stage, string>,
    pill: { listen: "Sedang mendengar", ask: "Menunggu anda", read: "Membaca dokumen anda", law: "Menyemak undang-undang", calc: "Mengira", write: "Menulis", confirm: "Menunggu semakan anda" } as Record<Stage, string>,
    greet: "Hai, saya Hakku. Tanya apa sahaja tentang kerja anda: kontrak yang hendak ditandatangani, gaji, kerja lebih masa atau cuti. Bercakap atau taip, dalam apa-apa bahasa.",
    contractAsk: "Baik, mari semak sebelum anda tandatangan. Hantar gambar kontrak, atau tampal teksnya.",
    reading: "Biar saya baca kontrak anda.",
    needText: "Saya tidak dapat membaca gambar itu di sini. Sila tampal teks kontrak, atau cuba kontrak contoh.",
    checking: "Sekarang saya semak setiap terma dengan Akta Kerja 1955.",
    vRisk: (r: number, a: number) => `Saya jumpa ${r} terma di bawah syarat minimum undang-undang${a ? `, dan ${a} lagi yang patut ditanya` : ""}. Saya cadangkan anda bertanya HR sebelum menandatangani. Soalan untuk HR ada di sebelah kanan.`,
    vAsk: (a: number) => `Tiada terma di bawah syarat minimum, tetapi ${a} perkara patut ditanya sebelum anda tandatangan. Soalan untuk HR ada di sebelah kanan.`,
    vOk: "Perkara asas selaras dengan undang-undang. Saya tidak boleh menjamin setiap klausa adil, jadi baca sekali lagi sebelum tandatangan.",
    looking: "Biar saya semak.",
    lawCheck: "Menyemak Akta Kerja dan peraturan untuk kes anda.",
    owed: (n: number, c: number) => `Mengikut kiraan saya, anda patut menerima ${rm(n)} sekarang${c > 0 ? `, dan ${rm(c)} lagi mungkin perlu dibayar kemudian` : ""}.`,
    noMoney: "Saya tidak jumpa wang yang tertunggak daripada maklumat anda, tetapi saya sudah tulis langkah seterusnya.",
    noMatch: "Saya belum dapat mengira tuntutan daripada maklumat itu. Jika ini tentang kontrak, tekan \"Semak kontrak saya\". Jika tentang gaji, beritahu gaji pokok anda dan apa yang tidak dibayar, contohnya \"kerja lebih masa 20 jam, tidak dibayar\".",
    checkContract: "Semak kontrak saya", replay: "Dengar lagi", editMine: "Ubah", showAll: "Lihat semua", heardFull: "Apa yang Hakku dengar", playMine: "Main rakaman saya", speed: "Kelajuan suara",
    reportReady: "Laporan anda ada di sebelah kanan. Semak setiap baris, kemudian pilih cara menghantar. Anda sendiri yang tekan hantar.",
    pasteNudge: "Tampal teks kontrak di sini, atau muat naik gambarnya.",
    chips0: ["HR suruh saya tandatangan kontrak. Okey ke?", "HR叫我签合约，这个ok吗？", "Saya kerja lebih masa 20 jam bulan lepas tapi tak dibayar. Gaji pokok saya RM2,000."],
    upload: "Muat naik gambar kontrak saya", sample: "Cuba kontrak contoh", paste: "Tampal teks", signedChip: "Saya sudah tandatangan, dan syarikat buat begini", newChip: "Mula kes baharu",
    tabEv: "Dokumen", tabRep: "Laporan",
    dropH: "Letak kontrak atau slip gaji di sini (PDF atau gambar)", dropS: "atau tekan untuk memilih (PDF, JPG atau PNG).",
    pasteH: "Atau tampal teks kontrak", pasteBtn: "Semak teks ini",
    kinds: { contract: "Kontrak atau surat tawaran", payslip: "Slip gaji", other: "Dokumen lain" },
    readThis: "Semak kontrak ini", pdfNote: "Saya tidak dapat membaca PDF ini. Ambil gambar setiap muka surat, atau tampal teksnya.", pdfLocked: "PDF ini ada kata laluan. Buka dan simpan salinan tanpa kata laluan, atau tampal teksnya.",
    tooBig: (n: string) => `${n} melebihi 10 MB, jadi ia tidak dimuat naik.`,
    verdict: { risk: "Jangan tandatangan dulu", ask: "Tanya HR dahulu", ok: "Tiada masalah pada perkara asas" },
    verdictSub: { risk: "Ada terma di bawah syarat minimum undang-undang.", ask: "Ada perkara yang tidak jelas atau luar biasa.", ok: "Hakku hanya menyemak syarat minimum undang-undang." },
    lv: { risk: "Bawah undang-undang", ask: "Tanya tentang ini", ok: "OK" },
    askHrH: "Mesej anda kepada HR", copy: "Salin (untuk WhatsApp)", to: "Kepada", toPh: "hr@syarikat.com", gmail: "Buka dalam Gmail", emailNeed: "Taip alamat e-mel untuk membuka Gmail.",
    signedH: "Sudah tandatangan, dan syarikat buat begini?", signedSub: "Hakku telah menulis laporan rasmi untuk Jabatan Tenaga Kerja (JTKSM). Isi [kurungan], semak, kemudian hantar sendiri.",
    noReport: "Tiada terma di bawah syarat minimum, jadi tiada apa untuk dilaporkan.",
    wfw: "Salin dan buka Working for Workers (JTKSM)", lapor: "Sediakan laporan JTKSM",
    owedNow: "Patut dibayar sekarang", later: "Mungkin kemudian, tidak dalam jumlah", total: "Jumlah patut dibayar sekarang", how: "Cara kiraan",
    mTitle: "Semak sebelum hantar", mCheck: "Saya telah menyemak bahawa butiran adalah betul", cancel: "Batal", go: "Teruskan",
    mText: { gmail: "Ini membuka draf Gmail. Tiada apa dihantar sehingga anda tekan Hantar dalam Gmail.", copy: "Ini menyalin teks supaya anda boleh tampal dalam WhatsApp.", portal: "Ini menyalin laporan anda dan membuka portal Working for Workers JTKSM. Anda log masuk dan hantar sendiri.", lapor: "Ini membuka halaman laporan JTKSM dengan kes anda telah diisi." },
    sent: "Selesai. Saya simpan kes ini dalam Kes saya dan akan beritahu bila perlu susulan.",
    copied: "Disalin. Tampal dalam WhatsApp atau borang.",
    noCases: "Belum ada kes. Kes muncul di sini selepas anda menghantar sesuatu.",
    due: (n: number) => (n > 1 ? `Susulan dalam ${n} hari` : n === 1 ? "Susulan esok" : n === 0 ? "Susulan hari ini" : `Susulan lewat ${-n} hari`),
    paid: "Selesai", noReply: "Belum ada jawapan", resolved: "Selesai", next: "Langkah seterusnya", open: "Buka",
    micNo: "Mikrofon tidak boleh digunakan di sini, jadi sila taip.", speakIn: "Bercakap dalam",
    micDenied: "Akses mikrofon disekat. Sila benarkan kebenaran mikrofon dalam pelayar anda.",
    micSwitched: "Suara ILMU tidak dapat dihubungi — ditukar ke suara pelayar. Tekan mikrofon sekali lagi untuk bercakap.",
    addedDoc: (n: string) => `${n} ditambah ke Dokumen.`,
    autoLang: "Auto: BM · EN · 中文",
    recHint: "Saya sedang mendengar. Saya hantar bila anda berhenti bercakap, atau tekan mikrofon untuk selesai.",
    transcribing: "Sedang menulis apa yang anda cakap…",
    noSpeech: "Saya tidak dengar apa-apa. Semak mikrofon dan cuba lagi.",
    tooShort: (x: string) => `Saya hanya dengar "${x}". Sila cakap lebih sikit, atau taip.`,
    tellMore: "Ceritakan lebih sikit: apa yang berlaku di tempat kerja, atau apa yang patut saya semak?",
    edit: "Anda boleh ubah teks sebelum menghantar.", disclaimer: "Panduan, bukan nasihat undang-undang. Hakku bukan agensi kerajaan.",
    sampleNote: "Kontrak contoh dengan nama rekaan.", checked: "Teks yang dibaca Hakku",
  },
};

// What Hakku says out loud, in Chinese. Buttons and the report panel stay in the UI language
// (EN/BM); the formal report is always BM.
const sayZh = (btn: string) => ({
  contractAsk: "好，签之前我们先检查。把合约拍照传给我，或者把内容贴进来。",
  reading: "我先看看你的合约。",
  needText: "这张照片我在这里读不到。请把合约内容贴进来，或者试试示例合约。",
  checking: "现在我对照《1955年雇佣法》逐条检查。",
  vRisk: (r: number, a: number) => `我找到 ${r} 条低于法定最低标准${a ? `，另外 ${a} 条建议先问清楚` : ""}。建议签之前先问 HR，要问的问题我已经写在右边了。`,
  vAsk: (a: number) => `没有条款低于法定标准，但有 ${a} 点建议签之前先问清楚。要问 HR 的问题在右边。`,
  vOk: "基本条款都符合法律。我没办法保证每一条都公平，所以签之前请再读一遍。",
  lawCheck: "我在对照雇佣法和你这个情况的相关规定。",
  owed: (n: number, c: number) => `按我的计算，现在应该付你 ${rm(n)}${c > 0 ? `，之后可能还有 ${rm(c)}` : ""}。`,
  noMoney: "从你提供的资料，我没找到欠你的钱，不过下一步该怎么做我已经写好了。",
  reportReady: "报告在右边。请逐行检查，再选择怎么发送。发送一定是你自己按的。",
  pasteNudge: "请把合约内容贴在这里，或者上传合约照片。",
  noMatch: `我还算不出你的索赔。如果是合约的问题，请按「${btn}」。如果是薪水的问题，告诉我你的底薪和哪些没付，例如"加班20小时没有付钱"。`,
  tellMore: "多说一点吧：工作上发生了什么事，或者你想让我帮你检查什么？",
  signedSub: "我已经帮你写好给劳工局（JTKSM）的正式报告。请填好 [括号] 里的资料，检查后自己发送。",
  noReport: "没有条款低于法定标准，所以没有需要投诉的地方。",
  pdfNote: "这个 PDF 我读不到。请把每一页拍照，或者把内容贴进来。",
  pdfLocked: "这个 PDF 有密码。请打开后另存一份没有密码的，或者把内容贴进来。",
  sent: "好了，我把这个案件存到「我的案件」，到时候会提醒你跟进。",
});

const WFW_URL = "https://www.workforworkers.com.my/";

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    img.src = url;
  });
}

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

const guessKind = (name: string): Doc["kind"] => (/slip|payslip|gaji|salary|pay/i.test(name) ? "payslip" : /contract|kontrak|offer|tawaran|agreement|perjanjian|appoint|lantikan/i.test(name) ? "contract" : "other");

export default function HakkuDesk() {
  const router = useRouter();
  const { ilmuMode } = useHakku();
  const [L, setL] = useState<Lc>("en");
  const t = T[L];

  const [stage, setStage] = useState<Stage>("listen");
  const [working, setWorking] = useState(false);
  const [visited, setVisited] = useState<Stage[]>([]);
  const [caps, setCaps] = useState<Cap[]>([]);
  const [talking, setTalking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [rate, setRate] = useState(1);
  const rateRef = useRef(1);
  rateRef.current = rate;
  const [sideOpen, setSideOpen] = useState(true);
  const [sideTab, setSideTab] = useState<"steps" | "cases">("steps");
  const [repOpen, setRepOpen] = useState(false);
  const [tab, setTab] = useState<"ev" | "rp">("ev");
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [contract, setContract] = useState<ContractResponse | null>(null);
  const [usedSample, setUsedSample] = useState(false);
  const [showSigned, setShowSigned] = useState(false);
  const [hrText, setHrText] = useState<string | null>(null);
  const [reportText, setReportText] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentResponse | null>(null);
  const [message, setMessage] = useState("");
  const [answers, setAnswers] = useState<AgentRequest["answers"]>({});
  const [question, setQuestion] = useState<AgentQuestion | null>(null);
  const [emailTo, setEmailTo] = useState("");
  const [pending, setPending] = useState<Pending>(null);
  const [checked, setChecked] = useState(false);
  const [toast, setToast] = useState("");
  const [cases, setCases] = useState<TrackedCase[]>([]);
  const [listening, setListening] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [speechLang, setSpeechLang] = useState<SpeechLang>("en");
  const [ilmuAsr, setIlmuAsr] = useState(false);
  const [liveReady, setLiveReady] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [calcDisplay, setCalcDisplay] = useState("RM 6,300");
  const [sayOpen, setSayOpen] = useState(false);
  const [heardOpen, setHeardOpen] = useState(false);
  const [heardClamped, setHeardClamped] = useState(false);
  const heardRef = useRef<HTMLSpanElement>(null);
  const [sayClamped, setSayClamped] = useState(false);
  const sayRef = useRef<HTMLSpanElement>(null);

  const run = useRef(0);
  const sceneRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recog = useRef<ReturnType<typeof createRecognizer>>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  const langRef = useRef(L);
  langRef.current = L;
  // Hakku answers in the language the user last used (main language of a rojak sentence).
  const talkRef = useRef<TalkLang | null>(null);
  const S = () => {
    const tl = talkRef.current ?? langRef.current;
    const base = T[langRef.current];
    return tl === "zh" ? { ...base, ...sayZh(base.checkContract) } : T[tl];
  };

  // ---------- setup ----------
  useEffect(() => {
    try {
      if (localStorage.getItem("hakku-lang") === "ms") setL("ms");
      if (localStorage.getItem("hakku-voice") === "off") setVoiceOn(false);
      const r = Number(localStorage.getItem("hakku-rate"));
      if (RATES.includes(r)) setRate(r);
    } catch {
      /* storage blocked */
    }
    setCases(sortCases(loadCases()));
    if (window.innerWidth <= 900) setSideOpen(false);
    callIlmuStatus()
      .then((s) => {
        const ready = s.credentialsConfigured && s.liveReachable && !s.staticExport;
        setLiveReady(ready);
        setIlmuAsr(ready && typeof MediaRecorder !== "undefined");
      })
      .catch(() => undefined);
    return () => {
      stopSpeaking();
      audioRef.current?.pause();
      if (recorder.current && recorder.current.state !== "inactive") {
        try {
          recorder.current.stop();
        } catch {
          /* ignore */
        }
      }
      if (recog.current) {
        try {
          recog.current.stop();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);
  useEffect(() => {
    setSpeechLang((cur) => (cur === "auto" || cur === "ta" ? cur : L === "ms" ? "ms" : "en"));
    setCaps((cur) =>
      cur.length === 1 && cur[0].w === "h" && (cur[0].text === T.en.greet || cur[0].text === T.ms.greet)
        ? [{ w: "h", text: T[L].greet }]
        : cur
    );
    try {
      localStorage.setItem("hakku-lang", L);
    } catch {
      /* ignore */
    }
  }, [L]);

  const asrLive = ilmuMode === "live" && ilmuAsr;
  useEffect(() => {
    setSpeechLang((cur) => (asrLive ? (cur === "ta" ? "ta" : "auto") : cur === "auto" ? (langRef.current === "ms" ? "ms" : "en") : cur));
  }, [asrLive]);
  const speechOptions: [SpeechLang, string][] = asrLive ? [["auto", t.autoLang], ["ta", "தமிழ்"]] : SPEECH.map(([id, name]) => [id, name]);

  // Keep SVG scene strings (wall sign, monitor labels, calc display) synchronized in React render.
  const sceneMarkup = useMemo(() => {
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = SCENE_SVG
      .replace(/(data-t="sign">)[^<]*/, `$1${esc(t.sign)}`)
      .replace(/(data-t="b3">)[^<]*/, `$1${esc(t.b3)}`)
      .replace(/(data-t="askQ">)[^<]*/, `$1${esc(t.askQ)}`)
      .replace(/(data-t="writeH">)[^<]*/, `$1${esc(t.writeH)}`)
      .replace(/(id="calcTxt"[^>]*>)[^<]*/, `$1${esc(calcDisplay)}`);
    return { __html: html };
  }, [t.sign, t.b3, t.askQ, t.writeH, calcDisplay]);

  // Keep the helper centred whatever the screen shape (from v6).
  useEffect(() => {
    const scene = sceneRef.current;
    const svg = svgRef.current;
    if (!scene || !svg || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const w = scene.clientWidth;
      const h = scene.clientHeight;
      if (!w || !h) return;
      const vw = Math.min(900, (340 * w) / h);
      // Narrow screens: centre on the helper, not between helper and monitor.
      const cx = vw < 420 ? 478 : 521;
      const x = Math.max(0, Math.min(900 - vw, cx - vw / 2));
      svg.setAttribute("viewBox", `${x.toFixed(1)} 0 ${vw.toFixed(1)} 340`);
      // Where the helper's head is on screen, so the speech bubble sits above it and points at it.
      const scale = Math.max(w / vw, h / 340);
      const offY = h - 340 * scale;
      const hx = (450 - x) * scale;
      const headTop = offY + 90 * scale;
      const bw = Math.min(640, w - 28);
      const bl = Math.max(14, Math.min(w - 14 - bw, hx - bw * 0.4));
      const lines = Math.max(2, Math.min(5, Math.floor((headTop - 14 - 18 - 44) / 23)));
      scene.style.setProperty("--bl", `${bl.toFixed(0)}px`);
      scene.style.setProperty("--bw", `${bw.toFixed(0)}px`);
      scene.style.setProperty("--tail", `${Math.max(28, Math.min(bw - 28, hx - bl)).toFixed(0)}px`);
      scene.style.setProperty("--lines", String(lines));
    });
    ro.observe(scene);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setSayOpen(false);
    setHeardOpen(false);
    const el = sayRef.current;
    const id = window.requestAnimationFrame(() => {
      setSayClamped(!!el && el.scrollHeight > el.clientHeight + 2);
      const h = heardRef.current;
      setHeardClamped(!!h && h.scrollWidth > h.clientWidth + 2);
    });
    return () => window.cancelAnimationFrame(id);
  }, [caps, L]);

  // ---------- helpers ----------
  const showToast = (m: string) => {
    setToast(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3800);
  };
  const go = (s: Stage, isWorking = false) => {
    setStage(s);
    setWorking(isWorking);
    setVisited((v) => (v.includes(s) ? v : [...v, s]));
  };
  // Hakku's voice: ILMU TTS (Malaysian BM/English) when live; otherwise the device voice that
  // matches the language of the text itself (not the UI language), so BM isn't read in English.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveVoiceRef = useRef(false);
  liveVoiceRef.current = ilmuMode === "live" && liveReady;
  const speakOut = useCallback((text: string, force = false) => {
    setTalking(true);
    const end = () => setTalking(false);
    window.setTimeout(end, Math.min(9000, Math.max(1400, (text.length * 55) / rateRef.current)));
    if (!voiceRef.current && !force) return;
    const lang = speechLangFor(text);
    audioRef.current?.pause();
    stopSpeaking();
    // Device voices sound best a touch slower than "1×".
    const device = () => void speak(text, lang, end, 0.95 * rateRef.current);
    if (!liveVoiceRef.current || lang === "zh-CN") return device();
    const mine = text;
    callIlmuTts({ mode: "live", locale: lang === "ms-MY" ? "bm" : "en", text: text.slice(0, 1500) })
      .then((r) => {
        const url = (r as { audioDataUrl?: string }).audioDataUrl;
        if ((r as { executionMode: string }).executionMode !== "live" || !url) return device();
        if (!voiceRef.current && !force) return;
        const a = new Audio(url);
        a.playbackRate = rateRef.current;
        audioRef.current = a;
        a.onended = end;
        a.play().catch(device);
      })
      .catch(() => {
        if (mine) device();
      });
  }, []);
  const say = useCallback(
    (text: string) => {
      setCaps((c) => [...c, { w: "h", text }]);
      speakOut(text);
    },
    [speakOut]
  );
  const user = (text: string, audio?: string) => setCaps((c) => [...c, { w: "u", text, audio }]);
  const playMine = (url: string) => {
    audioRef.current?.pause();
    stopSpeaking();
    const a = new Audio(url);
    audioRef.current = a;
    void a.play().catch(() => showToast(t.micNo));
  };

  const commitCases = (next: TrackedCase[]) => {
    const s = sortCases(next);
    setCases(s);
    saveCases(s);
  };

  // ---------- reset ----------
  const reset = useCallback(() => {
    run.current++;
    talkRef.current = null;
    stopSpeaking();
    audioRef.current?.pause();
    docs.forEach((d) => d.url && URL.revokeObjectURL(d.url));
    setDocs([]);
    setMode(null);
    setBusy(false);
    setContract(null);
    setUsedSample(false);
    setShowSigned(false);
    setHrText(null);
    setReportText(null);
    setAgent(null);
    setMessage("");
    setAnswers({});
    setQuestion(null);
    setEmailTo("");
    setPasteText("");
    setVisited([]);
    setCalcDisplay("RM 6,300");
    setRepOpen(false);
    setTab("ev");
    go("listen");
    setCaps([{ w: "h", text: T[langRef.current].greet }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);
  useEffect(() => {
    setCaps([{ w: "h", text: T[L].greet }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- contract flow ----------
  const startContract = () => {
    setMode("contract");
    go("ask");
    say(S().contractAsk);
    if (window.innerWidth > 900) setRepOpen(true);
    setTab("ev");
  };

  const checkContractNow = async (req: { text?: string; imageBase64?: string; images?: string[] }, sample = false) => {
    const my = ++run.current;
    const ok = () => my === run.current;
    setMode("contract");
    setBusy(true);
    setUsedSample(sample);
    go("read", true);
    say(S().reading);
    const [r] = await Promise.all([callContractCheck({ ...req, mode: ilmuMode }), sleep(1400)]);
    if (!ok()) return;
    if (r.needsText) {
      go("ask");
      say(S().needText);
      setRepOpen(true);
      setTab("ev");
      setBusy(false);
      window.setTimeout(() => document.getElementById("hkd-paste")?.focus(), 300);
      return;
    }
    go("law", true);
    say(S().checking);
    await sleep(2200);
    if (!ok()) return;
    go("write", true);
    setContract(r);
    setHrText(null);
    setReportText(null);
    setShowSigned(false);
    setRepOpen(true);
    setTab("rp");
    await sleep(1400);
    if (!ok()) return;
    go("confirm");
    say(r.verdict === "risk" ? S().vRisk(r.counts.risk, r.counts.ask) : r.verdict === "ask" ? S().vAsk(r.counts.ask) : S().vOk);
    setBusy(false);
  };

  // ---------- complaint flow (one-prompt agent) ----------
  const runAgentStep = async (msg: string, ans: AgentRequest["answers"]) => {
    const my = ++run.current;
    const ok = () => my === run.current;
    setMode("complaint");
    setBusy(true);
    go("listen", true);
    const [r] = await Promise.all([
      callHakkuAgent({ message: msg, answers: ans, caseTypeHint: ans?.caseType as AgentCaseType | undefined, mode: ilmuMode }),
      sleep(900),
    ]);
    if (!ok()) return;
    setAgent(r);
    setReportText(null);
    if (r.questions.length) {
      setQuestion(r.questions[0]);
      go("ask");
      say(r.questions[0].text);
      setBusy(false);
      return;
    }
    setQuestion(null);
    if (!r.report && r.findings.length === 0) {
      go("ask");
      say(S().noMatch);
      setBusy(false);
      return;
    }
    go("law", true);
    say(S().lawCheck);
    await sleep(2000);
    if (!ok()) return;
    go("calc", true);
    setCalcDisplay(rm(r.totalRm).replace("RM", "RM "));
    say(r.totalRm > 0 ? S().owed(r.totalRm, r.conditionalRm) : S().noMoney);
    await sleep(2400);
    if (!ok()) return;
    go("write", true);
    setRepOpen(true);
    setTab("rp");
    await sleep(1200);
    if (!ok()) return;
    go("confirm");
    say(S().reportReady);
    setBusy(false);
  };

  // ---------- one entry point ----------
  const handle = (raw: string, audio?: string, displayLabel?: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    if (!displayLabel) {
      talkRef.current = detectTalkLang(text, talkRef.current ?? langRef.current);
    }
    user(displayLabel ?? text, audio);
    // Answering a pay question with "they want me to sign a contract…" means a new topic.
    if (mode === "complaint" && question && isContractQuestion(text) && !/\d/.test(text)) {
      setAgent(null);
      setQuestion(null);
      startContract();
      return;
    }
    if (mode === "complaint" && question) {
      if (question.key !== "caseType" && question.kind !== "yes_no" && !displayLabel) {
        const correctedRole = classifyCase(text);
        if (correctedRole && correctedRole !== agent?.caseType) {
          const merged = `${message}. ${text}`;
          const nextAnswers: AgentRequest["answers"] = { caseType: correctedRole };
          setMessage(merged);
          setAnswers(nextAnswers);
          setQuestion(null);
          void runAgentStep(merged, nextAnswers);
          return;
        }
      }
      const opt = question.options?.find((o) => o.label.toLowerCase() === text.toLowerCase() || o.value.toLowerCase() === text.toLowerCase());
      const next = { ...answers, [question.key]: opt ? opt.value : text };
      setAnswers(next);
      void runAgentStep(message, next);
      return;
    }
    if (mode === "complaint" && agent && !agent.report) {
      const more = `${message} ${text}`;
      setMessage(more);
      void runAgentStep(more, answers);
      return;
    }
    if (mode === "contract" && !contract) {
      if (text.length > 200) void checkContractNow({ text });
      else {
        say(S().pasteNudge);
        if (window.innerWidth > 900) setRepOpen(true);
        setTab("ev");
      }
      return;
    }
    if (mode === null && !isContractQuestion(text) && !isMeaningful(text)) {
      say(S().tellMore);
      return;
    }
    if (isContractQuestion(text)) {
      if (text.length > 400) void checkContractNow({ text });
      else startContract();
      return;
    }
    setMessage(text);
    setAnswers({});
    void runAgentStep(text, {});
  };

  const onChip = (c: Chip) => {
    if (busy) return;
    if (c.act === "upload") {
      setRepOpen(true);
      setTab("ev");
      fileRef.current?.click();
      return;
    }
    if (c.act === "sample") {
      user(t.sample);
      void checkContractNow({ text: SAMPLE_CONTRACT }, true);
      return;
    }
    if (c.act === "paste") {
      setRepOpen(true);
      setTab("ev");
      window.setTimeout(() => document.getElementById("hkd-paste")?.focus(), 350);
      return;
    }
    if (c.act === "signed") {
      user(c.label);
      setShowSigned(true);
      setRepOpen(true);
      setTab("rp");
      say(contract?.report ? S().signedSub : S().noReport);
      window.setTimeout(() => document.getElementById("hkd-signed")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
      return;
    }
    if (c.act === "contract") {
      user(c.label);
      setAgent(null);
      setQuestion(null);
      startContract();
      return;
    }
    if (c.act === "new") {
      reset();
      return;
    }
    if (c.value !== undefined) {
      handle(c.value, undefined, c.label);
      return;
    }
    handle(c.label);
  };

  const chips: Chip[] = (() => {
    if (busy) return [];
    if (mode === "complaint" && question) {
      const opts: Chip[] = (question.options ?? []).map((o) => ({ label: o.label, value: o.value }));
      // If Hakku can't tell what kind of case this is, the contract check is one tap away too.
      return question.key === "caseType" ? [{ label: t.checkContract, act: "contract" }, ...opts] : opts;
    }
    if (mode === "contract" && !contract) return [{ label: t.upload, act: "upload" }, { label: t.sample, act: "sample" }, { label: t.paste, act: "paste" }];
    if (mode === "contract" && contract) return [...(contract.report ? [{ label: t.signedChip, act: "signed" as const }] : []), { label: t.newChip, act: "new" }];
    if (mode === "complaint" && agent && !agent.report) return [{ label: t.checkContract, act: "contract" }, { label: t.newChip, act: "new" }];
    if (mode === "complaint" && agent) return [{ label: t.newChip, act: "new" }];
    return t.chips0.map((x) => ({ label: x }));
  })();

  // ---------- files ----------
  const checkDoc = async (d: Doc) => {
    if (busy) return;
    if (d.textContent) {
      user(`📎 ${d.name}`);
      await checkContractNow({ text: d.textContent });
      return;
    }
    if (d.file && isPdf(d.file)) {
      user(`📎 ${d.name}`);
      await checkPdfNow(d.file);
      return;
    }
    if (d.file && d.file.type.startsWith("image/")) {
      try {
        const data = await compressImage(d.file);
        user(`📎 ${d.name}`);
        void checkContractNow({ imageBase64: data });
      } catch {
        say(S().needText);
      }
    }
  };

  // Typed PDFs are read right here in the browser; scanned ones go page by page to ILMU vision.
  const checkPdfNow = async (file: File) => {
    setBusy(true);
    go("read", true);
    const pdf = await readPdf(file);
    setBusy(false);
    if (pdf.kind === "text") return void checkContractNow({ text: pdf.text });
    if (pdf.kind === "scanned") return void checkContractNow({ images: pdf.images });
    go("ask");
    say(pdf.kind === "locked" ? S().pdfLocked : S().pdfNote);
    window.setTimeout(() => document.getElementById("hkd-paste")?.focus(), 300);
  };

  const addFiles = async (list: File[]) => {
    let firstImage: File | null = null;
    let firstPdf: File | null = null;
    let firstTextDoc: { name: string; text: string } | null = null;
    const added: Doc[] = [];
    for (const f of list) {
      if (f.size > 10 * 1048576) {
        showToast(t.tooBig(f.name));
        continue;
      }
      const isImg = f.type.startsWith("image/");
      const isTxt = f.type === "text/plain" || /\.txt$/i.test(f.name);
      let textContent: string | undefined;
      if (isTxt) {
        try {
          textContent = (await f.text()).trim();
        } catch {
          textContent = undefined;
        }
        if (textContent && !firstTextDoc) firstTextDoc = { name: f.name, text: textContent };
      }
      added.push({
        id: Date.now() + added.length,
        name: f.name,
        size: f.size,
        kind: mode === "complaint" ? guessKind(f.name) : guessKind(f.name) === "payslip" ? "payslip" : "contract",
        url: isImg ? URL.createObjectURL(f) : null,
        file: f,
        textContent,
      });
      if (isImg && !firstImage) firstImage = f;
      if (isPdf(f) && !firstPdf) firstPdf = f;
    }
    if (!added.length) return;
    setDocs((d) => [...d, ...added]);
    setRepOpen(true);
    setTab("ev");
    if (mode === "complaint") {
      showToast(t.addedDoc(added[0].name));
      return;
    }
    if (firstTextDoc) {
      user(`📎 ${firstTextDoc.name}`);
      void checkContractNow({ text: firstTextDoc.text });
      return;
    }
    if (firstPdf) {
      user(`📎 ${firstPdf.name}`);
      void checkPdfNow(firstPdf);
      return;
    }
    if (!firstImage) {
      say(S().pdfNote);
      return;
    }
    try {
      const data = await compressImage(firstImage);
      user(`📎 ${firstImage.name}`);
      void checkContractNow({ imageBase64: data });
    } catch {
      say(S().needText);
    }
  };

  // ---------- mic ----------
  const listen = async () => {
    if (recorder.current) {
      if (recorder.current.state !== "inactive") recorder.current.stop();
      return;
    }
    if (recog.current) {
      try {
        recog.current.stop();
      } catch {
        /* ignore */
      }
      return;
    }
    const lang = SPEECH.find((s) => s[0] === speechLang) ?? SPEECH.find((s) => s[0] === (L === "ms" ? "ms" : "en"))!;
    // Hand a transcript over: shown in the box first; only sent if it says enough.
    const useTranscript = (raw: string, audio?: string) => {
      const text = raw.trim();
      if (!text) return showToast(t.noSpeech);
      if (!isMeaningful(text) && !(mode === "complaint" && question)) {
        setInput(text);
        return showToast(t.tooShort(text));
      }
      setInput("");
      handle(text, audio);
    };
    if (asrLive && speechLang !== "ta") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        // Stop by itself after ~1.5 s of silence (or 60 s), so people can just talk.
        let heardVoice = false;
        const started = Date.now();
        let lastVoice = started;
        let ctx: AudioContext | null = null;
        let timer = 0;
        try {
          ctx = new AudioContext();
          void ctx.resume().catch(() => undefined);
          const an = ctx.createAnalyser();
          an.fftSize = 1024;
          ctx.createMediaStreamSource(stream).connect(an);
          const buf = new Uint8Array(an.fftSize);
          timer = window.setInterval(() => {
            an.getByteTimeDomainData(buf);
            let sum = 0;
            for (const v of buf) sum += ((v - 128) / 128) ** 2;
            const now = Date.now();
            if (Math.sqrt(sum / buf.length) > 0.02) {
              heardVoice = true;
              lastVoice = now;
            }
            setRecSecs(Math.floor((now - started) / 1000));
            const quietTooLong = heardVoice && now - lastVoice > 1500;
            const nobodySpoke = !heardVoice && now - started > 8000;
            if ((quietTooLong || nobodySpoke || now - started > 60000) && mr.state === "recording") mr.stop();
          }, 100);
        } catch {
          heardVoice = true; // no analyser: rely on the tap to stop
        }
        mr.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        mr.onstop = async () => {
          window.clearInterval(timer);
          void ctx?.close().catch(() => undefined);
          stream.getTracks().forEach((x) => x.stop());
          recorder.current = null;
          setListening(false);
          // Always let ILMU decide: a quiet mic must not lose what someone said.
          setTranscribing(true);
          try {
            const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
            const audioBase64 = await blobToBase64(blob);
            const out = await callIlmuAsr({ mode: "live", persona: "worker", audioBase64 });
            if ((out as { executionMode: string }).executionMode === "live") {
              useTranscript(out.transcript ?? "", URL.createObjectURL(blob));
            } else {
              setIlmuAsr(false);
              showToast(createRecognizer(lang[2]) ? t.micSwitched : t.micNo);
            }
          } catch {
            setIlmuAsr(false);
            showToast(createRecognizer(lang[2]) ? t.micSwitched : t.micNo);
          } finally {
            setTranscribing(false);
          }
        };
        recorder.current = mr;
        setRecSecs(0);
        mr.start(250);
        setListening(true);
        go("listen", true);
        return;
      } catch (err) {
        recorder.current = null;
        if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
          showToast(t.micDenied);
          return;
        }
      }
    }
    const rec = createRecognizer(lang[2], true);
    if (!rec) {
      showToast(t.micNo);
      return;
    }
    let heard = "";
    let errored = false;
    const started = Date.now();
    let recTimer = 0;
    const clearRecTimer = () => {
      if (recTimer) {
        window.clearInterval(recTimer);
        recTimer = 0;
      }
    };
    rec.onresult = (e) => {
      const parts: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const piece = e.results[i]?.[0]?.transcript;
        if (piece) parts.push(piece);
      }
      heard = parts.join(" ").trim();
      if (heard) setInput(heard);
    };
    rec.onerror = (e) => {
      errored = true;
      clearRecTimer();
      recog.current = null;
      setListening(false);
      const code = e?.error;
      if (code === "aborted") return;
      if (code === "no-speech") showToast(t.noSpeech);
      else if (code === "not-allowed" || code === "service-not-allowed") showToast(t.micDenied);
      else showToast(t.micNo);
    };
    rec.onend = () => {
      clearRecTimer();
      recog.current = null;
      setListening(false);
      if (heard.trim()) useTranscript(heard);
      else if (!errored) showToast(t.noSpeech);
    };
    recog.current = rec;
    setRecSecs(0);
    recTimer = window.setInterval(() => setRecSecs(Math.floor((Date.now() - started) / 1000)), 1000);
    setListening(true);
    go("listen", true);
    try {
      rec.start();
    } catch {
      clearRecTimer();
      recog.current = null;
      setListening(false);
      showToast(t.micNo);
    }
  };

  // ---------- sending ----------
  const hrBody = hrText ?? contract?.hrMessage[L] ?? "";
  const contractReportBody = reportText ?? contract?.report?.body ?? "";
  const agentReportBody = reportText ?? agent?.report?.body ?? "";
  const subjectFor = (target: "hr" | "report" | "complaint") =>
    target === "hr" ? (L === "ms" ? "Pertanyaan tentang kontrak pekerjaan" : "Questions about my employment contract") : target === "report" ? contract?.report?.perkara ?? "" : agent?.report?.perkara ?? "";
  const bodyFor = (target: "hr" | "report" | "complaint") => (target === "hr" ? hrBody : target === "report" ? contractReportBody : agentReportBody);
  const fullText = (target: "hr" | "report" | "complaint") => (target === "hr" ? hrBody : `Perkara: ${subjectFor(target)}\n\n${bodyFor(target)}`);

  const confirmSend = async () => {
    if (!pending) return;
    const { kind, target } = pending;
    setPending(null);
    setChecked(false);
    const text = fullText(target);
    if (kind === "gmail") {
      const url = buildGmailComposeUrl({ to: emailTo, subject: subjectFor(target), body: bodyFor(target) });
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } else if (kind === "copy" || kind === "portal") {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        /* still visible to select */
      }
      showToast(t.copied);
      if (kind === "portal") window.open(WFW_URL, "_blank", "noopener,noreferrer");
    } else if (kind === "lapor" && agent) {
      const pack = buildJtksmReportPack(agent);
      if (pack) {
        saveReportPack(pack);
        router.push("/lapor");
      }
    }
    const channel: TrackChannel = target === "hr" ? (kind === "gmail" ? "email" : "wa") : kind === "gmail" && target === "complaint" ? "email" : "jtk";
    const perkara = target === "hr" ? (L === "ms" ? "Semakan kontrak: soalan kepada HR" : "Contract check: questions to HR") : subjectFor(target);
    const total = target === "complaint" ? agent?.totalRm ?? 0 : 0;
    commitCases([createTrackedCase({ channel, caseType: target === "complaint" ? agent?.caseType ?? null : "employee", perkara, totalRm: total }), ...cases]);
    say(S().sent);
  };

  const ask = (kind: NonNullable<Pending>["kind"], target: NonNullable<Pending>["target"]) => {
    setChecked(false);
    setPending({ kind, target });
  };

  // ---------- render pieces ----------
  const lvColor = { risk: "#b42318", ask: "#b45309", ok: "#1f4fd8" } as const;
  const lvBg = { risk: "#fef3f2", ask: "#fff7e6", ok: "#eaf1ff" } as const;

  const sendBox = (target: "hr" | "report" | "complaint") => {
    const gmailOk = isValidEmail(emailTo);
    return (
      <div className="hkd-send">
        <label className="hkd-to">
          <span>{t.to}</span>
          <input type="email" inputMode="email" autoComplete="email" value={emailTo} placeholder={t.toPh} onChange={(e) => setEmailTo(e.target.value)} />
        </label>
        <div className="ract hkd-ract">
          <button type="button" className="g" disabled={!gmailOk} onClick={() => ask("gmail", target)}>
            {t.gmail}
          </button>
          {!gmailOk && <p className="rnote">{t.emailNeed}</p>}
          <button type="button" className="p" onClick={() => ask("copy", target)}>
            {t.copy}
          </button>
          {target === "report" && (
            <button type="button" className="p" onClick={() => ask("portal", target)}>
              {t.wfw}
            </button>
          )}
          {target === "complaint" && agent && buildJtksmReportPack(agent) && (
            <button type="button" className="p" onClick={() => ask("lapor", target)}>
              {t.lapor}
            </button>
          )}
        </div>
      </div>
    );
  };

  const contractPanel = contract && (
    <>
      <div className="hkd-verdict" style={{ background: lvBg[contract.verdict], borderColor: lvColor[contract.verdict] }}>
        <b style={{ color: lvColor[contract.verdict] }}>{t.verdict[contract.verdict]}</b>
        <span>{t.verdictSub[contract.verdict]}</span>
        <span className="hkd-counts">
          <i style={{ background: lvColor.risk }} /> {contract.counts.risk} · <i style={{ background: lvColor.ask }} /> {contract.counts.ask} · <i style={{ background: lvColor.ok }} /> {contract.counts.ok}
        </span>
      </div>
      <ul className="hkd-findings">
        {contract.findings.map((f) => (
          <li key={f.id} style={{ borderLeftColor: lvColor[f.level] }}>
            <span className="hkd-lv" style={{ color: lvColor[f.level], background: lvBg[f.level] }}>
              {t.lv[f.level]}
            </span>
            <b>{L === "ms" ? f.titleMs : f.titleEn}</b>
            <p>{L === "ms" ? f.explainMs : f.explainEn}</p>
            {f.citation && <small>{f.citation}</small>}
          </li>
        ))}
      </ul>
      <h3 className="sh">{t.askHrH}</h3>
      <textarea className="hkd-ta" rows={8} value={hrBody} onChange={(e) => setHrText(e.target.value)} aria-label={t.askHrH} />
      <p className="rnote">{t.edit}</p>
      {sendBox("hr")}
      <div id="hkd-signed">
        <button type="button" className="hkd-signed-btn" aria-expanded={showSigned} onClick={() => setShowSigned((v) => !v)}>
          {t.signedH} {showSigned ? "▲" : "▼"}
        </button>
        {showSigned &&
          (contract.report ? (
            <>
              <p className="rnote">{t.signedSub}</p>
              <div className="paper">
                <h3>{contract.report.perkara}</h3>
                <textarea className="hkd-ta hkd-paper-ta" rows={14} value={contractReportBody} onChange={(e) => setReportText(e.target.value)} aria-label={contract.report.perkara} />
                <h4 className="hkd-h4">Lampiran</h4>
                <ol>
                  {contract.report.lampiran.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
              </div>
              {sendBox("report")}
            </>
          ) : (
            <p className="rnote">{t.noReport}</p>
          ))}
      </div>
      <details className="hkd-src">
        <summary>{t.checked}</summary>
        <pre>{contract.sourceText}</pre>
      </details>
      {usedSample && <p className="rnote">{t.sampleNote}</p>}
      <p className="rnote">{L === "ms" ? contract.disclaimerMs : contract.disclaimerEn}</p>
    </>
  );

  const agentPanel = agent && !question && (
    <>
      {agent.findings.length > 0 && (
        <ul className="hkd-findings">
          {agent.findings.map((f, i) => (
            <li key={i} style={{ borderLeftColor: f.level === "conditional" ? lvColor.ask : f.level === "info" ? lvColor.ok : lvColor.risk }}>
              <span className="hkd-lv" style={{ color: f.level === "conditional" ? lvColor.ask : lvColor.risk, background: f.level === "conditional" ? lvBg.ask : lvBg.risk }}>
                {f.level === "conditional" ? t.later : f.level === "info" ? "Info" : t.owedNow}
              </span>
              <b>
                {L === "ms" ? f.titleMs : f.titleEn}
                {f.amountRm > 0 && !(L === "ms" ? f.titleMs : f.titleEn).includes(rm(f.amountRm)) && <span className="hkd-amt"> {rm(f.amountRm)}</span>}
              </b>
              <details>
                <summary>{t.how}</summary>
                <p>{L === "ms" ? f.workingMs : f.workingEn}</p>
              </details>
              <small>{f.citation}</small>
            </li>
          ))}
        </ul>
      )}
      {agent.totalRm > 0 && (
        <div className="hkd-verdict" style={{ background: lvBg.risk, borderColor: lvColor.risk }}>
          <span>{t.total}</span>
          <b style={{ color: lvColor.risk, fontSize: 22 }}>{rm(agent.totalRm)}</b>
        </div>
      )}
      {agent.report && (
        <>
          <div className="paper">
            <h3>{agent.report.perkara}</h3>
            <textarea className="hkd-ta hkd-paper-ta" rows={14} value={agentReportBody} onChange={(e) => setReportText(e.target.value)} aria-label={agent.report.perkara} />
            <h4 className="hkd-h4">Lampiran</h4>
            <ol>
              {agent.report.lampiran.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
          </div>
          <p className="rnote">{t.edit}</p>
          {sendBox("complaint")}
        </>
      )}
      <p className="rnote">{agent.disclaimerMs}</p>
    </>
  );

  // Speech bubble: only Hakku's latest line, above the helper's head; the user's latest line is a
  // small bubble on the desk. Older lines are not stacked over the scene.
  const lastHIdx = caps.map((c) => c.w).lastIndexOf("h");
  const lastH = lastHIdx >= 0 ? caps[lastHIdx] : null;
  const lastUIdx = caps.map((c) => c.w).lastIndexOf("u");
  const lastU = lastUIdx >= 0 && lastUIdx >= caps.length - 2 ? caps[lastUIdx] : null;

  return (
    <div className={`hkd app${sideOpen ? "" : " noside"}${repOpen ? " rep-on" : ""}`} lang={L === "ms" ? "ms" : "en"}>
      <div className="blob a" />
      <div className="blob b" />
      <header className="top">
        <button className="tbtn" type="button" aria-pressed={sideOpen} onClick={() => setSideOpen((v) => !v)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>{t.steps}</span>
        </button>
        <button type="button" className="brand" onClick={reset}>
          <i>H</i>Hakku <small>{t.tag}</small>
        </button>
        <span className={`hkd-mode${liveReady && ilmuMode === "live" ? " on" : ""}`} title={liveReady && ilmuMode === "live" ? "YTL ILMU" : ""}>
          {liveReady && ilmuMode === "live" ? "ILMU live" : "Demo"}
        </span>
        <button
          className="tbtn"
          type="button"
          aria-pressed={voiceOn}
          onClick={() => {
            const v = !voiceOn;
            setVoiceOn(v);
            if (!v) {
              stopSpeaking();
              audioRef.current?.pause();
            }
            try {
              localStorage.setItem("hakku-voice", v ? "on" : "off");
            } catch {
              /* ignore */
            }
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9v6h4l5 4V5L8 9z" />
            <path d="M16 9a4 4 0 0 1 0 6" />
          </svg>
          <span>{t.voice}</span>
        </button>
        <select
          className="hkd-rate"
          aria-label={t.speed}
          title={t.speed}
          value={rate}
          onChange={(e) => {
            const r = Number(e.target.value);
            setRate(r);
            if (audioRef.current) audioRef.current.playbackRate = r;
            try {
              localStorage.setItem("hakku-rate", String(r));
            } catch {
              /* ignore */
            }
          }}
        >
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <button className="tbtn" type="button" aria-pressed={repOpen} onClick={() => setRepOpen((v) => !v)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M6 3h9l4 4v14H6z" />
            <path d="M9 12h7M9 16h7" />
          </svg>
          <span>{t.report}</span>
        </button>
        <div className="lang" role="group" aria-label="Language">
          {(["en", "ms"] as const).map((x) => (
            <button key={x} type="button" aria-pressed={L === x} onClick={() => setL(x)}>
              {x === "en" ? "EN" : "BM"}
            </button>
          ))}
        </div>
      </header>

      <div className="main">
        <nav className="side" aria-label={t.sideH}>
          <div className="stabs" role="tablist">
            <button type="button" role="tab" aria-selected={sideTab === "steps"} onClick={() => setSideTab("steps")}>
              {t.sideH}
            </button>
            <button type="button" role="tab" aria-selected={sideTab === "cases"} onClick={() => setSideTab("cases")}>
              {t.casesH}
              <b>{cases.length}</b>
            </button>
          </div>
          {sideTab === "steps" ? (
            <div className="spane">
              <p className="hint">{t.sideHint}</p>
              {STAGES.map((k, i) => (
                <div key={k} className={`step${k === stage ? " cur" : ""}${visited.includes(k) && k !== stage ? " done" : ""}`}>
                  <span className="dot">{visited.includes(k) && k !== stage ? "✓" : i + 1}</span>
                  {t.st[k]}
                </div>
              ))}
            </div>
          ) : (
            <div className="spane">
              {cases.length === 0 && <p className="hint">{t.noCases}</p>}
              {cases.slice(0, 8).map((c) => {
                const d = daysUntilFollowUp(c);
                const step = nextStepIfNoReply(c);
                return (
                  <div key={c.id} className="case">
                    <b>{c.perkara}</b>
                    <span className="cm">
                      <span className={`chipS${c.status === "paid" ? " done" : " sent"}`}>{c.status === "paid" ? t.resolved : t.due(d)}</span>
                      {c.totalRm > 0 && <span>{rm(c.totalRm)}</span>}
                    </span>
                    {(c.status === "escalated" || (c.status === "waiting" && d < 0)) && (
                      <p className="hkd-next">
                        <b>{t.next}: </b>
                        {L === "ms" ? step.ms : step.en}{" "}
                        {step.url && (
                          <a href={step.url} target="_blank" rel="noopener noreferrer">
                            {t.open} ›
                          </a>
                        )}
                      </p>
                    )}
                    {c.status !== "paid" && (
                      <span className="hkd-casebtns">
                        <button type="button" onClick={() => commitCases(updateStatus(cases, c.id, "paid"))}>
                          ✓ {t.paid}
                        </button>
                        {c.status === "waiting" && (
                          <button type="button" onClick={() => commitCases(updateStatus(cases, c.id, "escalated"))}>
                            {t.noReply}
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <button className="newc" type="button" onClick={reset}>
            {t.newc}
          </button>
        </nav>

        <section className="stage">
          <div ref={sceneRef} className={`scene${talking ? " talk" : ""}`} data-s={stage}>
            <svg ref={svgRef} viewBox="0 0 900 340" preserveAspectRatio="xMidYMax slice" role="img" aria-label="The Hakku helper at a desk with a computer" dangerouslySetInnerHTML={sceneMarkup} />
            <div className={`pill${working ? "" : " idle"}`}>
              <span className="dots">
                <b />
                <b />
                <b />
              </span>
              <span>{t.pill[stage]}</span>
            </div>
            <div className="caps" aria-live="polite">
              {lastH && (
                <div key={`h${lastHIdx}`} className="say" aria-expanded={sayOpen}>
                  <b>Hakku</b>
                  <span ref={sayRef} className="saytxt" onClick={() => setSayOpen((v) => !v)}>
                    {lastH.text}
                  </span>
                  <span className="sayact">
                    {(sayClamped || sayOpen) && (
                      <button type="button" className="sayless" onClick={() => setSayOpen((v) => !v)}>
                        {sayOpen ? (L === "ms" ? "Tutup ▴" : "Less ▴") : L === "ms" ? "Baca lagi ▾" : "More ▾"}
                      </button>
                    )}
                    <button type="button" className="replay" onClick={() => speakOut(lastH.text, true)}>
                      🔊 {t.replay}
                    </button>
                  </span>
                </div>
              )}
              {(listening || transcribing) && (
                <div className="heard rec" role="status">
                  <b>🎙 {listening ? `0:${String(recSecs).padStart(2, "0")}` : "…"}</b> {listening ? t.recHint : t.transcribing}
                </div>
              )}
              {lastU && !listening && !transcribing && (
                <div key={`u${lastUIdx}`} className={`heard${lastU.audio ? " has-audio" : ""}${heardOpen ? " open" : ""}`}>
                  {lastU.audio && (
                    <button type="button" className="mine" aria-label={t.playMine} title={t.playMine} onClick={() => playMine(lastU.audio!)}>
                      ▶
                    </button>
                  )}
                  <span
                    ref={heardRef}
                    className="ht"
                    role="button"
                    tabIndex={0}
                    aria-expanded={heardOpen}
                    title={heardOpen ? "" : t.showAll}
                    onClick={() => (heardClamped || heardOpen) && setHeardOpen((v) => !v)}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && (heardClamped || heardOpen)) {
                        e.preventDefault();
                        setHeardOpen((v) => !v);
                      }
                    }}
                  >
                    <b>{heardOpen ? t.heardFull : t.you}</b> {lastU.text}
                  </span>
                  {heardClamped && !heardOpen && (
                    <button type="button" className="hmore" aria-label={t.showAll} onClick={() => setHeardOpen(true)}>
                      ▾
                    </button>
                  )}
                  {heardOpen && (
                    <span className="hact">
                      <button
                        type="button"
                        onClick={() => {
                          setInput(lastU.text);
                          setHeardOpen(false);
                          window.setTimeout(() => (document.querySelector('.hkd input[aria-label="Message"]') as HTMLInputElement | null)?.focus(), 50);
                        }}
                      >
                        ✏️ {t.editMine}
                      </button>
                      <button type="button" onClick={() => setHeardOpen(false)}>
                        ▴
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="chips">
            {chips.map((c) => (
              <button key={c.label} type="button" className="chip" onClick={() => onChip(c)}>
                {c.label}
              </button>
            ))}
          </div>
          <form
            className="comp"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy) return;
              const v = input;
              setInput("");
              handle(v);
            }}
          >
            <div className="box">
              <button className="clip" type="button" aria-label={t.upload} onClick={() => fileRef.current?.click()}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" />
                </svg>
              </button>
              <input type="text" autoComplete="off" aria-label="Message" placeholder={t.ph} value={input} onChange={(e) => setInput(e.target.value)} />
              <select className="hkd-sl" aria-label={t.speakIn} value={speechLang} onChange={(e) => setSpeechLang(e.target.value as SpeechLang)}>
                {speechOptions.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <button className="send" type="submit" disabled={busy}>
                {t.send}
              </button>
            </div>
            <div className="micw">
              <button className={`mic${listening ? " on" : " idle"}`} type="button" aria-pressed={listening} aria-label={t.speakIn} disabled={transcribing || busy} onClick={() => void listen()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
              </button>
            </div>
          </form>
          <p className="hkd-foot">{t.disclaimer}</p>
        </section>

        <aside className="rep" aria-label={t.report}>
          <div className="rhead">
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === "ev"} onClick={() => setTab("ev")}>
                {t.tabEv}
                <b>{docs.length}</b>
              </button>
              <button type="button" role="tab" aria-selected={tab === "rp"} onClick={() => setTab("rp")}>
                {t.tabRep}
              </button>
            </div>
            <button className="x" type="button" aria-label="Close" onClick={() => setRepOpen(false)}>
              ×
            </button>
          </div>
          {tab === "ev" ? (
            <div className="pane">
              <div className="rbody">
                <label
                  htmlFor="hkd-file-input"
                  className={`drop${dragOver ? " over" : ""}`}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    void addFiles(Array.from(e.dataTransfer.files ?? []));
                  }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9" />
                    <path d="M12 12v8M8.5 15.5L12 12l3.5 3.5" />
                  </svg>
                  <b>{t.dropH}</b>
                  <span>{t.dropS}</span>
                </label>
                <h3 className="sh">{t.pasteH}</h3>
                <textarea id="hkd-paste" className="hkd-ta" rows={5} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
                <button
                  type="button"
                  className="hkd-btn"
                  disabled={!pasteText.trim() || busy}
                  onClick={() => {
                    user(pasteText.trim().slice(0, 80) + (pasteText.trim().length > 80 ? "…" : ""));
                    void checkContractNow({ text: pasteText });
                  }}
                >
                  {t.pasteBtn}
                </button>
                {docs.length > 0 && (
                  <ul className="need hkd-docs">
                    {docs.map((d) => (
                      <li key={d.id} className="ok">
                        {d.url ? <span className="hkd-thumb" style={{ backgroundImage: `url('${d.url}')` }} /> : <i>✓</i>}
                        <span>
                          <b>{t.kinds[d.kind]}</b>
                          <br />
                          <small>{d.name}</small>
                        </span>
                        {(d.textContent || (d.file && (d.file.type.startsWith("image/") || isPdf(d.file)))) && (
                          <button type="button" className="hkd-doc-btn" disabled={busy} onClick={() => void checkDoc(d)}>
                            {t.readThis}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div className="pane">
              <div className="rbody">
                {contractPanel || agentPanel || <p className="rnote">{t.contractAsk}</p>}
              </div>
            </div>
          )}
        </aside>
      </div>

      <input
        id="hkd-file-input"
        ref={fileRef}
        type="file"
        multiple
        accept="image/*,.pdf,.txt,text/plain"
        hidden
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />

      <div className={`modal${pending ? " show" : ""}`} role="dialog" aria-modal="true" aria-labelledby="hkd-mt">
        <div className="dlg">
          <h3 id="hkd-mt">{t.mTitle}</h3>
          <p>{pending ? t.mText[pending.kind] : ""}</p>
          <label>
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span>{t.mCheck}</span>
          </label>
          <div className="row">
            <button className="c" type="button" onClick={() => setPending(null)}>
              {t.cancel}
            </button>
            <button className="ok" type="button" disabled={!checked} onClick={() => void confirmSend()}>
              {t.go}
            </button>
          </div>
        </div>
      </div>
      <div className={`toast${toast ? " show" : ""}`} role="status">
        {toast}
      </div>
    </div>
  );
}
