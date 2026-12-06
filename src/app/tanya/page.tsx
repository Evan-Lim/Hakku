"use client";

// /tanya — Tanya Hakku: one prompt in any language → Hakku works out the case, calculates with the
// engines, writes a formal BM report and prepares WhatsApp / Gmail / JTKSM. The user always sends.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Landmark, Loader2, Mail, MessageCircle, Mic, Paperclip, Pause, Play, Square, Volume2 } from "lucide-react";
import { useHakku } from "@/lib/store/HakkuContext";
import { callHakkuAgent } from "@/lib/agent/agentBridge";
import { callIlmuAsr, callIlmuStatus, callIlmuTts } from "@/lib/ilmu/browserBridge";
import { buildGmailComposeUrl, buildJtksmReportPack, buildMailtoUrl, isValidEmail, saveReportPack } from "@/lib/agent/handoff";
import type { AgentFactKey, AgentRequest, AgentResponse, AgentStepId } from "@/lib/agent/types";
import { createTrackedCase, daysUntilFollowUp, loadCases, nextStepIfNoReply, saveCases, sortCases, updateStatus, type TrackedCase, type TrackStatus } from "@/lib/agent/tracker";
import { createRecognizer, speak, stopSpeaking, type SpeakResult } from "@/components/agent/speech";

type Lc = "en" | "bm";

const TX = {
  en: {
    title: "Tell Hakku what happened",
    sub: "Write it the way you would tell a friend, in BM, English, 中文 or தமிழ். Hakku works out the rest.",
    placeholder: "e.g. Boss tak bayar OT saya bulan ni, 20 jam tapi dapat RM100 je",
    ask: "Check my case",
    speakIn: "Speak",
    listening: "Listening…",
    speakLangLabel: "I'll speak in",
    stopRec: "Listening… tap to stop",
    transcribing: "Writing it down…",
    micFail: "Sorry, I couldn't catch that. Please try again or type it.",
    trackBtn: "I've sent it — remind me to follow up",
    trackedOk: "Saved on this phone. Follow up on",
    casesTitle: "Your cases",
    dueIn: (n: number) => (n > 1 ? `Follow up in ${n} days` : n === 1 ? "Follow up tomorrow" : n === 0 ? "Follow up today" : `Follow-up is ${-n} day${n === -1 ? "" : "s"} late`),
    paidBtn: "Got paid",
    noReplyBtn: "No reply yet",
    resolved: "Resolved",
    nextStep: "Next step",
    open: "Open",
    tryLabel: "Try:",
    you: "You",
    language: "Language",
    caseLabel: "Case",
    steps: {
      understand: "Understand your message",
      clarify: "Check what is missing",
      calculate: "Calculate with the law",
      route: "Pick the right agency",
      draft: "Write a formal BM report",
      prefill: "Prepare the complaint form",
      handoff: "Hand over to you",
    } as Record<AgentStepId, string>,
    needsAnswer: "Needs your answer",
    answer: "Continue",
    typeNumber: "Type a number",
    upload: "Go to the payroll check",
    owed: "Estimated amount owed to you",
    engineNote: "Calculated by Hakku's engines from the law, not by AI.",
    verified: "Confirmed",
    potential: "Likely, needs your proof",
    conditional: "Depends on the outcome, not counted",
    info: "Good to know",
    possibleLater: "Possible later, not counted in the total:",
    upTo: "up to",
    attachNote: "Hakku does not attach files. Add your payslip, screenshots or invoice yourself in WhatsApp or Gmail before sending.",
    editLabel: "Your message (you can edit it before sending)",
    resetEdit: "Use Hakku's version again",
    attachFiles: "Add payslip or screenshot",
    attachSaved: "Kept here for you to attach yourself when sending (not read by Hakku in demo mode):",
    checkTo: "Check this is the right person before sending.",
    switchLang: "You wrote in Bahasa Melayu. Show the page in Bahasa Melayu?",
    switchLangBtn: "Tukar ke BM",
    listenIn: "Listen in",
    pause: "Pause",
    resume: "Resume",
    ilmuVoice: "Playing ILMU voice.",
    nothing: "Good news: from what you told us, nothing looks underpaid.",
    report: "Your formal report in Bahasa Melayu",
    subject: "Subject",
    attachments: "Documents to attach",
    copy: "Copy",
    copied: "Copied",
    listen: "Listen",
    stop: "Stop",
    voiceNear: "Your device has no voice for this language, so the closest one is used.",
    voiceNone: "This browser cannot read text aloud. Please try Chrome, Edge or Safari.",
    sendTitle: "How do you want to send it?",
    wa: "WhatsApp",
    waSub: "Copy and paste",
    email: "Email",
    emailSub: "Opens in Gmail",
    jtk: "Report to JTKSM",
    jtkSub: "Labour Department",
    waStep: "Copy the message, open WhatsApp and paste it into your chat with them.",
    to: "To",
    toPh: "e.g. hr@company.com.my",
    gmail: "Open in Gmail",
    otherMail: "Use another email app",
    emailNeed: "Type their email address first.",
    emailNote: "Gmail opens with the message already written. Check it, then press Send.",
    jtkText: "Hakku has written the complaint in formal Bahasa Melayu and filled in the form. You only need to check it, add your IC and phone number, and submit.",
    jtkGo: "Check and submit my report",
    yourTurn: "Hakku never logs in or sends anything for you. You check it and press Send yourself.",
    again: "Ask about something else",
    error: "Something went wrong. Please try again.",
    demo: "Demo mode: ILMU is not connected, so Hakku's built-in rules were used.",
  },
  bm: {
    title: "Ceritakan kepada Hakku apa yang berlaku",
    sub: "Tulis seperti anda bercerita kepada kawan, dalam BM, English, 中文 atau தமிழ். Hakku uruskan selebihnya.",
    placeholder: "cth. Boss tak bayar OT saya bulan ni, 20 jam tapi dapat RM100 je",
    ask: "Semak kes saya",
    speakIn: "Cakap",
    listening: "Sedang mendengar…",
    speakLangLabel: "Saya bercakap dalam",
    stopRec: "Sedang mendengar… tekan untuk berhenti",
    transcribing: "Sedang menulis…",
    micFail: "Maaf, tidak dapat didengar. Sila cuba lagi atau taip.",
    trackBtn: "Saya sudah hantar — ingatkan saya untuk susulan",
    trackedOk: "Disimpan dalam telefon ini. Buat susulan pada",
    casesTitle: "Kes anda",
    dueIn: (n: number) => (n > 1 ? `Susulan dalam ${n} hari` : n === 1 ? "Susulan esok" : n === 0 ? "Susulan hari ini" : `Susulan lewat ${-n} hari`),
    paidBtn: "Sudah dibayar",
    noReplyBtn: "Belum ada jawapan",
    resolved: "Selesai",
    nextStep: "Langkah seterusnya",
    open: "Buka",
    tryLabel: "Cuba:",
    you: "Anda",
    language: "Bahasa",
    caseLabel: "Kes",
    steps: {
      understand: "Faham mesej anda",
      clarify: "Semak maklumat yang kurang",
      calculate: "Kira ikut undang-undang",
      route: "Pilih agensi yang betul",
      draft: "Tulis laporan BM rasmi",
      prefill: "Sediakan borang aduan",
      handoff: "Serahkan kepada anda",
    } as Record<AgentStepId, string>,
    needsAnswer: "Perlu jawapan anda",
    answer: "Teruskan",
    typeNumber: "Taip nombor",
    upload: "Pergi ke semakan senarai gaji",
    owed: "Anggaran jumlah terhutang kepada anda",
    engineNote: "Dikira oleh enjin Hakku ikut undang-undang, bukan oleh AI.",
    verified: "Disahkan",
    potential: "Berkemungkinan, perlu bukti",
    conditional: "Bergantung pada keputusan, tidak dikira",
    info: "Untuk makluman",
    possibleLater: "Mungkin kemudian, tidak dikira dalam jumlah:",
    upTo: "sehingga",
    attachNote: "Hakku tidak melampirkan fail. Tambah slip gaji, tangkapan skrin atau invois anda sendiri dalam WhatsApp atau Gmail sebelum menghantar.",
    editLabel: "Mesej anda (boleh diubah sebelum dihantar)",
    resetEdit: "Guna semula versi Hakku",
    attachFiles: "Tambah slip gaji atau tangkapan skrin",
    attachSaved: "Disimpan di sini untuk anda lampirkan sendiri semasa menghantar (tidak dibaca oleh Hakku dalam mod demo):",
    checkTo: "Pastikan ini orang yang betul sebelum menghantar.",
    switchLang: "You wrote in English. Show the page in English?",
    switchLangBtn: "Switch to English",
    listenIn: "Dengar dalam",
    pause: "Jeda",
    resume: "Sambung",
    ilmuVoice: "Memainkan suara ILMU.",
    nothing: "Berita baik: berdasarkan maklumat anda, tiada bayaran yang terkurang.",
    report: "Laporan rasmi anda dalam Bahasa Melayu",
    subject: "Perkara",
    attachments: "Dokumen untuk dilampirkan",
    copy: "Salin",
    copied: "Disalin",
    listen: "Dengar",
    stop: "Henti",
    voiceNear: "Peranti anda tiada suara untuk bahasa ini, jadi suara yang paling hampir digunakan.",
    voiceNone: "Pelayar ini tidak dapat membaca teks. Sila cuba Chrome, Edge atau Safari.",
    sendTitle: "Bagaimana anda mahu menghantarnya?",
    wa: "WhatsApp",
    waSub: "Salin dan tampal",
    email: "E-mel",
    emailSub: "Dibuka dalam Gmail",
    jtk: "Lapor kepada JTKSM",
    jtkSub: "Jabatan Tenaga Kerja",
    waStep: "Salin mesej, buka WhatsApp dan tampal dalam perbualan dengan mereka.",
    to: "Kepada",
    toPh: "cth. hr@syarikat.com.my",
    gmail: "Buka dalam Gmail",
    otherMail: "Guna aplikasi e-mel lain",
    emailNeed: "Taip alamat e-mel mereka dahulu.",
    emailNote: "Gmail dibuka dengan mesej yang sudah ditulis. Semak, kemudian tekan Hantar.",
    jtkText: "Hakku telah menulis aduan dalam Bahasa Melayu rasmi dan mengisi borang. Anda hanya perlu menyemak, mengisi No. KP dan nombor telefon, kemudian menghantar.",
    jtkGo: "Semak dan hantar laporan saya",
    yourTurn: "Hakku tidak sekali-kali log masuk atau menghantar bagi pihak anda. Anda semak dan tekan Hantar sendiri.",
    again: "Tanya perkara lain",
    error: "Ada masalah. Sila cuba lagi.",
    demo: "Mod demo: ILMU tidak disambungkan, jadi peraturan terbina Hakku digunakan.",
  },
} as const;

const LANG_NAME = { en: "English", ms: "Bahasa Melayu", zh: "中文", ta: "தமிழ்" };

// Spoken-language choice for the mic. ILMU ASR handles BM, English and Mandarin (incl. mixing);
// Tamil, and any browser without a live server, uses the browser's own recogniser.
type SpeechLang = "ms" | "en" | "zh" | "ta";
const SPEECH_LANGS: [SpeechLang, string][] = [["ms", "BM"], ["en", "English"], ["zh", "中文"], ["ta", "தமிழ்"]];
const BROWSER_LANG: Record<SpeechLang, string> = { ms: "ms-MY", en: "en-MY", zh: "zh-CN", ta: "ta-IN" };

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
const CASE_NAME: Record<string, [string, string]> = {
  employee: ["Employee", "Pekerja"],
  part_time: ["Part-time", "Kerja sambilan"],
  gig_rider: ["Gig rider", "Rider gig"],
  freelancer: ["Freelancer", "Freelancer"],
  sme: ["Business owner", "Pemilik perniagaan"],
};
const SAMPLES = [
  "我做兼职，时薪RM7.50，这个月80小时，老板排班",
  "Grab gantung akaun saya 19 hari, purata RM110 sehari",
  "Gaji pokok saya RM1,800, buat OT 20 jam tapi dapat RM100 je",
  "Client still hasn't paid my RM2,800 invoice, work done 45 days ago",
];
const STEP_ORDER: AgentStepId[] = ["understand", "clarify", "calculate", "route", "draft", "prefill", "handoff"];
const rm = (n: number) => "RM" + n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Channel = "wa" | "email" | "jtk";

export default function TanyaPage() {
  const router = useRouter();
  const { locale, setLocale, ilmuMode } = useHakku();
  const lc: Lc = locale === "bm" ? "bm" : "en";
  const tx = TX[lc];

  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [answers, setAnswers] = useState<AgentRequest["answers"]>({});
  const [res, setRes] = useState<AgentResponse | null>(null);
  const [shown, setShown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [answerDraft, setAnswerDraft] = useState("");
  const [channel, setChannel] = useState<Channel>("wa");
  const [emailTo, setEmailTo] = useState("");
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNote, setVoiceNote] = useState<SpeakResult | null>(null);
  const [listening, setListening] = useState(false);
  const [micHint, setMicHint] = useState(false);
  const [paused, setPaused] = useState(false);
  const [listenLang, setListenLang] = useState<"ms" | "en">("ms");
  const [ilmuPlaying, setIlmuPlaying] = useState(false);
  // The user's own edits to the drafted message. null = Hakku's version.
  const [editedBody, setEditedBody] = useState<string | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const timers = useRef<number[]>([]);
  const audio = useRef<HTMLAudioElement | null>(null);

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };
  const stopAudio = () => {
    stopSpeaking();
    if (audio.current) {
      audio.current.pause();
      audio.current = null;
    }
    setSpeaking(false);
    setPaused(false);
    setIlmuPlaying(false);
  };
  useEffect(() => () => {
    clearTimers();
    stopAudio();
  }, []);

  const run = useCallback(
    async (msg: string, ans: AgentRequest["answers"], fromStep = 0) => {
      clearTimers();
      setLoading(true);
      setError(false);
      setMessage(msg);
      setAnswers(ans);
      setAnswerDraft("");
      setCopied(false);
      try {
        const r = await callHakkuAgent({ message: msg, answers: ans, mode: ilmuMode });
        setRes(r);
        setEditedBody(null);
        // Reveal the steps one by one so the user can follow what Hakku is doing.
        const last = r.steps.findIndex((s) => s.status === "needs_input");
        const stop = last === -1 ? STEP_ORDER.length : last + 1;
        setShown(fromStep);
        for (let i = fromStep + 1; i <= stop; i++) {
          timers.current.push(window.setTimeout(() => setShown(i), (i - fromStep) * 450));
        }
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [ilmuMode]
  );

  // Home page hands over the prompt as ?q= (run once, even in React strict mode).
  const startedFromUrl = useRef(false);
  useEffect(() => {
    if (startedFromUrl.current) return;
    startedFromUrl.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("mic") === "1") setMicHint(true);
    const q = params.get("q");
    if (q && q.trim()) {
      setDraft(q);
      void run(q.trim(), {});
    }
  }, [run]);

  const start = (text: string) => {
    const msg = text.trim();
    if (!msg) return;
    setRes(null);
    void run(msg, {});
  };

  const [speechLang, setSpeechLang] = useState<SpeechLang>(lc === "bm" ? "ms" : "en");
  const [ilmuAsr, setIlmuAsr] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const recog = useRef<ReturnType<typeof createRecognizer>>(null);
  useEffect(() => {
    let alive = true;
    callIlmuStatus()
      .then((st) => alive && setIlmuAsr(st.credentialsConfigured && st.liveReachable && !st.staticExport && typeof MediaRecorder !== "undefined"))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const addSpoken = (text: string) => {
    const t = text.trim();
    if (t) setDraft((d) => (d ? `${d} ${t}` : t));
  };

  // Live: record and send to ILMU ASR (tap once to start, again to stop). Otherwise the browser recogniser.
  const listen = async () => {
    setMicError(false);
    setMicHint(false);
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
    if (ilmuMode === "live" && ilmuAsr && speechLang !== "ta") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        mr.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          recorder.current = null;
          setListening(false);
          setTranscribing(true);
          try {
            const audioBase64 = await blobToBase64(new Blob(chunks, { type: mr.mimeType || "audio/webm" }));
            const out = await callIlmuAsr({ mode: "live", persona: "worker", audioBase64 });
            // Only a real ILMU transcript counts; a demo answer would put words in the user's mouth.
            if ((out as { executionMode: string }).executionMode === "live" && out.transcript) addSpoken(out.transcript);
            else {
              setIlmuAsr(false);
              setMicError(true);
            }
          } catch {
            setIlmuAsr(false);
            setMicError(true);
          } finally {
            setTranscribing(false);
          }
        };
        recorder.current = mr;
        mr.start(250);
        setListening(true);
        return;
      } catch {
        recorder.current = null; // mic blocked or unsupported: fall through to the browser recogniser
      }
    }
    const rec = createRecognizer(BROWSER_LANG[speechLang]);
    if (!rec) {
      setMicError(true);
      return;
    }
    rec.onresult = (e) => addSpoken(e.results[0]?.[0]?.transcript ?? "");
    rec.onend = () => {
      recog.current = null;
      setListening(false);
    };
    rec.onerror = () => {
      recog.current = null;
      setListening(false);
      setMicError(true);
    };
    recog.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      recog.current = null;
      setListening(false);
      setMicError(true);
    }
  };
  // Checked after mount so the server and browser render the same HTML first.
  const [canListen, setCanListen] = useState(false);
  useEffect(() => setCanListen(!!createRecognizer("en-MY")), []);
  const micAvailable = canListen || (ilmuMode === "live" && ilmuAsr);

  // ---- case tracker ----
  const [cases, setCases] = useState<TrackedCase[]>([]);
  const [trackedId, setTrackedId] = useState<string | null>(null);
  useEffect(() => setCases(sortCases(loadCases())), []);
  const commitCases = (next: TrackedCase[]) => {
    const sorted = sortCases(next);
    setCases(sorted);
    saveCases(sorted);
  };
  const setCaseStatus = (id: string, status: TrackStatus) => commitCases(updateStatus(cases, id, status));
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(lc === "bm" ? "ms-MY" : "en-MY", { day: "numeric", month: "short", year: "numeric" });

  const question = res && shown >= 1 ? res.questions[0] : undefined;
  const answer = (key: AgentFactKey, value: string) => {
    if (!value.trim()) return;
    void run(message, { ...answers, [key]: value }, 2);
  };

  const done = !!res && res.questions.length === 0 && shown >= 3;
  const report = res?.report ?? null;
  const body = editedBody ?? report?.body ?? "";
  const reportText = report
    ? `Perkara: ${report.perkara}\n\n${body}\n\nDokumen sokongan (dilampirkan sendiri):\n${report.lampiran.map((x, i) => `${i + 1}. ${x}`).join("\n")}`
    : "";

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
    } catch {
      /* the text is still visible to select */
    }
    setCopied(true);
  };

  // English listening reads the findings in English; BM reads the formal report.
  const listenText = () =>
    listenLang === "ms"
      ? `${report?.perkara ?? ""}. ${body}`
      : [`Estimated amount owed: ${rm(res?.totalRm ?? 0)}.`, ...(res?.findings ?? []).map((f) => `${f.titleEn}. ${f.workingEn}`)].join(" ");

  const play = async () => {
    if (!report) return;
    if (paused) {
      if (audio.current) void audio.current.play();
      else window.speechSynthesis?.resume();
      setPaused(false);
      return;
    }
    stopAudio();
    setSpeaking(true);
    // ILMU text-to-speech when connected; the device voice otherwise.
    const tts = await callIlmuTts({ mode: ilmuMode, locale: listenLang === "ms" ? "bm" : "en", text: listenText() }).catch(() => null);
    if (tts?.audioDataUrl) {
      const a = new Audio(tts.audioDataUrl);
      audio.current = a;
      a.onended = () => stopAudio();
      setIlmuPlaying(true);
      setVoiceNote(null);
      void a.play();
      return;
    }
    const result = await speak(listenText(), listenLang === "ms" ? "ms-MY" : "en-MY", () => {
      setSpeaking(false);
      setPaused(false);
    });
    setVoiceNote(result === "ok" ? null : result);
    if (result === "none") setSpeaking(false);
  };
  const pause = () => {
    if (audio.current) audio.current.pause();
    else window.speechSynthesis?.pause();
    setPaused(true);
  };

  const emailDraft = { to: emailTo, subject: report?.perkara ?? "", body };
  const gmail = buildGmailComposeUrl(emailDraft);
  const mailto = buildMailtoUrl(emailDraft);
  const pack = res ? buildJtksmReportPack(res) : null;

  const goJtksm = () => {
    if (!pack) return;
    saveReportPack(pack);
    router.push("/lapor");
  };

  // Everything that belongs to the previous case is cleared, so nothing leaks into the next one
  // (recipient email, send channel, voice warning, edits, attached file names).
  const trackNow = () => {
    if (!res || !report || trackedId) return;
    const c = createTrackedCase({ channel, caseType: res.caseType, perkara: report.perkara, totalRm: res.totalRm, counterparty: res.facts.counterpartyName });
    commitCases([c, ...cases]);
    setTrackedId(c.id);
  };

  const reset = () => {
    setTrackedId(null);
    setMicError(false);
    clearTimers();
    stopAudio();
    setRes(null);
    setShown(0);
    setDraft("");
    setMessage("");
    setAnswers({});
    setAnswerDraft("");
    setChannel("wa");
    setEmailTo("");
    setVoiceNote(null);
    setCopied(false);
    setEditedBody(null);
    setFiles([]);
    setError(false);
  };

  // The prompt's language differs from the page's: offer a one-click switch.
  const langMismatch = res && ((res.language === "ms" && lc === "en") || (res.language === "en" && lc === "bm"));

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      {!res && (
        <section className="space-y-4">
          <h1 className="hk-in font-heading text-3xl font-bold leading-tight tracking-tight">{tx.title}</h1>
          <p className="text-sm text-[#4f5f85] dark:text-[#a6b6dc]">{tx.sub}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(draft);
            }}
            className="hk-card p-3"
          >
            <label htmlFor="tanya-input" className="sr-only">
              {tx.title}
            </label>
            <textarea
              id="tanya-input"
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={tx.placeholder}
              className="w-full resize-none border-0 bg-transparent p-2 text-base outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              {micAvailable ? (
                <button
                  type="button"
                  onClick={() => void listen()}
                  disabled={transcribing}
                  aria-pressed={listening}
                  className={
                    "inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold " +
                    (micHint || listening ? "animate-pulse border-[#1f4fd8] bg-[#eaf1ff] text-[#1f4fd8]" : "border-[#d3e0fb] dark:border-[#2d406b]")
                  }
                >
                  <Mic className="h-4 w-4 text-[#1f4fd8] dark:text-[#93b4ff]" />
                  {transcribing ? tx.transcribing : listening ? (recorder.current ? tx.stopRec : tx.listening) : tx.speakIn}
                </button>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={loading || !draft.trim()}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#1f4fd8] px-5 text-sm font-semibold text-white transition hover:bg-[#143aa8] disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {tx.ask}
              </button>
            </div>
          </form>
          {micAvailable && (
            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={tx.speakLangLabel}>
              <span className="mr-1 text-xs font-medium text-[#4f5f85] dark:text-[#a6b6dc]">{tx.speakLangLabel}</span>
              {SPEECH_LANGS.map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={speechLang === id}
                  onClick={() => setSpeechLang(id)}
                  className={"min-h-9 rounded-full px-3 text-xs font-semibold " + (speechLang === id ? "bg-[#1f4fd8] text-white" : "border border-[#d3e0fb] bg-white text-[#0a1b45] dark:border-[#2d406b] dark:bg-[#14203d] dark:text-[#edf2ff]")}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {micError && (
            <p role="status" className="text-body-sm text-txt-warning">
              {tx.micFail}
            </p>
          )}
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-[#d3e0fb] bg-white px-4 text-xs font-semibold text-[#1f4fd8] dark:border-[#2d406b] dark:bg-[#14203d] dark:text-[#93b4ff]">
            <Paperclip className="h-3.5 w-3.5" />
            {tx.attachFiles}
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="sr-only"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).map((f) => f.name))}
            />
          </label>
          {files.length > 0 && (
            <p className="text-body-xs text-txt-black-700">
              {tx.attachSaved} {files.join(", ")}
            </p>
          )}
          {cases.length > 0 && (
            <section aria-labelledby="hk-cases" className="space-y-2 rounded-xl border border-otl-gray-200 bg-bg-white p-4">
              <h2 id="hk-cases" className="text-body-lg font-semibold">
                {tx.casesTitle}
              </h2>
              <ul className="space-y-3">
                {cases.slice(0, 5).map((c) => {
                  const days = daysUntilFollowUp(c);
                  const step = nextStepIfNoReply(c);
                  const showStep = c.status === "escalated" || (c.status === "waiting" && days < 0);
                  return (
                    <li key={c.id} className="space-y-2 border-t border-otl-gray-200 pt-3 first:border-t-0 first:pt-0">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-body-sm font-semibold">{c.perkara}</span>
                        {c.totalRm > 0 && <span className="whitespace-nowrap text-body-sm font-semibold tabular-nums">{rm(c.totalRm)}</span>}
                      </div>
                      <p className={"text-body-xs " + (c.status === "paid" ? "text-txt-success" : days < 0 ? "text-txt-warning" : "text-txt-black-700")}>
                        {c.status === "paid" ? tx.resolved : `${tx.dueIn(days)} · ${fmtDate(c.followUpAt)}`}
                      </p>
                      {showStep && (
                        <p className="rounded-lg bg-bg-washed p-3 text-body-sm">
                          <span className="font-semibold">{tx.nextStep}: </span>
                          {lc === "bm" ? step.ms : step.en}{" "}
                          {step.url && (
                            <a href={step.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-txt-primary underline">
                              {tx.open} ›
                            </a>
                          )}
                        </p>
                      )}
                      {c.status !== "paid" && (
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setCaseStatus(c.id, "paid")} className="min-h-10 rounded-full border border-otl-gray-200 px-3 text-body-sm font-semibold">
                            <Check className="mr-1 inline h-4 w-4" />
                            {tx.paidBtn}
                          </button>
                          {c.status === "waiting" && (
                            <button type="button" onClick={() => setCaseStatus(c.id, "escalated")} className="min-h-10 rounded-full border border-otl-gray-200 px-3 text-body-sm font-semibold">
                              {tx.noReplyBtn}
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <div className="space-y-2 text-xs text-[#4f5f85] dark:text-[#a6b6dc]">
            <p className="font-medium">{tx.tryLabel}</p>
            <div className="flex flex-wrap gap-2">
              {SAMPLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setDraft(s);
                    start(s);
                  }}
                  className="min-h-9 rounded-full border border-[#d3e0fb] bg-white px-3 py-1.5 text-left text-xs font-medium text-[#0a1b45] transition hover:border-[#1f4fd8] dark:border-[#2d406b] dark:bg-[#14203d] dark:text-[#edf2ff]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          {error && <p className="text-body-sm text-txt-danger">{tx.error}</p>}
        </section>
      )}

      {res && (
        <>
          <div className="hk-in ml-auto w-fit max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-bg-primary-600 px-4 py-3 text-body-md text-white">
            {message}
          </div>
          <div className="flex flex-wrap gap-2 text-body-xs font-semibold">
            <span className="rounded-full bg-bg-primary-50 px-3 py-1 text-txt-primary">
              {tx.language} · {LANG_NAME[res.language]}
            </span>
            {res.caseType && shown >= 1 && (
              <span className="rounded-full border border-otl-gray-200 px-3 py-1">
                {tx.caseLabel} · {CASE_NAME[res.caseType][lc === "bm" ? 1 : 0]}
              </span>
            )}
          </div>
          {res.fallbackNotice && <p className="text-body-xs text-txt-black-500">{tx.demo}</p>}
          {langMismatch && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg-primary-50 px-4 py-3 text-body-sm">
              <span>{tx.switchLang}</span>
              <button type="button" onClick={() => setLocale(lc === "en" ? "bm" : "en")} className="min-h-10 rounded-lg bg-bg-primary-600 px-3 font-semibold text-white">
                {tx.switchLangBtn}
              </button>
            </div>
          )}
          {res.inputWarnings?.map((w) => (
            <p key={w} role="alert" className="rounded-xl bg-bg-warning-50 px-4 py-3 text-body-sm font-semibold text-txt-warning">
              {w}
            </p>
          ))}

          <ol className="hk-in hk-d2 rounded-xl border border-otl-gray-200 bg-bg-white px-4 py-2" aria-live="polite">
            {STEP_ORDER.map((id, i) => {
              const step = res.steps.find((s) => s.id === id);
              // "handoff" waiting means it is the user's turn to send, not a missing answer.
              const waiting = step?.status === "needs_input" && id !== "handoff" && shown > i;
              const isDone = shown > i && !waiting;
              const now = shown === i && !waiting;
              return (
                <li key={id} className="flex min-h-10 items-center gap-3 text-body-md">
                  <span className="flex h-5 w-5 items-center justify-center">
                    {isDone ? (
                      <Check className="h-5 w-5 text-txt-success" />
                    ) : waiting ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-bg-warning-50 text-body-xs font-bold text-txt-warning">?</span>
                    ) : now ? (
                      <Loader2 className="h-4 w-4 animate-spin text-txt-primary" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full border-2 border-otl-gray-300" />
                    )}
                  </span>
                  <span className={isDone ? "" : waiting ? "font-semibold text-txt-warning" : now ? "font-semibold text-txt-primary" : "text-txt-black-500"}>
                    {tx.steps[id]}
                  </span>
                  {waiting && <span className="ml-auto text-body-xs text-txt-warning">{tx.needsAnswer}</span>}
                </li>
              );
            })}
          </ol>

          {question && (
            <section className="hk-in space-y-3 rounded-xl border-2 border-otl-warning-200 bg-bg-white p-4">
              <p className="text-body-lg font-semibold">{question.text}</p>
              {(question.kind === "number" || question.kind === "text") && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    // Keep a leading minus so the agent can reject it and ask again.
                    answer(question.key, question.kind === "text" ? answerDraft.trim() : answerDraft.replace(/[^0-9.-]/g, ""));
                  }}
                  className="flex gap-2"
                >
                  <input
                    aria-label={question.text}
                    inputMode={question.kind === "text" ? "text" : "decimal"}
                    value={answerDraft}
                    onChange={(e) => setAnswerDraft(e.target.value)}
                    placeholder={question.kind === "number" ? tx.typeNumber : undefined}
                    className="h-12 min-w-0 flex-1 rounded-lg border border-otl-gray-200 bg-bg-white px-3 text-body-lg text-txt-black-900"
                  />
                  <button type="submit" disabled={loading} className="min-h-12 rounded-lg bg-bg-primary-600 px-5 font-semibold text-white">
                    {tx.answer}
                  </button>
                </form>
              )}
              {(question.kind === "choice" || question.kind === "yes_no") && (
                <div className="flex flex-wrap gap-2">
                  {question.options?.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => answer(question.key, o.value)}
                      className="min-h-12 rounded-lg border border-otl-gray-200 px-4 font-semibold"
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
              {question.kind === "upload" && (
                <button type="button" onClick={() => router.push("/workspace?role=sme")} className="min-h-12 rounded-lg bg-bg-primary-600 px-5 font-semibold text-white">
                  {tx.upload}
                </button>
              )}
            </section>
          )}

          {done && res.findings.length === 0 && (
            <p className="rounded-xl bg-bg-success-50 p-4 text-body-md font-semibold">{tx.nothing}</p>
          )}

          {done && res.findings.length > 0 && (
            <section className="space-y-3">
              <div className="text-center">
                <p className="text-body-sm font-semibold text-txt-black-700">{tx.owed}</p>
                <p className={"hk-pop font-body text-[44px] font-bold tracking-tight " + (res.totalRm > 0 ? "text-txt-danger" : "text-txt-black-900")}>{rm(res.totalRm)}</p>
                {res.conditionalRm > 0 && (
                  <p className="mx-auto max-w-md rounded-lg bg-bg-warning-50 px-3 py-2 text-body-sm text-txt-warning">
                    {tx.possibleLater} {tx.upTo} {rm(res.conditionalRm)}
                  </p>
                )}
                <p className="text-body-xs text-txt-black-500">{tx.engineNote}</p>
              </div>
              {res.findings.map((f, i) => (
                <article key={i} className="hk-in space-y-2 rounded-xl border border-otl-gray-200 bg-bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-body-lg font-semibold">{lc === "bm" ? f.titleMs : f.titleEn}</h2>
                    {f.amountRm > 0 && (
                      <span className={"whitespace-nowrap text-body-lg font-semibold " + (f.level === "conditional" ? "text-txt-black-500" : "")}>
                        {f.level === "conditional" ? `${tx.upTo} ${rm(f.amountRm)}` : `+${rm(f.amountRm)}`}
                      </span>
                    )}
                  </div>
                  <p className="text-body-md leading-relaxed text-txt-black-700">{lc === "bm" ? f.workingMs : f.workingEn}</p>
                  <div className="flex flex-wrap items-center gap-2 text-body-xs">
                    <span
                      className={
                        f.level === "verified"
                          ? "rounded-full bg-bg-danger-50 px-2.5 py-0.5 font-semibold text-txt-danger"
                          : f.level === "potential" || f.level === "conditional"
                            ? "rounded-full bg-bg-warning-50 px-2.5 py-0.5 font-semibold text-txt-warning"
                            : "rounded-full bg-bg-primary-50 px-2.5 py-0.5 font-semibold text-txt-primary"
                      }
                    >
                      {tx[f.level]}
                    </span>
                    <span className="text-txt-black-500">{f.citation}</span>
                  </div>
                </article>
              ))}
            </section>
          )}

          {report && shown >= 5 && (
            <section lang="ms" className="hk-in overflow-hidden rounded-xl border border-otl-gray-200 bg-bg-white">
              <div className="bg-bg-primary-50 px-4 py-3 text-body-sm font-semibold text-txt-primary">{tx.report}</div>
              <div className="space-y-3 p-4">
                <p className="text-body-md">
                  <strong>{tx.subject}:</strong> <strong className="underline">{report.perkara}</strong>
                </p>
                <label className="block border-t border-otl-gray-200 pt-3">
                  <span className="mb-1 block text-body-xs font-semibold text-txt-black-700">{tx.editLabel}</span>
                  <textarea
                    rows={12}
                    value={body}
                    onChange={(e) => {
                      setEditedBody(e.target.value);
                      setCopied(false);
                    }}
                    className="hk-scroll w-full resize-y rounded-lg border border-otl-gray-200 bg-bg-white p-3 text-body-sm leading-relaxed text-txt-black-900"
                  />
                </label>
                {editedBody !== null && (
                  <button type="button" onClick={() => setEditedBody(null)} className="min-h-10 rounded-lg border border-otl-gray-200 px-3 text-body-sm font-semibold">
                    {tx.resetEdit}
                  </button>
                )}
                <div className="text-body-sm">
                  <strong>{tx.attachments}:</strong>
                  <ol className="list-decimal pl-5">
                    {report.lampiran.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ol>
                  <p className="mt-2 text-body-xs text-txt-black-700">{tx.attachNote}</p>
                  {files.length > 0 && <p className="mt-1 text-body-xs text-txt-black-700">{tx.attachSaved} {files.join(", ")}</p>}
                </div>
                <button type="button" onClick={copyReport} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-otl-gray-200 font-semibold">
                  <Copy className="h-4 w-4" />
                  {copied ? tx.copied : tx.copy}
                </button>
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tx.listen}>
                  <span className="text-body-xs font-semibold text-txt-black-700">{tx.listenIn}</span>
                  {(["ms", "en"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={listenLang === l}
                      onClick={() => {
                        stopAudio();
                        setListenLang(l);
                      }}
                      className={"min-h-10 rounded-full px-3 text-body-sm font-semibold " + (listenLang === l ? "bg-bg-primary-600 text-white" : "border border-otl-gray-200")}
                    >
                      {l === "ms" ? "BM" : "EN"}
                    </button>
                  ))}
                  <span className="ml-auto flex gap-2">
                    {speaking && !paused ? (
                      <button type="button" onClick={pause} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-otl-gray-200 px-3 font-semibold">
                        <Pause className="h-4 w-4" />
                        {tx.pause}
                      </button>
                    ) : (
                      <button type="button" onClick={play} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-otl-gray-200 px-3 font-semibold">
                        {paused ? <Play className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                        {paused ? tx.resume : tx.listen}
                      </button>
                    )}
                    {speaking && (
                      <button type="button" onClick={stopAudio} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-otl-gray-200 px-3 font-semibold">
                        <Square className="h-4 w-4" />
                        {tx.stop}
                      </button>
                    )}
                  </span>
                </div>
                {ilmuPlaying && <p className="text-body-xs text-txt-black-500">{tx.ilmuVoice}</p>}
                {voiceNote && (
                  <p role="status" className="rounded-lg bg-bg-warning-50 px-3 py-2 text-body-xs text-txt-warning">
                    {voiceNote === "none" ? tx.voiceNone : tx.voiceNear}
                  </p>
                )}
              </div>
            </section>
          )}

          {report && shown >= STEP_ORDER.length && (
            <section className="space-y-3">
              <h2 className="text-body-lg font-semibold">{tx.sendTitle}</h2>
              <div role="radiogroup" aria-label={tx.sendTitle} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    ["wa", tx.wa, tx.waSub, MessageCircle],
                    ["email", tx.email, tx.emailSub, Mail],
                    ...(pack ? ([["jtk", tx.jtk, tx.jtkSub, Landmark]] as const) : []),
                  ] as const
                ).map(([id, label, sub, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={channel === id}
                    onClick={() => setChannel(id)}
                    className={
                      "flex min-h-16 items-center gap-3 rounded-xl px-4 text-left " +
                      (channel === id ? "border-2 border-otl-primary-300 bg-bg-primary-50 text-txt-primary" : "border border-otl-gray-200 bg-bg-white")
                    }
                  >
                    <Icon className="h-5 w-5" />
                    <span>
                      <span className="block font-semibold">{label}</span>
                      <span className="block text-body-xs opacity-80">{sub}</span>
                    </span>
                  </button>
                ))}
              </div>

              {channel === "wa" && (
                <div className="space-y-3">
                  <p className="text-body-md text-txt-black-700">{tx.waStep}</p>
                  <p className="text-body-xs text-txt-black-700">{tx.attachNote}</p>
                  <button type="button" onClick={copyReport} className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#15803D] text-body-lg font-semibold text-white hover:bg-[#166534]">
                    <Copy className="h-5 w-5" />
                    {copied ? tx.copied : tx.copy}
                  </button>
                </div>
              )}

              {channel === "email" && (
                <div className="space-y-3">
                  <label className="flex min-h-14 items-center gap-3 rounded-xl border border-otl-gray-200 bg-bg-white px-4">
                    <span className="text-body-sm font-semibold text-txt-black-700">{tx.to}</span>
                    <input
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={emailTo}
                      onChange={(e) => setEmailTo(e.target.value)}
                      placeholder={tx.toPh}
                      className="h-11 min-w-0 flex-1 bg-transparent text-body-lg outline-none"
                    />
                  </label>
                  {!isValidEmail(emailTo) ? <p className="text-body-sm text-txt-warning">{tx.emailNeed}</p> : <p className="text-body-sm text-txt-black-700">{tx.checkTo}</p>}
                  <p className="text-body-xs text-txt-black-700">{tx.attachNote}</p>
                  <a
                    href={gmail ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-disabled={!gmail}
                    className={
                      "flex min-h-14 items-center justify-center rounded-xl text-body-lg font-semibold " +
                      (gmail ? "bg-bg-primary-600 text-white" : "pointer-events-none bg-bg-washed text-txt-black-500")
                    }
                  >
                    {tx.gmail}
                  </a>
                  <a
                    href={mailto ?? undefined}
                    aria-disabled={!mailto}
                    className={"flex min-h-12 items-center justify-center rounded-xl border border-otl-gray-200 font-semibold " + (mailto ? "" : "pointer-events-none opacity-50")}
                  >
                    {tx.otherMail}
                  </a>
                  <p className="text-center text-body-xs text-txt-black-500">{tx.emailNote}</p>
                </div>
              )}

              {channel === "jtk" && pack && (
                <div className="space-y-3 rounded-xl border-2 border-otl-primary-300 bg-bg-white p-4">
                  <p className="text-body-md leading-relaxed text-txt-black-700">{tx.jtkText}</p>
                  <button type="button" onClick={goJtksm} className="min-h-14 w-full rounded-xl bg-bg-primary-600 text-body-lg font-semibold text-white">
                    {tx.jtkGo} ›
                  </button>
                </div>
              )}
              <p className="text-center text-body-xs text-txt-black-500">{tx.yourTurn}</p>
              {trackedId ? (
                <p role="status" className="rounded-xl bg-bg-primary-50 p-3 text-center text-body-sm font-semibold text-txt-primary">
                  <Check className="mr-1 inline h-4 w-4" />
                  {tx.trackedOk} {fmtDate(cases.find((c) => c.id === trackedId)?.followUpAt ?? new Date().toISOString())}
                </p>
              ) : (
                <button type="button" onClick={trackNow} className="min-h-12 w-full rounded-xl border-2 border-otl-primary-300 font-semibold text-txt-primary">
                  {tx.trackBtn}
                </button>
              )}
            </section>
          )}

          <button type="button" onClick={reset} className="min-h-12 w-full rounded-xl border border-otl-gray-200 font-semibold">
            {tx.again}
          </button>
        </>
      )}
    </div>
  );
}
