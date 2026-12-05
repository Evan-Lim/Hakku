"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { callStaffHealth, callStaffTurn, getStaffGreeting } from "@/lib/staff/staffBridge";
import { recentStaffHistory } from "@/lib/staff/types";
import type {
  StaffCaseFacts,
  StaffCategory,
  StaffHistoryItem,
  StaffLang,
  StaffReportData,
  StaffSceneState,
  StaffSummaryChip,
} from "@/lib/staff/types";
import "./virtual-staff.css";

interface CaptionEntry {
  who: "h" | "u";
  text: string;
}

interface EditableReportFields {
  agency: string;
  dateStr: string;
  complainant: string;
  counterparty: string;
  subject: string;
  detailsParagraphs: string[];
  provisions: string[];
  lineItemLabels: string[];
  evidenceChecklist: string[];
  declaration: string;
}

const REPORT_LABELS = {
  en: {
    to: "To",
    date: "Date",
    subject: "Subject",
    details: "Details",
    provisions: "Legal Provisions",
    claims: "Claim / Estimate",
    confirmed: "Confirmed Owed Now",
    conditional: "Possible Later (separated)",
    evidence: "Supporting Evidence",
    declaration: "Declaration",
    fillNames: "Quick-fill names before sending",
    yourNamePh: "Enter your full name",
  },
  ms: {
    to: "Kepada",
    date: "Tarikh",
    subject: "Perkara",
    details: "Butiran",
    provisions: "Peruntukan Undang-Undang",
    claims: "Tuntutan / Anggaran",
    confirmed: "Disahkan Terhutang Sekarang",
    conditional: "Mungkin Kemudian (diasingkan)",
    evidence: "Bukti Sokongan",
    declaration: "Pengakuan",
    fillNames: "Lengkapkan nama sebelum hantar",
    yourNamePh: "Masukkan nama penuh anda",
  },
} as const;

const STEP_KEYS: StaffSceneState[] = [
  "greet",
  "listen",
  "ask",
  "law",
  "calc",
  "write",
  "confirm",
];

const UI_TEXT = {
  en: {
    steps: "Steps",
    tag: "Your workplace rights helper",
    voiceOff: "Voice: Off",
    voiceOn: "Voice: On",
    report: "Report",
    b3: "Please check",
    sideH: "Case steps",
    sideHint: "Watch or tap each step.",
    newc: "New case",
    send: "Send",
    ph: "Tell Hakku what happened (EN / BM / Manglish)…",
    repH: "Prepared Output",
    tabOfficial: "Official Report",
    tabPolite: "Step 1: Polite Message",
    editHint: "Tap any text above to edit before sending.",
    politeHint: "Safe Step-1 option: message HR, your boss, or support politely first before escalating.",
    sample: "Fill in your name and company/employer/client name above before sending.",
    gmail: "Send by Gmail",
    wa: "Send Step-1 via WhatsApp",
    portal: "Copy & Open Official Portal",
    copyDraft: "Copy Draft",
    copiedDraft: "Copied ✓",
    mTitle: "Check before sending",
    mCheck: "I have checked that my details and amounts are correct",
    cancel: "Cancel",
    go: "Continue",
    you: "You",
    typingMsg: "Hakku is checking…",
    progressLabel: "Case details",
    drafting: "Drafting",
    ready: "Ready to check",
    liveAi: "Live YTL ILMU",
    demoAi: "Hakku Rules (Demo)",
    micNo: "Microphone isn't supported or allowed here — please type your message below.",
    mGmail: "This copies your edited draft and opens a pre-filled Gmail compose window. You send it yourself.",
    mPortal: "This copies your edited report and opens the matching official agency portal in a new tab. You log in and submit it yourself.",
    mWa: "This opens WhatsApp with your polite Step-1 message ready to send.",
    sentGmail: "Opened Gmail compose and copied your draft to the clipboard.",
    sentPortal: "Copied your report and opened the agency portal.",
    sentWa: "Opened WhatsApp with your Step-1 message.",
    msgLabel: "Message",
    speakLabel: "Speak",
    closeLabel: "Close",
    dismissWarn: "Dismiss warning",
    repCardTitle: "Report Draft",
    tabChat: "Chat",
    tabReportShort: "Report",
    statusFormal: "Formal Complaint",
    statusBrief: "Compliance Brief",
    statusCheck: "Status Check",
    condSuffix: "conditional",
    namesReady: "Ready",
    namesMissing: "Fill names",
    checkedLabel: "checked",
    otherChip: "Other — Type my own",
    otherHint: "Type your own answer below (exact amount, hours, or situation) and press Send.",
    st: {
      greet: "Greeting",
      listen: "Listen",
      ask: "Clarify case",
      law: "Check law",
      calc: "Calculate",
      write: "Write draft",
      confirm: "Your check",
    },
    pill: {
      greet: "Ready to help",
      listen: "Understanding your case",
      ask: "Need one quick detail",
      law: "Checking Malaysian law",
      calc: "Calculating exact RM",
      write: "Drafting your report",
      confirm: "Waiting for your check",
    },
  },
  ms: {
    steps: "Langkah",
    tag: "Pembantu hak pekerja anda",
    voiceOff: "Suara: Mati",
    voiceOn: "Suara: Hidup",
    report: "Laporan",
    b3: "Sila semak",
    sideH: "Langkah kes",
    sideHint: "Lihat atau tekan langkah.",
    newc: "Kes baharu",
    send: "Hantar",
    ph: "Ceritakan kepada Hakku apa yang berlaku…",
    repH: "Dokumen Disediakan",
    tabOfficial: "Laporan Rasmi",
    tabPolite: "Langkah 1: Mesej Sopan",
    editHint: "Tekan mana-mana teks di atas untuk sunting sebelum hantar.",
    politeHint: "Langkah selamat pertama: tanya HR, majikan, atau sokongan dengan sopan dahulu sebelum aduan rasmi.",
    sample: "Lengkapkan nama penuh anda dan nama majikan/klien/syarikat di atas sebelum menghantar.",
    gmail: "Hantar melalui Gmail",
    wa: "Hantar Langkah 1 via WhatsApp",
    portal: "Salin & Buka Portal Rasmi",
    copyDraft: "Salin Draf",
    copiedDraft: "Disalin ✓",
    mTitle: "Semak sebelum hantar",
    mCheck: "Saya telah menyemak bahawa semua butiran dan jumlah adalah betul",
    cancel: "Batal",
    go: "Teruskan",
    you: "Anda",
    typingMsg: "Hakku sedang menyemak…",
    progressLabel: "Butiran kes",
    drafting: "Sedang ditulis",
    ready: "Sedia untuk disemak",
    liveAi: "YTL ILMU Langsung",
    demoAi: "Peraturan Hakku (Demo)",
    micNo: "Mikrofon tidak disokong atau tidak dibenarkan di sini — sila taip di bawah.",
    mGmail: "Ini akan menyalin draf anda dan membuka Gmail dengan draf sedia ada. Anda sendiri yang tekan hantar.",
    mPortal: "Ini akan menyalin laporan anda dan membuka portal rasmi agensi berkaitan di tab baharu. Anda log masuk dan hantar sendiri.",
    mWa: "Ini akan membuka WhatsApp dengan mesej sopan Langkah 1 anda.",
    sentGmail: "Gmail dibuka dan draf telah disalin ke papan klip.",
    sentPortal: "Laporan disalin dan portal agensi dibuka.",
    sentWa: "WhatsApp dibuka dengan mesej Langkah 1 anda.",
    msgLabel: "Mesej",
    speakLabel: "Bercakap",
    closeLabel: "Tutup",
    dismissWarn: "Tutup amaran",
    repCardTitle: "Laporan Aduan",
    tabChat: "Sembang",
    tabReportShort: "Laporan",
    statusFormal: "Aduan Rasmi",
    statusBrief: "Ringkasan Pematuhan",
    statusCheck: "Semakan Status",
    condSuffix: "bersyarat",
    namesReady: "Lengkap",
    namesMissing: "Isi nama",
    checkedLabel: "disemak",
    otherChip: "Lain-lain — Taip sendiri",
    otherHint: "Taip jawapan anda sendiri di bawah (jumlah tepat, jam, atau situasi anda) dan tekan Hantar.",
    st: {
      greet: "Alu-aluan",
      listen: "Dengar",
      ask: "Sahkan kes",
      law: "Semak akta",
      calc: "Kira RM",
      write: "Tulis draf",
      confirm: "Semakan anda",
    },
    pill: {
      greet: "Sedia membantu",
      listen: "Memahami kes anda",
      ask: "Perlukan satu butiran",
      law: "Menyemak undang-undang",
      calc: "Mengira jumlah RM",
      write: "Menulis laporan anda",
      confirm: "Menunggu semakan anda",
    },
  },
} as const;

const fmtRm = (n: number) =>
  `RM${n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function VirtualStaffApp() {
  const [lang, setLang] = useState<StaffLang>("en");
  const [sceneState, setSceneState] = useState<StaffSceneState>("greet");
  const [reachedIdx, setReachedIdx] = useState(0);
  const [working, setWorking] = useState(false);
  const [talking, setTalking] = useState(false);
  const [sideOpen, setSideOpen] = useState(true);
  const [voiceOn, setVoiceOn] = useState(false);
  const [repOpen, setRepOpen] = useState(false);
  const [repTab, setRepTab] = useState<"official" | "polite">("official");
  const [repReady, setRepReady] = useState(false);
  const [revealedBlocks, setRevealedBlocks] = useState(0);

  const [liveConfigured, setLiveConfigured] = useState(false);
  const [activeExecMode, setActiveExecMode] = useState<"live" | "demo">("demo");
  const [category, setCategory] = useState<StaffCategory | null>(null);
  const [scenarioLabel, setScenarioLabel] = useState<string>("");
  const [collectedSummary, setCollectedSummary] = useState<StaffSummaryChip[]>([]);
  const [progress, setProgress] = useState<{ answered: number; total: number }>({
    answered: 0,
    total: 5,
  });
  const [facts, setFacts] = useState<StaffCaseFacts>({});
  const [history, setHistory] = useState<StaffHistoryItem[]>([]);
  const [captions, setCaptions] = useState<CaptionEntry[]>(() => [
    { who: "h", text: getStaffGreeting("en").greetingText },
  ]);
  const [chips, setChips] = useState<string[]>(() => getStaffGreeting("en").chips);
  const [inputVal, setInputVal] = useState("");
  const [dynamicPlaceholder, setDynamicPlaceholder] = useState("");
  const [inlineWarning, setInlineWarning] = useState("");
  const [customPromptHint, setCustomPromptHint] = useState(false);
  const [busy, setBusy] = useState(false);

  const [report, setReport] = useState<StaffReportData | null>(null);
  const [editedReport, setEditedReport] = useState<EditableReportFields | null>(null);
  const [checkedEvidence, setCheckedEvidence] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [politeDraft, setPoliteDraft] = useState("");
  const [calcDisplay, setCalcDisplay] = useState("RM 0.00");
  const [toastMsg, setToastMsg] = useState("");
  const [actionResult, setActionResult] = useState("");
  const [modalAction, setModalAction] = useState<"gmail" | "portal" | "wa" | null>(null);
  const [modalChecked, setModalChecked] = useState(false);
  const [recording, setRecording] = useState(false);

  const runIdRef = useRef(0);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const capsRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const customDetailIdxRef = useRef<Set<number>>(new Set());
  const customPoliteRef = useRef(false);

  useEffect(() => {
    const scrollBottom = () => {
      const el = capsRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    };
    scrollBottom();
    const raf = window.requestAnimationFrame(scrollBottom);
    return () => window.cancelAnimationFrame(raf);
  }, [captions, chips, busy, inlineWarning]);

  const t = UI_TEXT[lang];

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      setSideOpen(false);
    }
    callStaffHealth()
      .then((h) => {
        setLiveConfigured(Boolean(h.liveIlmuConfigured));
        setActiveExecMode(h.liveIlmuConfigured ? "live" : "demo");
      })
      .catch(() => {
        setLiveConfigured(false);
      });
  }, []);

  function showToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(""), 3600);
  }

  function advanceScene(next: StaffSceneState, isWorking: boolean) {
    setSceneState(next);
    setWorking(isWorking);
    const idx = STEP_KEYS.indexOf(next);
    setReachedIdx((prev) => (idx > prev ? idx : prev));
  }

  function speakText(text: string, targetLang: StaffLang) {
    setTalking(true);
    let finished = false;
    const stopTalk = () => {
      finished = true;
      setTalking(false);
    };
    if (voiceOn && typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = targetLang === "ms" ? "ms-MY" : "en-GB";
        u.onend = stopTalk;
        window.speechSynthesis.speak(u);
      } catch {
        // Ignore browser autoplay restrictions silently
      }
    }
    window.setTimeout(() => {
      if (!finished) setTalking(false);
    }, Math.min(6500, Math.max(1200, text.length * 50)));
  }

  function resetCase(targetLang: StaffLang = lang) {
    runIdRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    const g = getStaffGreeting(targetLang);
    setBusy(false);
    setSceneState("greet");
    setWorking(false);
    setReachedIdx(0);
    setCategory(null);
    setScenarioLabel("");
    setCollectedSummary([]);
    setProgress({ answered: 0, total: 5 });
    setFacts({});
    setHistory([]);
    setCaptions([{ who: "h", text: g.greetingText }]);
    setChips(g.chips);
    setDynamicPlaceholder("");
    setInlineWarning("");
    setCustomPromptHint(false);
    setReport(null);
    setEditedReport(null);
    setCheckedEvidence({});
    setCopied(false);
    customDetailIdxRef.current = new Set();
    customPoliteRef.current = false;
    setPoliteDraft("");
    setRepOpen(false);
    setRepReady(false);
    setRevealedBlocks(0);
    setCalcDisplay("RM 0.00");
    setActionResult("");
    setActiveExecMode(liveConfigured ? "live" : "demo");
  }

  function switchLanguage(nextLang: StaffLang) {
    setLang(nextLang);
    if (history.length === 0 && !report) {
      resetCase(nextLang);
    }
  }

  async function submitUserMessage(rawText: string) {
    const clean = rawText.trim();
    if (!clean || busy) return;

    const myRun = ++runIdRef.current;
    const ok = () => myRun === runIdRef.current;

    setBusy(true);
    setInputVal("");
    setChips([]);
    setInlineWarning("");
    setCustomPromptHint(false);
    setActionResult("");

    const nextHistory: StaffHistoryItem[] = [...history, { role: "user", text: clean }];
    setHistory(nextHistory);
    setCaptions((prev) => [...prev, { who: "u", text: clean }]);
    advanceScene("listen", true);

    const res = await callStaffTurn({
      lang,
      userInput: clean,
      category,
      facts,
      history: recentStaffHistory(history),
    });
    if (!ok()) return;

    setActiveExecMode(res.executionMode);
    if (res.fallbackNotice) {
      showToast(res.fallbackNotice);
    }
    if (res.inputWarning) {
      setInlineWarning(res.inputWarning);
    }

    setCategory(res.category);
    setScenarioLabel(res.categoryLabel);
    setCollectedSummary(res.collectedSummary ?? []);
    setProgress(res.progress ?? { answered: 0, total: 5 });
    setFacts(res.facts);
    if (res.inputPlaceholder) {
      setDynamicPlaceholder(res.inputPlaceholder);
    }

    if (res.action === "ask") {
      if (res.pendingCorrection) {
        // The displayed draft was calculated from an earlier confirmed value.
        // Remove it until the correction is clarified so it cannot be submitted.
        setReport(null);
        setEditedReport(null);
        setPoliteDraft("");
        setRepReady(false);
        setRepOpen(false);
        setCheckedEvidence({});
        setCopied(false);
      }
      advanceScene("ask", false);
      setCaptions((prev) => [...prev, { who: "h", text: res.replyText }]);
      setHistory([...nextHistory, { role: "assistant", text: res.replyText }]);
      setChips(res.quickChips);
      speakText(res.replyText, lang);
      setBusy(false);
      window.requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }

    // action === "resolve"
    if (res.report && res.narration) {
      setCalcDisplay(res.narration.calcDisplay);
      setReport(res.report);
      setCheckedEvidence({});
      setCopied(false);
      setEditedReport({
        agency: res.report.agency,
        dateStr: res.report.dateStr,
        complainant: res.report.complainantPlaceholder,
        counterparty: res.report.counterparty,
        subject: res.report.subject,
        detailsParagraphs: [...res.report.detailsParagraphs],
        provisions: [...res.report.provisions],
        lineItemLabels: res.report.lineItems.map((it) => it.label),
        evidenceChecklist: [...res.report.evidenceChecklist],
        declaration: res.report.declaration,
      });
      customDetailIdxRef.current = new Set();
      customPoliteRef.current = false;
      setPoliteDraft(res.report.politeStep1Message);

      advanceScene("law", true);
      setCaptions((prev) => [...prev, { who: "h", text: res.narration!.checkingText }]);
      speakText(res.narration.checkingText, lang);
      await sleep(1300);
      if (!ok()) return;

      setCaptions((prev) => [...prev, { who: "h", text: res.narration!.lawText }]);
      speakText(res.narration.lawText, lang);
      await sleep(2200);
      if (!ok()) return;

      advanceScene("calc", true);
      setCaptions((prev) => [...prev, { who: "h", text: res.narration!.calcText }]);
      speakText(res.narration.calcText, lang);
      await sleep(2000);
      if (!ok()) return;

      advanceScene("write", true);
      setRepReady(false);
      setRevealedBlocks(0);
      setRepOpen(true);
      setCaptions((prev) => [...prev, { who: "h", text: res.narration!.writingText }]);
      speakText(res.narration.writingText, lang);

      for (let b = 1; b <= 6; b++) {
        await sleep(420);
        if (!ok()) return;
        setRevealedBlocks(b);
      }

      setRepReady(true);
      advanceScene("confirm", false);
      setCaptions((prev) => [...prev, { who: "h", text: res.narration!.doneText }]);
      speakText(res.narration.doneText, lang);
      setHistory([...nextHistory, { role: "assistant", text: res.narration.doneText }]);
    }

    setBusy(false);
  }

  function handleMicClick() {
    if (typeof window === "undefined") return;
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      showToast(t.micNo);
      return;
    }
    try {
      const rec = new SR();
      rec.lang = lang === "ms" ? "ms-MY" : "en-MY";
      rec.interimResults = true;
      let latest = "";
      rec.onresult = (ev) => {
        let s = "";
        for (let i = 0; i < ev.results.length; i++) {
          s += ev.results[i][0].transcript;
        }
        latest = s;
        setInputVal(s);
      };
      rec.onerror = () => {
        showToast(t.micNo);
      };
      rec.onend = () => {
        setRecording(false);
        recRef.current = null;
        if (latest.trim()) {
          submitUserMessage(latest.trim());
        }
      };
      recRef.current = rec;
      setRecording(true);
      advanceScene("listen", true);
      rec.start();
    } catch {
      recRef.current = null;
      setRecording(false);
      showToast(t.micNo);
    }
  }

  function handleQuickCounterpartyChange(nextRaw: string) {
    if (!report || !editedReport) return;
    const token = report.counterparty;
    const replacement = nextRaw.trim() || token;
    setEditedReport((prev) => {
      if (!prev) return prev;
      const nextDetails = prev.detailsParagraphs.map((p, idx) => {
        if (customDetailIdxRef.current.has(idx)) return p;
        const base = report.detailsParagraphs[idx] ?? p;
        return base.includes(token) ? base.split(token).join(replacement) : p;
      });
      return {
        ...prev,
        counterparty: nextRaw.trim() ? nextRaw : token,
        detailsParagraphs: nextDetails,
      };
    });
    if (!customPoliteRef.current && report.politeStep1Message.includes(token)) {
      setPoliteDraft(report.politeStep1Message.split(token).join(replacement));
    }
  }

  function extractEditableReportText(): string {
    if (repTab === "polite") return politeDraft;
    if (report && editedReport) {
      const rl = REPORT_LABELS[report.lang];
      const lines: string[] = [
        report.title,
        "",
        `${rl.to}: ${editedReport.agency}`,
        `${rl.date}: ${editedReport.dateStr}`,
        `${report.complainantLabel}: ${editedReport.complainant}`,
        `${report.counterpartyLabel}: ${editedReport.counterparty}`,
        "",
        `${rl.subject}:`,
        editedReport.subject,
        "",
        `${rl.details}:`,
        ...editedReport.detailsParagraphs,
        "",
        `${rl.provisions}:`,
        ...editedReport.provisions.map((pv) => `- ${pv}`),
        "",
        `${rl.claims}:`,
        ...report.lineItems.map((it, idx) => `- ${editedReport.lineItemLabels[idx] ?? it.label}: ${fmtRm(it.amountRm)}`),
        `${rl.confirmed}: ${fmtRm(report.confirmedTotalRm)}`,
        ...(report.conditionalTotalRm > 0 ? [`${rl.conditional}: ${fmtRm(report.conditionalTotalRm)}`] : []),
        "",
        `${rl.evidence}:`,
        ...editedReport.evidenceChecklist.map((ev) => `- ${ev}`),
        "",
        `${rl.declaration}:`,
        editedReport.declaration,
      ];
      return lines.join("\n").trim();
    }
    if (paperRef.current) {
      return paperRef.current.innerText.replace(/\n{3,}/g, "\n\n").trim();
    }
    if (!report) return "";
    return `${report.subject}\n\n${report.detailsParagraphs.join("\n\n")}`;
  }

  async function executeModalSend() {
    if (!report || !modalAction) return;
    const textBody = extractEditableReportText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(textBody);
      }
    } catch {
      // Clipboard may require HTTPS/focus; open target link anyway
    }

    if (modalAction === "gmail") {
      const to = encodeURIComponent(report.emailTo || "");
      const su = encodeURIComponent(editedReport?.subject ?? report.subject);
      const body = encodeURIComponent(textBody);
      window.open(
        `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${body}`,
        "_blank",
        "noopener,noreferrer"
      );
      setActionResult(t.sentGmail);
    } else if (modalAction === "wa") {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(politeDraft)}`,
        "_blank",
        "noopener,noreferrer"
      );
      setActionResult(t.sentWa);
    } else if (modalAction === "portal") {
      window.open(report.officialUrl, "_blank", "noopener,noreferrer");
      setActionResult(t.sentPortal);
    }
    setModalAction(null);
  }

  async function handleCopyDraft() {
    if (!report) return;
    const textBody = extractEditableReportText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(textBody);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(t.editHint);
    }
  }

  const lawBookText = report?.lawBookLabel ?? "Akta Kerja 1955";

  return (
    <div
      className={`vs-app${sideOpen ? "" : " noside"}${repOpen ? " rep-on" : ""}`}
    >
      <header className="vs-top">
        <button
          type="button"
          className="vs-tbtn"
          aria-pressed={sideOpen}
          aria-label={t.steps}
          title={t.steps}
          onClick={() => setSideOpen((v) => !v)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>{t.steps}</span>
        </button>

        <div className="vs-brand">
          <i>H</i>
          Hakku <small>{t.tag}</small>
        </div>

        <span
          className={`vs-ai-badge vs-ai-top${activeExecMode === "live" ? " live" : ""}`}
          title="AI & statutory mode"
        >
          <span className="vs-ai-dot" aria-hidden="true" />
          <span>{activeExecMode === "live" ? t.liveAi : t.demoAi}</span>
        </span>

        <button
          type="button"
          className="vs-tbtn"
          aria-pressed={voiceOn}
          aria-label={voiceOn ? t.voiceOn : t.voiceOff}
          title={voiceOn ? t.voiceOn : t.voiceOff}
          onClick={() => {
            const next = !voiceOn;
            setVoiceOn(next);
            if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
              try {
                window.speechSynthesis.cancel();
              } catch {
                // ignore
              }
            }
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 9v6h4l5 4V5L8 9z" />
            <path d="M16 9a4 4 0 0 1 0 6" />
          </svg>
          <span>{voiceOn ? t.voiceOn : t.voiceOff}</span>
        </button>

        <button
          type="button"
          className="vs-tbtn"
          aria-pressed={repOpen}
          aria-label={t.report}
          title={t.report}
          onClick={() => setRepOpen((v) => !v)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M6 3h9l4 4v14H6z" />
            <path d="M9 12h7M9 16h7" />
          </svg>
          <span>{t.report}</span>
        </button>

        <div className="vs-lang" role="group" aria-label="Language">
          <button
            type="button"
            aria-pressed={lang === "en"}
            onClick={() => switchLanguage("en")}
          >
            EN
          </button>
          <button
            type="button"
            aria-pressed={lang === "ms"}
            onClick={() => switchLanguage("ms")}
          >
            BM
          </button>
        </div>
      </header>

      {report ? (
        <div className="vs-mobile-switch" role="tablist" aria-label={t.repH}>
          <button
            type="button"
            role="tab"
            aria-selected={!repOpen}
            className={!repOpen ? "active" : ""}
            onClick={() => setRepOpen(false)}
          >
            {t.tabChat}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={repOpen}
            className={repOpen ? "active" : ""}
            onClick={() => setRepOpen(true)}
          >
            <span className={`vs-mswitch-dot${repReady ? " ready" : ""}`} aria-hidden="true" />
            {`${t.tabReportShort} · ${fmtRm(report.confirmedTotalRm)}`}
          </button>
        </div>
      ) : null}

      <div className="vs-main">
        <nav className="vs-side" aria-label={t.sideH}>
          <div className="vs-side-head">
            <h2>{t.sideH}</h2>
            <button
              type="button"
              className="vs-side-close"
              aria-label={t.closeLabel}
              onClick={() => setSideOpen(false)}
            >
              ×
            </button>
          </div>
          <p className="vs-hint">{t.sideHint}</p>
          <div>
            {STEP_KEYS.map((k, i) => (
              <button
                key={k}
                type="button"
                className={`vs-step${k === sceneState ? " cur" : ""}${
                  i < reachedIdx && k !== sceneState ? " done" : ""
                }`}
                onClick={() => {
                  setSceneState(k);
                  if (typeof window !== "undefined" && window.innerWidth <= 900) {
                    setSideOpen(false);
                  }
                }}
              >
                <span className="vs-dot">
                  {i < reachedIdx && k !== sceneState ? "✓" : i + 1}
                </span>
                {t.st[k]}
              </button>
            ))}
          </div>

          {collectedSummary.length > 0 ? (
            <div className="vs-collected">
              <div className="vs-collected-head">
                <span>{lang === "en" ? "Details Confirmed" : "Butiran Disahkan"}</span>
                <span>
                  {progress.answered}/{progress.total}
                </span>
              </div>
              <div className="vs-collected-list">
                {collectedSummary.map((item) => (
                  <div key={item.label} className="vs-collected-row">
                    <span>{item.label}</span>
                    <b>{item.value}</b>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="vs-side-links">
            <span
              className={`vs-ai-badge vs-ai-side${activeExecMode === "live" ? " live" : ""}`}
              title="AI & statutory mode"
            >
              <span className="vs-ai-dot" aria-hidden="true" />
              <span>{activeExecMode === "live" ? t.liveAi : t.demoAi}</span>
            </span>
            <button
              type="button"
              className="vs-newc"
              onClick={() => resetCase(lang)}
            >
              {t.newc}
            </button>
            <div className="vs-quicklinks">
              <Link href="/tanya">/tanya</Link>
              <Link href="/lapor">/lapor</Link>
              <Link href="/classic">/classic</Link>
            </div>
          </div>
        </nav>

        <section className="vs-stage">
          <div
            className={`vs-scene${talking ? " talk" : ""}`}
            data-s={sceneState}
          >
            <div className="vs-stage-bar">
              <div className={`vs-pill${working ? "" : " idle"}`}>
                <span className="vs-dots">
                  <b />
                  <b />
                  <b />
                </span>
                <span>{t.pill[sceneState]}</span>
              </div>

              {scenarioLabel ? (
                <div className="vs-scenario-tag">{scenarioLabel}</div>
              ) : null}
            </div>
            <svg
              viewBox="0 0 900 340"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="The Hakku virtual staff helper at a desk"
            >
              <defs>
                <linearGradient id="vsWall" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#f3f7ff" />
                  <stop offset="1" stopColor="#dbe7ff" />
                </linearGradient>
              </defs>
              <rect width="900" height="340" fill="url(#vsWall)" />
              <rect
                x="680"
                y="34"
                width="150"
                height="96"
                rx="12"
                fill="#fff"
                stroke="#bcd0f7"
                strokeWidth="3"
              />
              <line
                x1="755"
                y1="34"
                x2="755"
                y2="130"
                stroke="#bcd0f7"
                strokeWidth="3"
              />
              <line
                x1="680"
                y1="82"
                x2="830"
                y2="82"
                stroke="#bcd0f7"
                strokeWidth="3"
              />
              <rect
                x="108"
                y="44"
                width="168"
                height="72"
                rx="12"
                fill="#fff"
                stroke="#bcd0f7"
                strokeWidth="3"
              />
              <text
                x="192"
                y="80"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="19"
                fontWeight="800"
                fill="#1f4fd8"
              >
                Hakku
              </text>
              <path
                d="M386 300 Q386 196 450 192 Q514 196 514 300 Z"
                fill="#1f4fd8"
              />
              <path d="M430 196 L450 226 L470 196" fill="#fff" />
              <rect x="466" y="236" width="36" height="22" rx="5" fill="#fff" />
              <text
                x="484"
                y="251"
                textAnchor="middle"
                fontSize="9"
                fontWeight="800"
                fill="#1f4fd8"
              >
                Hakku
              </text>
              <g id="vs-head">
                <rect x="440" y="168" width="20" height="26" fill="#c98b5f" />
                <circle cx="450" cy="134" r="42" fill="#e0a678" />
                <path
                  d="M408 128 Q412 86 452 90 Q490 90 492 128 Q480 108 452 110 Q428 110 408 128Z"
                  fill="#0a1b45"
                />
                <g id="vs-blink">
                  <circle cx="435" cy="136" r="4.5" fill="#0a1b45" />
                  <circle cx="465" cy="136" r="4.5" fill="#0a1b45" />
                </g>
                <path
                  id="vs-smile"
                  d="M438 154 Q450 162 462 154"
                  fill="none"
                  stroke="#0a1b45"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <ellipse id="vs-mo" cx="450" cy="156" rx="8" ry="6" fill="#0a1b45" />
              </g>
              <rect x="0" y="262" width="900" height="78" fill="#1f4fd8" />
              <rect x="0" y="256" width="900" height="10" fill="#143aa8" />
              <g className="pp p-listen">
                <path
                  className="wave"
                  d="M502 122 q10 13 0 26 M514 114 q16 21 0 42"
                  fill="none"
                  stroke="#1f4fd8"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </g>
              <g className="pp p-ask">
                <circle cx="512" cy="88" r="18" fill="#1f4fd8" />
                <text
                  x="512"
                  y="95"
                  textAnchor="middle"
                  fontSize="20"
                  fontWeight="800"
                  fill="#fff"
                >
                  ?
                </text>
              </g>
              <g className="pp p-law">
                <path
                  d="M340 258 L386 250 L432 258 L432 234 L386 226 L340 234Z"
                  fill="#fff"
                  stroke="#0a1b45"
                  strokeWidth="2.5"
                />
                <line
                  x1="386"
                  y1="226"
                  x2="386"
                  y2="250"
                  stroke="#0a1b45"
                  strokeWidth="2.5"
                />
                <path
                  id="vs-page"
                  d="M386 226 L428 234 L428 254 L386 248Z"
                  fill="#dbe7ff"
                  stroke="#0a1b45"
                  strokeWidth="2"
                />
                <rect x="316" y="198" width="140" height="20" rx="10" fill="#fff" />
                <text
                  x="386"
                  y="212"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="700"
                  fill="#1f4fd8"
                >
                  {lawBookText}
                </text>
              </g>
              <g className="pp p-calc">
                <rect x="344" y="210" width="76" height="48" rx="7" fill="#0a1b45" />
                <rect x="350" y="216" width="64" height="14" rx="3" fill="#dbe7ff" />
                <text
                  x="410"
                  y="227"
                  textAnchor="end"
                  fontSize="8.5"
                  fontWeight="800"
                  fill="#0a1b45"
                >
                  {calcDisplay}
                </text>
                <g fill="#6d93ff">
                  <rect x="354" y="236" width="9" height="6" rx="1" />
                  <rect x="368" y="236" width="9" height="6" rx="1" />
                  <rect x="382" y="236" width="9" height="6" rx="1" />
                  <rect x="396" y="236" width="9" height="6" rx="1" />
                  <rect x="354" y="246" width="9" height="6" rx="1" />
                  <rect x="368" y="246" width="9" height="6" rx="1" />
                  <rect x="382" y="246" width="9" height="6" rx="1" />
                  <rect x="396" y="246" width="9" height="6" rx="1" />
                </g>
              </g>
              <g className="pp p-write">
                <path
                  d="M352 258 L444 258 L454 232 L362 232Z"
                  fill="#fff"
                  stroke="#0a1b45"
                  strokeWidth="2"
                />
                <line
                  className="ink"
                  x1="370"
                  y1="242"
                  x2="430"
                  y2="242"
                  stroke="#1f4fd8"
                  strokeWidth="2.5"
                />
                <line
                  className="ink"
                  x1="366"
                  y1="250"
                  x2="420"
                  y2="250"
                  stroke="#1f4fd8"
                  strokeWidth="2.5"
                />
                <g id="vs-pen">
                  <line
                    x1="440"
                    y1="252"
                    x2="458"
                    y2="218"
                    stroke="#0a1b45"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                </g>
              </g>
              <g className="pp p-confirm">
                <rect
                  x="522"
                  y="94"
                  width="128"
                  height="146"
                  rx="10"
                  fill="#fff"
                  stroke="#bcd0f7"
                  strokeWidth="2.5"
                />
                <text
                  x="586"
                  y="118"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="800"
                  fill="#0a1b45"
                >
                  {t.repCardTitle}
                </text>
                <line
                  x1="538"
                  y1="132"
                  x2="634"
                  y2="132"
                  stroke="#dbe7ff"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <line
                  x1="538"
                  y1="146"
                  x2="620"
                  y2="146"
                  stroke="#dbe7ff"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <line
                  x1="538"
                  y1="160"
                  x2="628"
                  y2="160"
                  stroke="#dbe7ff"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <rect x="538" y="178" width="96" height="40" rx="10" fill="#1f4fd8" />
                <text
                  x="586"
                  y="203"
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill="#fff"
                >
                  {t.b3}
                </text>
              </g>
              <g className="pp p-greet">
                <path
                  d="M492 204 L530 212"
                  fill="none"
                  stroke="#1f4fd8"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
                <g id="vs-wave-forearm">
                  <path
                    d="M530 212 L534 156"
                    fill="none"
                    stroke="#1f4fd8"
                    strokeWidth="18"
                    strokeLinecap="round"
                  />
                  <ellipse cx="534" cy="153" rx="7" ry="4" fill="#c98b5f" />
                  <rect x="524" y="135" width="20" height="19" rx="8" fill="#e0a678" />
                  <rect x="525" y="121" width="4.2" height="17" rx="2.1" fill="#e0a678" />
                  <rect x="530.2" y="118" width="4.2" height="19" rx="2.1" fill="#e0a678" />
                  <rect x="535.4" y="120" width="4.2" height="18" rx="2.1" fill="#e0a678" />
                  <rect x="540.4" y="124" width="3.8" height="15" rx="1.9" fill="#e0a678" />
                  <rect
                    x="517"
                    y="137"
                    width="10"
                    height="4.5"
                    rx="2.2"
                    transform="rotate(-32 522 140)"
                    fill="#e0a678"
                  />
                  <path
                    d="M551 128 Q559 138 551 148 M558 124 Q568 138 558 152"
                    fill="none"
                    stroke="#1f4fd8"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    opacity="0.55"
                  />
                </g>
              </g>
              <g id="vs-arm">
                <path
                  d="M490 205 Q520 232 490 262"
                  fill="none"
                  stroke="#1f4fd8"
                  strokeWidth="20"
                  strokeLinecap="round"
                />
                <circle cx="490" cy="264" r="10" fill="#e0a678" />
              </g>
            </svg>
          </div>

          <div className="vs-chat-panel">
            {collectedSummary.length > 0 ? (
              <div className="vs-progress-strip">
                <div className="vs-progress-top">
                  <span className="vs-progress-label">{t.progressLabel}</span>
                  <div className="vs-progress-track" aria-hidden="true">
                    <div
                      className="vs-progress-fill"
                      style={{
                        width: `${Math.min(100, Math.round((progress.answered / Math.max(1, progress.total)) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="vs-progress-count">
                    {progress.answered}/{progress.total}
                  </span>
                </div>
                <div className="vs-summary-pills">
                  {collectedSummary.map((item) => (
                    <span key={item.label} className="vs-sum-pill">
                      <span>{item.label}:</span> <b>{item.value}</b>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="vs-chat-messages" ref={capsRef} aria-live="polite">
              {captions.map((c, idx) => (
                <div key={idx} className={`vs-cap ${c.who}`}>
                  {c.who === "h" ? (
                    <span className="vs-cap-avatar" aria-hidden="true">
                      H
                    </span>
                  ) : null}
                  <div className="vs-cap-body">
                    <b>{c.who === "h" ? "Hakku" : t.you}</b>
                    <div className="vs-cap-text">{c.text}</div>
                  </div>
                </div>
              ))}
              {busy ? (
                <div className="vs-cap h vs-cap-typing">
                  <span className="vs-cap-avatar" aria-hidden="true">
                    H
                  </span>
                  <div className="vs-cap-body">
                    <b>Hakku</b>
                    <div className="vs-cap-text">
                      <span className="vs-typing-dots" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>{t.typingMsg}</span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {inlineWarning ? (
              <div className="vs-inline-warn" role="alert">
                <span className="vs-inline-warn-text">{inlineWarning}</span>
                <button
                  type="button"
                  className="vs-inline-warn-close"
                  aria-label={t.dismissWarn}
                  onClick={() => setInlineWarning("")}
                >
                  ×
                </button>
              </div>
            ) : null}

            {chips.length > 0 ? (
              <div className="vs-chips-dock">
                <div className="vs-chips">
                  {chips.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="vs-chip"
                      disabled={busy}
                      onClick={() => submitUserMessage(c)}
                    >
                      {c}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`vs-chip vs-chip-other${customPromptHint ? " active" : ""}`}
                    disabled={busy}
                    aria-pressed={customPromptHint}
                    onClick={() => {
                      setCustomPromptHint(true);
                      inputRef.current?.focus();
                      inputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    <span>{t.otherChip}</span>
                  </button>
                </div>
                {customPromptHint ? (
                  <div className="vs-other-hint">{t.otherHint}</div>
                ) : null}
              </div>
            ) : null}

            <form
              className="vs-comp"
              onSubmit={(e) => {
                e.preventDefault();
                submitUserMessage(inputVal);
              }}
            >
              <div className={`vs-box${customPromptHint ? " vs-box-highlight" : ""}`}>
                <input
                  ref={inputRef}
                  type="text"
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  placeholder={dynamicPlaceholder || t.ph}
                  aria-label={t.msgLabel}
                  disabled={busy}
                />
                <button
                  type="button"
                  className={`vs-mic-inline${recording ? " on" : ""}`}
                  aria-pressed={recording}
                  aria-label={t.speakLabel}
                  title={t.speakLabel}
                  onClick={handleMicClick}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  >
                    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                </button>
                <button className="vs-send" type="submit" disabled={busy || !inputVal.trim()}>
                  {t.send}
                </button>
              </div>
            </form>
          </div>
        </section>

        <aside className="vs-rep" aria-label={t.repH}>
          <div className="vs-rhead">
            <h2>{t.repH}</h2>
            <span className={`vs-badge${repReady ? " ok" : ""}`}>
              {repReady ? t.ready : t.drafting}
            </span>
            <button
              type="button"
              className="vs-x"
              aria-label={t.closeLabel}
              onClick={() => setRepOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="vs-rtabs" role="tablist" aria-label={t.repH}>
            <button
              type="button"
              role="tab"
              aria-selected={repTab === "official"}
              className={`vs-rtab${repTab === "official" ? " active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setRepTab("official")}
            >
              {t.tabOfficial}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={repTab === "polite"}
              className={`vs-rtab${repTab === "polite" ? " active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setRepTab("polite")}
            >
              {t.tabPolite}
            </button>
          </div>

          <div className="vs-rbody">
            {report && editedReport ? (
              (() => {
                const rl = REPORT_LABELS[report.lang];
                const isPartyPlaceholder = editedReport.counterparty === report.counterparty && /^\[/.test(report.counterparty);
                const isNamePlaceholder = editedReport.complainant === report.complainantPlaceholder && /^\[/.test(report.complainantPlaceholder);
                const namesComplete = !isNamePlaceholder && !isPartyPlaceholder;
                const statusClass = report.isFormalComplaint
                  ? "formal"
                  : category === "sme"
                    ? "brief"
                    : "check";
                const statusLabel = report.isFormalComplaint
                  ? t.statusFormal
                  : category === "sme"
                    ? t.statusBrief
                    : t.statusCheck;
                const checkedCount = editedReport.evidenceChecklist.filter((_, idx) => Boolean(checkedEvidence[idx])).length;
                return (
                  <>
                    <div className="vs-rep-hero">
                      <div className="vs-rep-hero-top">
                        <span className={`vs-rep-status ${statusClass}`}>{statusLabel}</span>
                        {report.conditionalTotalRm > 0 ? (
                          <span className="vs-rep-cond-pill">
                            {`+ ${fmtRm(report.conditionalTotalRm)} ${t.condSuffix}`}
                          </span>
                        ) : null}
                      </div>
                      <div className="vs-rep-hero-amt">{fmtRm(report.confirmedTotalRm)}</div>
                      <div className="vs-rep-hero-agency">{editedReport.agency}</div>
                    </div>

                    {repTab === "official" ? (
                      <>
                        <div className="vs-quickfill">
                          <div className="vs-quickfill-top">
                            <span className="vs-quickfill-head">{rl.fillNames}</span>
                            <span className={`vs-qf-pill${namesComplete ? " ok" : ""}`}>
                              {namesComplete ? t.namesReady : t.namesMissing}
                            </span>
                          </div>
                          <div className="vs-quickfill-grid">
                            <label>
                              <span>{report.complainantLabel}</span>
                              <input
                                type="text"
                                value={isNamePlaceholder ? "" : editedReport.complainant}
                                placeholder={rl.yourNamePh}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setEditedReport((prev) =>
                                    prev ? { ...prev, complainant: v.trim() ? v : report.complainantPlaceholder } : prev
                                  );
                                }}
                              />
                            </label>
                            <label>
                              <span>{report.counterpartyLabel}</span>
                              <input
                                type="text"
                                value={isPartyPlaceholder ? "" : editedReport.counterparty}
                                placeholder={report.counterparty}
                                onChange={(e) => handleQuickCounterpartyChange(e.target.value)}
                              />
                            </label>
                          </div>
                        </div>

                        <div className="vs-paper" ref={paperRef}>
                          <h3>{report.title}</h3>
                          <div className={`vs-blk${revealedBlocks >= 1 ? " in" : ""}`}>
                            <dl className="vs-kv">
                              <dt>{rl.to}</dt>
                              <dd
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => {
                                  const txt = e.currentTarget.textContent ?? "";
                                  setEditedReport((prev) => (prev ? { ...prev, agency: txt } : prev));
                                }}
                              >
                                {editedReport.agency}
                              </dd>
                              <dt>{rl.date}</dt>
                              <dd
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => {
                                  const txt = e.currentTarget.textContent ?? "";
                                  setEditedReport((prev) => (prev ? { ...prev, dateStr: txt } : prev));
                                }}
                              >
                                {editedReport.dateStr}
                              </dd>
                              <dt>{report.complainantLabel}</dt>
                              <dd
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => {
                                  const txt = e.currentTarget.textContent ?? "";
                                  setEditedReport((prev) => (prev ? { ...prev, complainant: txt } : prev));
                                }}
                              >
                                {editedReport.complainant}
                              </dd>
                              <dt>{report.counterpartyLabel}</dt>
                              <dd
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => {
                                  const txt = e.currentTarget.textContent ?? "";
                                  handleQuickCounterpartyChange(txt);
                                }}
                              >
                                {editedReport.counterparty}
                              </dd>
                            </dl>
                          </div>

                          <div className={`vs-blk${revealedBlocks >= 2 ? " in" : ""}`}>
                            <h4>{rl.subject}</h4>
                            <div
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={(e) => {
                                const txt = e.currentTarget.textContent ?? "";
                                setEditedReport((prev) => (prev ? { ...prev, subject: txt } : prev));
                              }}
                            >
                              {editedReport.subject}
                            </div>
                          </div>

                          <div className={`vs-blk${revealedBlocks >= 3 ? " in" : ""}`}>
                            <h4>{rl.details}</h4>
                            {editedReport.detailsParagraphs.map((p, i) => (
                              <p
                                key={i}
                                style={{ margin: "0 0 6px" }}
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => {
                                  const txt = e.currentTarget.textContent ?? "";
                                  customDetailIdxRef.current.add(i);
                                  setEditedReport((prev) => {
                                    if (!prev) return prev;
                                    const next = [...prev.detailsParagraphs];
                                    next[i] = txt;
                                    return { ...prev, detailsParagraphs: next };
                                  });
                                }}
                              >
                                {p}
                              </p>
                            ))}
                          </div>

                          <div className={`vs-blk${revealedBlocks >= 4 ? " in" : ""}`}>
                            <h4>{rl.provisions}</h4>
                            <ul>
                              {editedReport.provisions.map((pv, i) => (
                                <li
                                  key={i}
                                  contentEditable
                                  suppressContentEditableWarning
                                  onBlur={(e) => {
                                    const txt = e.currentTarget.textContent ?? "";
                                    setEditedReport((prev) => {
                                      if (!prev) return prev;
                                      const next = [...prev.provisions];
                                      next[i] = txt;
                                      return { ...prev, provisions: next };
                                    });
                                  }}
                                >
                                  {pv}
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className={`vs-blk${revealedBlocks >= 5 ? " in" : ""}`}>
                            <h4>{rl.claims}</h4>
                            <table className="vs-amt">
                              <tbody>
                                {report.lineItems.map((it, i) => (
                                  <tr key={i} className={it.conditional ? "cond" : ""}>
                                    <td
                                      contentEditable
                                      suppressContentEditableWarning
                                      onBlur={(e) => {
                                        const txt = e.currentTarget.textContent ?? "";
                                        setEditedReport((prev) => {
                                          if (!prev) return prev;
                                          const next = [...prev.lineItemLabels];
                                          next[i] = txt;
                                          return { ...prev, lineItemLabels: next };
                                        });
                                      }}
                                    >
                                      {editedReport.lineItemLabels[i] ?? it.label}
                                    </td>
                                    <td>{fmtRm(it.amountRm)}</td>
                                  </tr>
                                ))}
                                <tr className="total">
                                  <td>{rl.confirmed}</td>
                                  <td>{fmtRm(report.confirmedTotalRm)}</td>
                                </tr>
                                {report.conditionalTotalRm > 0 ? (
                                  <tr className="cond">
                                    <td>{rl.conditional}</td>
                                    <td>{fmtRm(report.conditionalTotalRm)}</td>
                                  </tr>
                                ) : null}
                              </tbody>
                            </table>
                          </div>

                          <div className={`vs-blk${revealedBlocks >= 6 ? " in" : ""}`}>
                            <div className="vs-ev-head">
                              <h4>{rl.evidence}</h4>
                              <span className="vs-ev-count">
                                {`${checkedCount}/${editedReport.evidenceChecklist.length} ${t.checkedLabel}`}
                              </span>
                            </div>
                            <ul className="vs-ev-list">
                              {editedReport.evidenceChecklist.map((ev, i) => (
                                <li key={i} className={`vs-ev-row${checkedEvidence[i] ? " checked" : ""}`}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(checkedEvidence[i])}
                                    aria-label={ev}
                                    onChange={(e) =>
                                      setCheckedEvidence((prev) => ({
                                        ...prev,
                                        [i]: e.target.checked,
                                      }))
                                    }
                                  />
                                  <span
                                    contentEditable
                                    suppressContentEditableWarning
                                    onBlur={(e) => {
                                      const txt = e.currentTarget.textContent ?? "";
                                      setEditedReport((prev) => {
                                        if (!prev) return prev;
                                        const next = [...prev.evidenceChecklist];
                                        next[i] = txt;
                                        return { ...prev, evidenceChecklist: next };
                                      });
                                    }}
                                  >
                                    {ev}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <h4 style={{ marginTop: 10 }}>{rl.declaration}</h4>
                            <div
                              contentEditable
                              suppressContentEditableWarning
                              onBlur={(e) => {
                                const txt = e.currentTarget.textContent ?? "";
                                setEditedReport((prev) => (prev ? { ...prev, declaration: txt } : prev));
                              }}
                            >
                              {editedReport.declaration}
                            </div>
                          </div>
                        </div>
                        <p className="vs-rnote">{t.editHint}</p>
                        <p className="vs-rnote">{t.sample}</p>
                      </>
                    ) : (
                      <div className="vs-paper">
                        <h3>{t.tabPolite}</h3>
                        <textarea
                          className="vs-polite-box"
                          value={politeDraft}
                          onChange={(e) => {
                            customPoliteRef.current = true;
                            setPoliteDraft(e.target.value);
                          }}
                        />
                        <p className="vs-rnote">{t.politeHint}</p>
                      </div>
                    )}
                  </>
                );
              })()
            ) : (
              <p className="vs-rnote">
                {lang === "en"
                  ? "Describe your issue in the counter chat — your report will appear here automatically."
                  : "Ceritakan kes anda di kaunter — laporan anda akan terpapar di sini."}
              </p>
            )}
          </div>

          <div className="vs-ract">
            {repTab === "polite" || report?.hidePortalButton ? (
              <>
                <button
                  type="button"
                  className="wa"
                  disabled={!repReady}
                  onClick={() => {
                    setModalChecked(false);
                    setModalAction("wa");
                  }}
                >
                  {t.wa}
                </button>
                <div className="vs-ract-sub">
                  <button
                    type="button"
                    className="copy"
                    disabled={!repReady}
                    onClick={handleCopyDraft}
                  >
                    {copied ? t.copiedDraft : t.copyDraft}
                  </button>
                  <button
                    type="button"
                    className="g-sec"
                    disabled={!repReady}
                    onClick={() => {
                      setModalChecked(false);
                      setModalAction("gmail");
                    }}
                  >
                    {t.gmail}
                  </button>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="g"
                  disabled={!repReady}
                  onClick={() => {
                    setModalChecked(false);
                    setModalAction("portal");
                  }}
                >
                  {t.portal}
                </button>
                <div className="vs-ract-sub">
                  <button
                    type="button"
                    className="g-sec"
                    disabled={!repReady}
                    onClick={() => {
                      setModalChecked(false);
                      setModalAction("gmail");
                    }}
                  >
                    {t.gmail}
                  </button>
                  <button
                    type="button"
                    className="copy"
                    disabled={!repReady}
                    onClick={handleCopyDraft}
                  >
                    {copied ? t.copiedDraft : t.copyDraft}
                  </button>
                </div>
              </>
            )}
            {actionResult ? <div className="vs-result">{actionResult}</div> : null}
          </div>
        </aside>
      </div>

      {modalAction ? (
        <div
          className="vs-modal"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalAction(null);
          }}
        >
          <div className="vs-dlg">
            <h3>{t.mTitle}</h3>
            <p>
              {modalAction === "gmail"
                ? t.mGmail
                : modalAction === "wa"
                  ? t.mWa
                  : t.mPortal}
            </p>
            <label>
              <input
                type="checkbox"
                checked={modalChecked}
                onChange={(e) => setModalChecked(e.target.checked)}
              />
              <span>{t.mCheck}</span>
            </label>
            <div className="vs-row">
              <button
                type="button"
                className="c"
                onClick={() => setModalAction(null)}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="ok"
                disabled={!modalChecked}
                onClick={executeModalSend}
              >
                {t.go}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className={`vs-toast${toastMsg ? " show" : ""}`}>{toastMsg}</div>
    </div>
  );
}
