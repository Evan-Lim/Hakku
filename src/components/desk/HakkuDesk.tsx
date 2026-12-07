"use client";

// Hakku desk (v6 design): one helper you can ask anything about your job.
// - "Is this contract OK?" → read the contract (ILMU vision) → check each term with the rule engine
//   → questions for HR → if already signed and happening, a formal BM report for JTKSM.
// - "My boss didn't pay me" → the one-prompt agent (engines calculate) → formal BM report.
// The user always checks and presses send. Hakku is not a government agency.

import "./desk.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useHakku } from "@/lib/store/HakkuContext";
import { callContractCheck, callHakkuAgent } from "@/lib/agent/agentBridge";
import { isPdf, readPdf } from "@/lib/pdf/readPdf";
import { isDocx, readDocx } from "@/lib/files/readDocx";
import { contractToAnswers, interpretAnswer, readPartTimeUpdate } from "@/lib/agent/answers";
import { readDayHoursList } from "@/lib/agent/payEvidence";
import CaseFactsReview, { canReviewCaseFacts } from "./CaseFactsReview";
import { answerFaq, hasContentBeyond, isGeneralQuestion, isQuestion, justAsking, looksLikeClaim, misunderstood, offTopicForNumber, smallTalk, type FaqAnswer } from "@/lib/agent/faq";
import { answerGov } from "@/lib/agent/gov";
import { askHakku, chatHakku } from "@/lib/agent/askBridge";
import Intro from "./Intro";
import HakkuLogo from "./HakkuLogo";
import { chime } from "./chime";
import { buildMailtoUrl } from "@/lib/agent/handoff";
import { citationMs, isContractQuestion, SAMPLE_CONTRACT, type ContractResponse } from "@/lib/agent/contract";
import { detectTalkLang, type TalkLang } from "@/lib/agent/language";
import { classifyCase } from "@/lib/agent/understand";
import { buildGmailComposeUrl, buildJtksmReportPack, isValidEmail, saveReportPack } from "@/lib/agent/handoff";
import { createTrackedCase, daysUntilFollowUp, loadCases, nextStepIfNoReply, saveCases, sortCases, updateStatus, type TrackChannel, type TrackedCase } from "@/lib/agent/tracker";
import type { AgentCaseType, AgentQuestion, AgentRequest, AgentResponse } from "@/lib/agent/types";
import { callIlmuAsr, callIlmuStatus, callIlmuTts } from "@/lib/ilmu/browserBridge";
import { createRecognizer, speak, speechLangFor, stopSpeaking } from "@/components/agent/speech";
import { SCENE_SVG } from "./scene";
import { attachmentsThatFit, gmailConfigured, JTKSM_EMAIL, linkGmail, linkIsFresh, loadGmailLink, preloadGmail, sendGmail, unlinkGmail, type GmailLink } from "./gmail";

type Lc = "en" | "ms";
type Stage = "listen" | "ask" | "read" | "law" | "calc" | "write" | "confirm";
type Mode = null | "contract" | "complaint";
type Cap = { w: "h" | "u"; text: string; audio?: string };
type Chip = { label: string; act?: "upload" | "sample" | "paste" | "signed" | "new" | "contract" | "pay"; value?: string };
type Doc = { id: number; name: string; size: number; kind: "contract" | "payslip" | "other"; url: string | null; file?: File; textContent?: string };
type Pending = { kind: "gmail" | "mail" | "copy" | "portal" | "lapor" | "send"; target: "hr" | "report" | "complaint" } | null;
type SpeechLang = "auto" | "ms" | "en" | "zh" | "ta";

const RATES = [0.75, 1, 1.25, 1.5];
const STAGES: Stage[] = ["listen", "ask", "read", "law", "calc", "write", "confirm"];
const SPEECH: [SpeechLang, string, string][] = [["ms", "BM + EN", "ms-MY"], ["en", "EN", "en-MY"], ["zh", "中文 + EN", "zh-CN"], ["ta", "தமிழ்", "ta-IN"]];
const rm = (n: number) => "RM" + n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Enough to act on: 3+ Chinese characters, or 2+ words. A single "我" or "hello" is not. */
const isMeaningful = (text: string) => {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length;
  const words = text.split(/\s+/).filter((w) => /[A-Za-z0-9\u0B80-\u0BFF]/.test(w)).length;
  return cjk >= 3 || words >= 2;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Government topics that beat a similar work-rights answer ("EPF 怎么提款" is about withdrawing, not contributions). */
/** Both Chinese or both not: don't tack a Chinese case question onto a BM answer, or the reverse. */
const sameScript = (a: string, b: string) => /[\u3400-\u9fff]/.test(a) === /[\u3400-\u9fff]/.test(b);
const GOV_FIRST = new Set(["epf_withdraw", "socso_claim", "passport_ic", "scam", "emergency", "tax", "str"]);

const T = {
  en: {
    steps: "Steps", tag: "Work rights helper", voice: "Voice", report: "Report",
    sideH: "Case steps", casesH: "My cases", sideHint: "What Hakku is doing now.", newc: "New case", send: "Send",
    ph: "Ask Hakku anything about your job…", you: "You", sign: "not a government agency", b3: "Please check", askQ: "Quick question…", writeH: "COMPLAINT DRAFT",
    st: { listen: "Listen", ask: "Ask", read: "Read document", law: "Check the law", calc: "Calculate", write: "Write it up", confirm: "Your check" } as Record<Stage, string>,
    stInfo: {
      listen: "Tell Hakku what happened, by voice or typing, in any language.",
      ask: "Hakku asks only what it still needs, like your salary or hours.",
      read: "Upload a contract or payslip and Hakku reads every term.",
      law: "Each point is checked against the Employment Act 1955.",
      calc: "Hakku works out what you're owed, with the working shown.",
      write: "Hakku writes the message to HR or the report to JTKSM.",
      confirm: "You check every line and send it yourself.",
    } as Record<Stage, string>,
    stGo: { listen: "Start talking", ask: "Type an answer", read: "Open documents", law: "See the findings", calc: "See the amounts", write: "Open the report", confirm: "Open the report" } as Record<Stage, string>,
    howBtn: "How it works", recNow: "Recording", recStop: "tap the mic to stop",
    vdHeard: "Is this what you said?", vdSending: (n: number) => `Sending in ${n}s.`, vdEditing: "Fix it in the box, then send.", vdEdit: "Edit", vdSend: "Send now",
    pill: { listen: "Listening", ask: "Waiting for you", read: "Reading your document", law: "Checking the law", calc: "Calculating", write: "Writing", confirm: "Waiting for your check" } as Record<Stage, string>,
    greet: "Hi, I'm Hakku. Ask me anything about your job: a contract you're about to sign, your pay, overtime or leave. Talk or type, in any language.",
    contractAsk: "Sure, let's check it before you sign. Send me a photo of the contract, or paste its text.",
    reading: "Let me read your contract.",
    needText: "I couldn't read that photo here. Please paste the contract text, or try the sample contract.",
    checking: "Now I'm checking each term against the Employment Act 1955.",
    vRisk: (r: number, a: number) => `I found ${plural(r, "term")} below the legal minimum${a ? `, and ${a} more to ask about` : ""}. I'd ask HR before you sign. I've written the questions for you in the report.`,
    vAsk: (a: number) => `Nothing is below the legal minimum, but ${plural(a, "point")} ${a === 1 ? "is" : "are"} worth asking about before you sign. Your questions for HR are in the report.`,
    vOk: "The basics are in line with the law. I can't promise every clause is fair, so read it once more before you sign.",
    looking: "Let me look into that.",
    lawCheck: "Checking the Employment Act and the rules for your case.",
    owed: (n: number, c: number) => `By my count you're owed ${rm(n)} now${c > 0 ? `, and ${rm(c)} more may be owed later` : ""}.`,
    noMoney: "I can't confirm an amount from these details. See the findings for the next steps.",
    noMatch: "I can't work out a claim from that yet. If it's about a contract, tap \"Check my contract\". If it's about pay, tell me your basic salary and what wasn't paid, for example \"20 hours of overtime, not paid\".",
    checkContract: "Check my contract", replay: "Hear again", editMine: "Edit", showAll: "Show all", heardFull: "What Hakku heard", playMine: "Play my recording", speed: "Voice speed",
    reportReady: "Your report is ready. Check every line, then choose how to send it. You always press send yourself.",
    pasteNudge: "Paste the contract text here, or upload a photo of it.",
    chips0: ["HR wants me to sign a contract. Is it OK?", "HR叫我签合约，这个ok吗？", "I worked 20 hours overtime last month but OT was not paid. My basic salary is RM2,000."],
    upload: "Upload a photo of my contract", sample: "Try a sample contract", paste: "Paste the text", signedChip: "I already signed, and they're doing this", newChip: "Start a new case",
    tabEv: "Documents", tabRep: "Report",
    dropH: "Drop your contract or payslip", dropS: "PDF, Word, photo (JPG or PNG) or text. Or tap to choose.",
    uploadPrivacy: "Cover MyKad or passport numbers, home addresses and bank details before sharing. In live mode, contract text and images may be sent to ILMU for reading.",
    checkPay: "Check my pay", payPrompt: "Tell me your pay, hours and what looks wrong. You can also add a payslip.", payExample: "Try an overtime example",
    reviewPrompt: "Check the case details in the report panel before opening your draft.",
    askShort: "Ask Hakku…",
    startRecording: "Start recording", stopRecording: "Stop recording",
    pasteH: "Or paste the contract text", pasteBtn: "Check this text",
    kinds: { contract: "Contract or offer letter", payslip: "Payslip", other: "Other document" },
    readThis: "Check this contract", readPayslip: "Check this payslip", pdfNote: "I couldn't read this PDF. Take a photo of each page, or paste the text.", pdfLocked: "This PDF has a password. Open it, save a copy without the password, or paste the text.",
    payNudge: "I need the amount for this, for example \"RM 9 an hour\". If you're paid monthly, just tell me your monthly salary, like \"RM 2,000 a month\".",
    numNudge: "I need a number for this one, for example \"3\" or \"RM 500\".",
    dontKnow: "That's OK. It's usually on your payslip, offer letter or bank statement. A rough number is fine too, you can fix it in the report later.",
    maybeOwed: (n: number) => `Nothing is owed for certain yet, but you may be owed ${rm(n)} depending on the outcome. I've written down the next steps.`,
    faqContract: (title: string) => `Your contract has this too: "${title}". I've marked it in your report.`,
    askFallback: "I'm not sure about that one, and I'd rather not guess. I can answer questions about pay, minimum wage, overtime, leave, deductions, notice, EPF and SOCSO, and point you to the right government office (LHDN, KWSP, JPJ, Imigresen…). Could you ask it another way?",
    dontKnow2: "No problem. If you only wanted to ask a question, just ask it and I'll answer. If you want me to work out what you're owed, a rough number is enough to start.",
    backTo: (q: string) => `Back to your case: ${q}`,
    sorry: "Sorry, I misunderstood you. I've stopped the pay questions.",
    sayAgain: "Could you tell me again what you'd like to know?",
    leaveCase: "OK, let's leave that question for now.",
    afterReport: "Your report is ready. Tell me more details to update it, ask me a question, or tap New case to start something else.",
    dH: "Your details (fills in the [brackets] in the letter)", dName: "Your full name (as in MyKad)", dCo: "Company / employer name", dPhone: "Phone number",
    mLeft: (xs: string) => `Still blank: ${xs}. Fill these in before you send.`,
    mailApp: "Open in email app", otherApp: "Use another email app",
    gLink: "Link my Gmail to send automatically", gLinked: (e: string) => `Sending from ${e}`, gUnlink: "Unlink",
    gWhy: "Hakku can only send e-mails you approve. It cannot read your inbox.",
    gSend: "Send now from my Gmail", gSendJtksm: "Send to JTKSM now", gSending: "Sending…",
    gSent: (to: string) => `Sent to ${to}. A copy is in your Gmail Sent folder.`,
    gFail: (why: string) => `Could not send: ${why}. Try again, or use Open in Gmail.`,
    gExpired: "Your Gmail link expired. Tap Link my Gmail again, then Send.",
    gPopup: "Google sign-in was closed or blocked. Allow pop-ups for this site and try again.",
    gWait: "Google sign-in is still loading. Tap again in a second.",
    govTo: "JTKSM's official complaint e-mail. You can change it to your state JTK office.",
    gAttach: (n: number) => `${n} uploaded document${n === 1 ? "" : "s"} will be attached as evidence.`,
    mSend: (to: string, from: string) => `Hakku will send this e-mail now from ${from} to ${to}. It is really sent: you cannot undo it.`,
    mFill: "Fill in your name and the other [brackets] before sending this to a government office.",
    emptyFile: "That file is empty. Please upload the full document, or paste the text.",
    pickRole: "Tap the one that fits you below, or tell me a bit more, for example \"I'm a full-time cashier\" or \"I deliver for Grab\".",
    noMatch2: "I still need numbers to work it out. For example: \"basic RM2,000, 10 hours OT not paid\", \"boss cut RM50 for being late\" or \"2 months salary not paid\". You can also just ask me a question.",
    otherContract: "To check a different contract, upload it or paste its text.",
    unsupported: "I can read PDF, Word (.docx), photos (JPG or PNG) and text files. Please save it as one of those, or paste the text.",
    oldWord: "That's an old Word file (.doc). Open it and use Save As → .docx or PDF, then upload it again. Or paste the text.",
    payslipPhoto: "I've saved your payslip photo as evidence. Tell me your basic salary and what looks wrong, for example \"OT 10 hours not paid\" or \"RM50 cut for being late\".",
    tooBig: (n: string) => `${n} is over 10 MB, so it was skipped.`,
    verdict: { risk: "Don't sign yet", ask: "Ask HR first", ok: "No problems found in the basics" },
    verdictSub: { risk: "Some terms are below the legal minimum.", ask: "Some points are unclear or unusual.", ok: "Hakku checked the legal minimums only." },
    lv: { risk: "Below the law", ask: "Ask about this", ok: "OK" },
    vHead: { risk: (n: number) => `Don't sign yet: ${n} term${n === 1 ? " is" : "s are"} below the law`, ask: (n: number) => `Ask HR about ${n} point${n === 1 ? "" : "s"} before you sign`, ok: () => "No problems found in the basics" },
    vLine: (risk: number, ask: number, ok: number, verdict: "risk" | "ask" | "ok") =>
      verdict === "ok" ? "Hakku checked the legal minimums only." : [verdict === "risk" && ask ? `${ask} point${ask === 1 ? "" : "s"} to ask HR about.` : "", ok ? `${ok} point${ok === 1 ? " looks" : "s look"} fine.` : "", risk ? "" : "No serious problems found."].filter(Boolean).join(" "),
    grp: { risk: "Below the law", ask: "Ask HR about this", ok: "Looks fine" },
    subj: "Subject",
    askHrH: "Your message to HR", copy: "Copy (for WhatsApp)", to: "To", toPh: "hr@company.com", gmail: "Open in Gmail", emailNeed: "Type an email address to open Gmail.",
    signedH: "Already signed, and the company is doing this?", signedSub: "Hakku wrote a formal report for the Labour Department (JTKSM). Fill in the [brackets], check it, then send it yourself.",
    noReport: "Nothing here is below the legal minimum, so there's nothing to report.",
    wfw: "Copy and open Working for Workers (JTKSM)", lapor: "Prepare the JTKSM report",
    owedNow: "Owed now", later: "Possible later, not in the total", total: "Total owed now", how: "How we worked it out",
    mTitle: "Check before sending", mCheck: "I have checked that the details are correct", cancel: "Cancel", go: "Continue",
    mText: { gmail: "This opens a Gmail draft. Nothing is sent until you press Send in Gmail.", mail: "This opens a draft in your email app. Nothing is sent until you press Send there.", copy: "This copies the text so you can paste it into WhatsApp.", portal: "This copies your report and opens the JTKSM Working for Workers portal. You log in and submit it yourself.", lapor: "This opens the JTKSM report page with your case filled in.", send: "" },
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
    printPdf: "Print / Save PDF", explainBtn: "Explain simply",
    toolWorkspace: "Hub", toolPortals: "Portals", toolTanya: "Form", toolVision: "Vision",
    darkMode: "Dark mode", lightMode: "Light mode",
  },
  ms: {
    steps: "Langkah", tag: "Pembantu hak pekerja", voice: "Suara", report: "Laporan",
    sideH: "Langkah kes", casesH: "Kes saya", sideHint: "Apa yang Hakku sedang buat.", newc: "Kes baharu", send: "Hantar",
    ph: "Tanya Hakku apa sahaja tentang kerja anda…", you: "Anda", sign: "bukan agensi kerajaan", b3: "Sila semak", askQ: "Soalan ringkas…", writeH: "LAPORAN ADUAN",
    st: { listen: "Dengar", ask: "Tanya", read: "Baca dokumen", law: "Semak undang-undang", calc: "Kira", write: "Tulis", confirm: "Semakan anda" } as Record<Stage, string>,
    stInfo: {
      listen: "Ceritakan apa yang berlaku, dengan suara atau taip, dalam apa-apa bahasa.",
      ask: "Hakku hanya tanya apa yang masih perlu, seperti gaji atau jam kerja.",
      read: "Muat naik kontrak atau slip gaji dan Hakku baca setiap terma.",
      law: "Setiap perkara disemak dengan Akta Kerja 1955.",
      calc: "Hakku kira jumlah yang patut anda terima, dengan cara kiraannya.",
      write: "Hakku tulis mesej kepada HR atau laporan kepada JTKSM.",
      confirm: "Anda semak setiap baris dan hantar sendiri.",
    } as Record<Stage, string>,
    stGo: { listen: "Mula bercakap", ask: "Taip jawapan", read: "Buka dokumen", law: "Lihat dapatan", calc: "Lihat jumlah", write: "Buka laporan", confirm: "Buka laporan" } as Record<Stage, string>,
    howBtn: "Cara guna", recNow: "Merakam", recStop: "tekan mikrofon untuk berhenti",
    vdHeard: "Betul ini yang anda cakap?", vdSending: (n: number) => `Dihantar dalam ${n} saat.`, vdEditing: "Betulkan dalam kotak, kemudian hantar.", vdEdit: "Edit", vdSend: "Hantar sekarang",
    pill: { listen: "Sedang mendengar", ask: "Menunggu anda", read: "Membaca dokumen anda", law: "Menyemak undang-undang", calc: "Mengira", write: "Menulis", confirm: "Menunggu semakan anda" } as Record<Stage, string>,
    greet: "Hai, saya Hakku. Tanya apa sahaja tentang kerja anda: kontrak yang hendak ditandatangani, gaji, kerja lebih masa atau cuti. Bercakap atau taip, dalam apa-apa bahasa.",
    contractAsk: "Baik, mari semak sebelum anda tandatangan. Hantar gambar kontrak, atau tampal teksnya.",
    reading: "Biar saya baca kontrak anda.",
    needText: "Saya tidak dapat membaca gambar itu di sini. Sila tampal teks kontrak, atau cuba kontrak contoh.",
    checking: "Sekarang saya semak setiap terma dengan Akta Kerja 1955.",
    vRisk: (r: number, a: number) => `Saya jumpa ${r} terma di bawah syarat minimum undang-undang${a ? `, dan ${a} lagi yang patut ditanya` : ""}. Saya cadangkan anda bertanya HR sebelum menandatangani. Soalan untuk HR ada dalam laporan.`,
    vAsk: (a: number) => `Tiada terma di bawah syarat minimum, tetapi ${a} perkara patut ditanya sebelum anda tandatangan. Soalan untuk HR ada dalam laporan.`,
    vOk: "Perkara asas selaras dengan undang-undang. Saya tidak boleh menjamin setiap klausa adil, jadi baca sekali lagi sebelum tandatangan.",
    looking: "Biar saya semak.",
    lawCheck: "Menyemak Akta Kerja dan peraturan untuk kes anda.",
    owed: (n: number, c: number) => `Mengikut kiraan saya, anda patut menerima ${rm(n)} sekarang${c > 0 ? `, dan ${rm(c)} lagi mungkin perlu dibayar kemudian` : ""}.`,
    noMoney: "Saya belum boleh mengesahkan jumlah berdasarkan maklumat ini. Semak penemuan untuk langkah seterusnya.",
    noMatch: "Saya belum dapat mengira tuntutan daripada maklumat itu. Jika ini tentang kontrak, tekan \"Semak kontrak saya\". Jika tentang gaji, beritahu gaji pokok anda dan apa yang tidak dibayar, contohnya \"kerja lebih masa 20 jam, tidak dibayar\".",
    checkContract: "Semak kontrak saya", replay: "Dengar lagi", editMine: "Ubah", showAll: "Lihat semua", heardFull: "Apa yang Hakku dengar", playMine: "Main rakaman saya", speed: "Kelajuan suara",
    reportReady: "Laporan anda sudah siap. Semak setiap baris, kemudian pilih cara menghantar. Anda sendiri yang tekan hantar.",
    pasteNudge: "Tampal teks kontrak di sini, atau muat naik gambarnya.",
    chips0: ["HR suruh saya tandatangan kontrak. Okey ke?", "HR叫我签合约，这个ok吗？", "Saya kerja lebih masa 20 jam bulan lepas tapi tak dibayar. Gaji pokok saya RM2,000."],
    upload: "Muat naik gambar kontrak saya", sample: "Cuba kontrak contoh", paste: "Tampal teks", signedChip: "Saya sudah tandatangan, dan syarikat buat begini", newChip: "Mula kes baharu",
    tabEv: "Dokumen", tabRep: "Laporan",
    dropH: "Letak kontrak atau slip gaji di sini", dropS: "PDF, Word, gambar (JPG atau PNG) atau teks. Atau tekan untuk memilih.",
    uploadPrivacy: "Tutup nombor MyKad atau pasport, alamat rumah dan butiran bank sebelum berkongsi. Dalam mod langsung, teks dan gambar kontrak boleh dihantar kepada ILMU untuk dibaca.",
    checkPay: "Semak gaji saya", payPrompt: "Beritahu gaji, jam kerja dan perkara yang tidak betul. Anda juga boleh tambah slip gaji.", payExample: "Cuba contoh kerja lebih masa",
    reviewPrompt: "Semak maklumat kes dalam panel laporan sebelum membuka draf.",
    askShort: "Tanya Hakku…",
    startRecording: "Mula rakaman", stopRecording: "Hentikan rakaman",
    pasteH: "Atau tampal teks kontrak", pasteBtn: "Semak teks ini",
    kinds: { contract: "Kontrak atau surat tawaran", payslip: "Slip gaji", other: "Dokumen lain" },
    readThis: "Semak kontrak ini", readPayslip: "Semak slip gaji ini", pdfNote: "Saya tidak dapat membaca PDF ini. Ambil gambar setiap muka surat, atau tampal teksnya.", pdfLocked: "PDF ini ada kata laluan. Buka dan simpan salinan tanpa kata laluan, atau tampal teksnya.",
    payNudge: "Saya perlukan jumlahnya, contohnya \"RM 9 sejam\". Jika anda dibayar bulanan, beritahu gaji bulanan anda, contohnya \"RM 2,000 sebulan\".",
    numNudge: "Saya perlukan nombor untuk soalan ini, contohnya \"3\" atau \"RM 500\".",
    dontKnow: "Tak apa. Biasanya ada dalam slip gaji, surat tawaran atau penyata bank. Anggaran pun boleh, anda boleh betulkan dalam laporan nanti.",
    maybeOwed: (n: number) => `Belum ada jumlah yang pasti tertunggak, tetapi anda mungkin berhak ${rm(n)} bergantung pada keputusan. Saya sudah tulis langkah seterusnya.`,
    faqContract: (title: string) => `Kontrak anda juga ada perkara ini: "${title}". Saya sudah tandakan dalam laporan anda.`,
    askFallback: "Saya kurang pasti tentang itu, dan saya tidak mahu meneka. Saya boleh jawab soalan tentang gaji, gaji minimum, kerja lebih masa, cuti, potongan gaji, notis, KWSP dan PERKESO, dan tunjukkan pejabat kerajaan yang betul (LHDN, KWSP, JPJ, Imigresen…). Boleh tanya dengan cara lain?",
    dontKnow2: "Tak apa. Kalau anda cuma nak tanya soalan, tanya sahaja dan saya jawab. Kalau nak saya kira berapa yang patut anda dapat, anggaran pun cukup untuk mula.",
    backTo: (q: string) => `Berbalik kepada kes anda: ${q}`,
    sorry: "Maaf, saya salah faham. Saya berhenti tanya soalan tentang gaji.",
    sayAgain: "Boleh beritahu sekali lagi apa yang anda mahu tahu?",
    leaveCase: "Baik, kita tinggalkan soalan tadi dulu.",
    afterReport: "Laporan anda sudah siap. Beritahu butiran lanjut untuk mengemas kininya, tanya soalan, atau tekan Kes baharu untuk mula perkara lain.",
    dH: "Butiran anda (mengisi [kurungan] dalam surat)", dName: "Nama penuh (seperti dalam MyKad)", dCo: "Nama syarikat / majikan", dPhone: "Nombor telefon",
    mLeft: (xs: string) => `Masih kosong: ${xs}. Isi sebelum menghantar.`,
    mailApp: "Buka dalam aplikasi e-mel", otherApp: "Guna aplikasi e-mel lain",
    gLink: "Pautkan Gmail saya untuk hantar terus", gLinked: (e: string) => `Dihantar daripada ${e}`, gUnlink: "Nyahpaut",
    gWhy: "Hakku hanya boleh menghantar e-mel yang anda luluskan. Ia tidak boleh membaca peti masuk anda.",
    gSend: "Hantar sekarang dari Gmail saya", gSendJtksm: "Hantar kepada JTKSM sekarang", gSending: "Menghantar…",
    gSent: (to: string) => `Dihantar kepada ${to}. Salinan ada dalam folder Dihantar Gmail anda.`,
    gFail: (why: string) => `Tidak dapat dihantar: ${why}. Cuba lagi, atau guna Buka dalam Gmail.`,
    gExpired: "Pautan Gmail anda telah tamat. Tekan Pautkan Gmail sekali lagi, kemudian Hantar.",
    gPopup: "Log masuk Google ditutup atau disekat. Benarkan pop-up untuk laman ini dan cuba lagi.",
    gWait: "Log masuk Google masih dimuatkan. Tekan sekali lagi sebentar lagi.",
    govTo: "E-mel aduan rasmi JTKSM. Anda boleh tukar kepada pejabat JTK negeri anda.",
    gAttach: (n: number) => `${n} dokumen yang dimuat naik akan dilampirkan sebagai bukti.`,
    mSend: (to: string, from: string) => `Hakku akan menghantar e-mel ini sekarang daripada ${from} kepada ${to}. Ia betul-betul dihantar dan tidak boleh dibatalkan.`,
    mFill: "Isi nama anda dan [kurungan] lain sebelum menghantar ini kepada pejabat kerajaan.",
    emptyFile: "Fail itu kosong. Sila muat naik dokumen penuh, atau tampal teksnya.",
    pickRole: "Tekan pilihan yang sesuai di bawah, atau ceritakan sedikit lagi, contohnya \"saya juruwang sepenuh masa\" atau \"saya rider Grab\".",
    noMatch2: "Saya masih perlukan nombor untuk mengira. Contohnya: \"gaji pokok RM2,000, OT 10 jam tak dibayar\", \"bos potong RM50 sebab lewat\" atau \"gaji 2 bulan tak dibayar\". Anda juga boleh tanya soalan.",
    otherContract: "Untuk menyemak kontrak lain, muat naik atau tampal teksnya.",
    unsupported: "Saya boleh membaca PDF, Word (.docx), gambar (JPG atau PNG) dan fail teks. Sila simpan dalam salah satu format itu, atau tampal teksnya.",
    oldWord: "Itu fail Word lama (.doc). Buka dan guna Save As → .docx atau PDF, kemudian muat naik semula. Atau tampal teksnya.",
    payslipPhoto: "Saya sudah simpan gambar slip gaji anda sebagai bukti. Beritahu gaji pokok anda dan apa yang salah, contohnya \"OT 10 jam tak dibayar\" atau \"dipotong RM50 sebab lewat\".",
    tooBig: (n: string) => `${n} melebihi 10 MB, jadi ia tidak dimuat naik.`,
    verdict: { risk: "Jangan tandatangan dulu", ask: "Tanya HR dahulu", ok: "Tiada masalah pada perkara asas" },
    verdictSub: { risk: "Ada terma di bawah syarat minimum undang-undang.", ask: "Ada perkara yang tidak jelas atau luar biasa.", ok: "Hakku hanya menyemak syarat minimum undang-undang." },
    lv: { risk: "Bawah undang-undang", ask: "Tanya tentang ini", ok: "OK" },
    vHead: { risk: (n: number) => `Jangan tandatangan dulu: ${n} terma di bawah undang-undang`, ask: (n: number) => `Tanya HR tentang ${n} perkara sebelum tandatangan`, ok: () => "Tiada masalah pada perkara asas" },
    vLine: (risk: number, ask: number, ok: number, verdict: "risk" | "ask" | "ok") =>
      verdict === "ok" ? "Hakku hanya menyemak syarat minimum undang-undang." : [verdict === "risk" && ask ? `${ask} perkara perlu ditanya kepada HR.` : "", ok ? `${ok} perkara nampak baik.` : "", risk ? "" : "Tiada masalah serius ditemui."].filter(Boolean).join(" "),
    grp: { risk: "Bawah undang-undang", ask: "Tanya HR tentang ini", ok: "Nampak baik" },
    subj: "Perkara",
    askHrH: "Mesej anda kepada HR", copy: "Salin (untuk WhatsApp)", to: "Kepada", toPh: "hr@syarikat.com", gmail: "Buka dalam Gmail", emailNeed: "Taip alamat e-mel untuk membuka Gmail.",
    signedH: "Sudah tandatangan, dan syarikat buat begini?", signedSub: "Hakku telah menulis laporan rasmi untuk Jabatan Tenaga Kerja (JTKSM). Isi [kurungan], semak, kemudian hantar sendiri.",
    noReport: "Tiada terma di bawah syarat minimum, jadi tiada apa untuk dilaporkan.",
    wfw: "Salin dan buka Working for Workers (JTKSM)", lapor: "Sediakan laporan JTKSM",
    owedNow: "Patut dibayar sekarang", later: "Mungkin kemudian, tidak dalam jumlah", total: "Jumlah patut dibayar sekarang", how: "Cara kiraan",
    mTitle: "Semak sebelum hantar", mCheck: "Saya telah menyemak bahawa butiran adalah betul", cancel: "Batal", go: "Teruskan",
    mText: { gmail: "Ini membuka draf Gmail. Tiada apa dihantar sehingga anda tekan Hantar dalam Gmail.", mail: "Ini membuka draf dalam aplikasi e-mel anda. Tiada apa dihantar sehingga anda tekan Hantar di sana.", copy: "Ini menyalin teks supaya anda boleh tampal dalam WhatsApp.", portal: "Ini menyalin laporan anda dan membuka portal Working for Workers JTKSM. Anda log masuk dan hantar sendiri.", lapor: "Ini membuka halaman laporan JTKSM dengan kes anda telah diisi.", send: "" },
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
    printPdf: "Cetak / Simpan PDF", explainBtn: "Terangkan mudah",
    toolWorkspace: "Hab", toolPortals: "Portal", toolTanya: "Borang", toolVision: "Visi",
    darkMode: "Mod gelap", lightMode: "Mod cerah",
  },
};

// What Hakku says out loud, in Chinese. Buttons and the report panel stay in the UI language
// (EN/BM); the formal report is always BM.
const sayZh = (btn: string) => ({
  reviewPrompt: "打开草稿前，请先在报告栏核对案件资料。",
  contractAsk: "好，签之前我们先检查。把合约拍照传给我，或者把内容贴进来。",
  reading: "我先看看你的合约。",
  needText: "这张照片我在这里读不到。请把合约内容贴进来，或者试试示例合约。",
  checking: "现在我对照《1955年雇佣法》逐条检查。",
  vRisk: (r: number, a: number) => `我找到 ${r} 条低于法定最低标准${a ? `，另外 ${a} 条建议先问清楚` : ""}。建议签之前先问 HR，要问的问题我已经写在报告里了。`,
  vAsk: (a: number) => `没有条款低于法定标准，但有 ${a} 点建议签之前先问清楚。要问 HR 的问题在报告里。`,
  vOk: "基本条款都符合法律。我没办法保证每一条都公平，所以签之前请再读一遍。",
  lawCheck: "我在对照雇佣法和你这个情况的相关规定。",
  owed: (n: number, c: number) => `按我的计算，现在应该付你 ${rm(n)}${c > 0 ? `，之后可能还有 ${rm(c)}` : ""}。`,
  noMoney: "根据现有资料，我还不能确认金额。请查看报告里的下一步。",
  reportReady: "报告已经准备好了。请逐行检查，再选择怎么发送。发送一定是你自己按的。",
  pasteNudge: "请把合约内容贴在这里，或者上传合约照片。",
  noMatch: `我还算不出你的索赔。如果是合约的问题，请按「${btn}」。如果是薪水的问题，告诉我你的底薪和哪些没付，例如"加班20小时没有付钱"。`,
  tellMore: "多说一点吧：工作上发生了什么事，或者你想让我帮你检查什么？",
  signedSub: "我已经帮你写好给劳工局（JTKSM）的正式报告。请填好 [括号] 里的资料，检查后自己发送。",
  noReport: "没有条款低于法定标准，所以没有需要投诉的地方。",
  pdfNote: "这个 PDF 我读不到。请把每一页拍照，或者把内容贴进来。",
  pdfLocked: "这个 PDF 有密码。请打开后另存一份没有密码的，或者把内容贴进来。",
  payNudge: "我需要一个金额，例如「一小时 RM 9」。如果你是领月薪的，直接告诉我月薪就好，例如「一个月 RM 2,000」。",
  numNudge: "这一题我需要一个数字，例如「3」或「RM 500」。",
  dontKnow: "没关系。通常可以在工资单、录取信或银行记录里找到。大概的数字也可以，之后可以在报告里改。",
  maybeOwed: (n: number) => `目前还没有确定欠你的钱，但视结果而定，你可能可以拿到 ${rm(n)}。下一步要做什么我已经写好了。`,
  faqContract: (title: string) => `你的合约里也有这一条：「${title}」，我已经在报告里标出来了。`,
  askFallback: "这个我不太确定，不想乱回答。薪水、最低工资、加班、假期、扣薪、通知期、公积金和社险的问题我都可以答，也可以告诉你该找哪个政府部门（LHDN、KWSP、JPJ、移民局等）。可以换个方式问吗？",
  dontKnow2: "没关系。如果你只是想问问题，直接问我就好，我会回答你。如果想让我算你应该拿多少钱，给个大概的数字就可以开始。",
  backTo: (q: string) => `回到你刚才的情况：${q}`,
  sorry: "对不起，我刚才理解错了，先不问薪水的事了。",
  sayAgain: "可以再说一次你想问什么吗？",
  leaveCase: "好，刚才的问题先放下。",
  pickRole: "请在下面选一个最符合你的，或多说一点，例如「我是全职收银员」或「我是 Grab 骑手」。",
  noMatch2: "我还需要一些数字才能算。例如：「底薪RM2,000，加班10小时没付」、「迟到被扣RM50」或「两个月薪水没发」。你也可以直接问我问题。",
  otherContract: "如果要检查另一份合约，请上传或贴上内容。",
  emptyFile: "这个文件是空的。请上传完整的文件，或者把内容贴进来。",
  unsupported: "我可以读 PDF、Word（.docx）、照片（JPG 或 PNG）和文字文件。请存成其中一种格式，或者把内容贴进来。",
  oldWord: "这是旧版 Word 文件（.doc）。请打开后另存为 .docx 或 PDF，再上传一次，或者把内容贴进来。",
  payslipPhoto: "工资单照片我已经存为证据了。告诉我你的底薪和哪里不对，例如「加班10小时没付」或「迟到被扣RM50」。",
  afterReport: "报告已经准备好了。你可以补充更多资料来更新报告、问我问题，或按「新案件」开始新的事情。",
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
  const [openStep, setOpenStep] = useState<Stage | null>(null);
  const [showIntro, setShowIntro] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("intro") === "1",
  );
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
  const [reviewedAgent, setReviewedAgent] = useState<AgentResponse | null>(null);
  const [message, setMessage] = useState("");
  const [answers, setAnswers] = useState<AgentRequest["answers"]>({});
  const [question, setQuestion] = useState<AgentQuestion | null>(null);
  const [emailTo, setEmailTo] = useState("");
  // Reports go to JTKSM by default; HR letters go to whatever the user types.
  const [govTo, setGovTo] = useState(JTKSM_EMAIL);
  const [gLink, setGLink] = useState<GmailLink | null>(null);
  const [gSending, setGSending] = useState(false);
  const [gSentTo, setGSentTo] = useState<Partial<Record<"hr" | "report" | "complaint", string>>>({});
  const [details, setDetails] = useState({ name: "", co: "", phone: "" });
  const [pending, setPending] = useState<Pending>(null);
  const [checked, setChecked] = useState(false);
  const [toast, setToast] = useState("");
  const [cases, setCases] = useState<TrackedCase[]>([]);
  const [listening, setListening] = useState(false);
  // What the mic heard waits in the box for a moment so it can be fixed before it's sent.
  const [voiceDraft, setVoiceDraft] = useState<{ audio?: string; left: number } | null>(null);
  const draftTimer = useRef(0);
  const draftAudio = useRef<string | undefined>(undefined);
  const inputLatest = useRef("");
  const sendDraftRef = useRef<() => void>(() => {});
  const stopDraftTimer = () => {
    window.clearInterval(draftTimer.current);
    draftTimer.current = 0;
  };
  const editDraft = () => {
    stopDraftTimer();
    setVoiceDraft((d) => (d ? { ...d, left: -1 } : d));
    window.setTimeout(() => {
      const el = document.querySelector(".hkd .box input") as HTMLInputElement | null;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }, 0);
  };
  // A sound + vibration when the mic starts and stops, so people know their tap worked.
  const wasListening = useRef(false);
  useEffect(() => {
    if (listening) chime("start");
    else if (wasListening.current) chime("stop");
    wasListening.current = listening;
  }, [listening]);
  // First visit: show the animated introduction once.
  useEffect(() => {
    try {
      if (!localStorage.getItem("hakku-intro-seen")) setShowIntro(true);
    } catch {
      setShowIntro(true);
    }
  }, []);
  const closeIntro = () => {
    setShowIntro(false);
    try {
      localStorage.setItem("hakku-intro-seen", "1");
    } catch {
      /* private mode */
    }
  };
  const [recSecs, setRecSecs] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [speechLang, setSpeechLang] = useState<SpeechLang>("ms");
  const [ilmuAsr, setIlmuAsr] = useState(false);
  const [liveReady, setLiveReady] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [dark, setDark] = useState(false);
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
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
      if (localStorage.getItem("hakku-myds-theme") === "dark") {
        setDark(true);
        document.documentElement.classList.add("dark");
      }
      const r = Number(localStorage.getItem("hakku-rate"));
      if (RATES.includes(r)) setRate(r);
    } catch {
      /* storage blocked */
    }
    setCases(sortCases(loadCases()));
    setGLink(loadGmailLink());
    void preloadGmail().catch(() => undefined);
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
    // Voice language stays "BM + EN" (rojak) by default; switching the screen to English doesn't force English-only voice.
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
    setSpeechLang((cur) => (asrLive ? (cur === "ta" ? "ta" : "auto") : cur === "auto" ? "ms" : cur));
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
    setReviewedAgent(null);
    setMessage("");
    setAnswers({});
    setQuestion(null);
    setEmailTo("");
    setGovTo(JTKSM_EMAIL);
    setGSentTo({});
    setPasteText("");
    setVisited([]);
    setFlippedCards({});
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
    setFlippedCards({});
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
  const lastAsked = useRef<string | null>(null);
  const unknownCount = useRef(0);
  // A case put on hold when the user said "I just want to know…"; a later number picks it up again.
  const parked = useRef<{ message: string; answers: AgentRequest["answers"]; key: string } | null>(null);
  const lastNoMatch = useRef(false);
  const talkLang = (): "en" | "ms" | "zh" => {
    const tl = talkRef.current ?? langRef.current;
    return tl === "zh" ? "zh" : tl === "ms" ? "ms" : "en";
  };
  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    try {
      localStorage.setItem("hakku-myds-theme", next ? "dark" : "light");
      document.documentElement.classList.toggle("dark", next);
    } catch {
      /* ignore */
    }
  };
  const flipCard = (cardKey: string) => setFlippedCards((cur) => ({ ...cur, [cardKey]: !cur[cardKey] }));

  // Explain a flagged contract clause in simple EN/BM using live ILMU when ready, else the plain statutory summary.
  const explainContractFinding = async (f: ContractResponse["findings"][number]) => {
    if (busy) return;
    const cardLang: Lc = flippedCards[f.id] ? (L === "ms" ? "en" : "ms") : L;
    const title = cardLang === "ms" ? f.titleMs : f.titleEn;
    const detail = cardLang === "ms" ? f.explainMs : f.explainEn;
    const askPrompt = cardLang === "ms" ? f.askMs : f.askEn;
    const cite = f.citation ? (cardLang === "ms" ? citationMs(f.citation) : f.citation) : "";
    user(cardLang === "ms" ? `Terangkan fasal "${title}" dalam bahasa mudah.` : `Explain "${title}" in simple language.`);
    talkRef.current = cardLang;
    if (ilmuMode === "live" && liveReady) {
      setBusy(true);
      go("law", true);
      const history = caps.slice(-6).map((c) => ({ role: c.w === "u" ? ("user" as const) : ("assistant" as const), content: c.text })).filter((m) => m.content);
      const q =
        cardLang === "ms"
          ? `Terangkan maksud terma kontrak "${title}" dalam bahasa mudah kepada pekerja berdasarkan teks kontrak: ${detail}${cite ? ` (${cite})` : ""}`
          : `Explain what the contract finding "${title}" means in simple everyday words based on the contract: ${detail}${cite ? ` (${cite})` : ""}`;
      const answer = await askHakku({ question: q, lang: cardLang, mode: "live", contractText: contract?.sourceText, history });
      setBusy(false);
      go("confirm");
      if (answer) {
        say(answer);
        return;
      }
    }
    const plain = [detail, askPrompt ? (cardLang === "ms" ? `Anda boleh tanya HR: "${askPrompt}"` : `What to ask HR: "${askPrompt}"`) : "", cite ? `(${cite})` : ""].filter(Boolean).join(" ");
    go("confirm");
    say(plain);
  };

  // Answer a common question; point at the user's own contract when it has the same issue.
  const answerFaqNow = (faq: FaqAnswer) => {
    const lang = talkLang();
    let reply = faq.text[lang];
    const hit = contract?.findings.find((f) => f.level !== "ok" && faq.findingIds?.includes(f.id));
    if (hit) reply += " " + S().faqContract(lang === "ms" ? hit.titleMs : hit.titleEn);
    if (mode === "complaint" && question && sameScript(question.text, reply)) reply += " " + S().backTo(question.text);
    say(reply);
  };
  // A general question with no ready answer: ILMU (live) with the recent chat, else the
  // government directory, else say honestly what Hakku can answer. Then pick up any open question.
  const askNow = async (text: string, resume?: string, lead?: string) => {
    setBusy(true);
    go("law", true);
    const history = caps.slice(-8).map((c) => ({ role: c.w === "u" ? ("user" as const) : ("assistant" as const), content: c.text })).filter((m) => m.content);
    const gov = answerGov(text);
    const answer = await askHakku({ question: text, lang: talkLang(), mode: ilmuMode, contractText: contract?.sourceText, history });
    go("ask");
    const body = answer ?? (gov ? gov.text[talkLang()] : S().askFallback);
    say((lead ? lead + " " : "") + body + (resume && sameScript(resume, body) ? " " + resume : ""));
    setBusy(false);
  };
  // Stop asking form questions; keep the case so a later number can pick it up again.
  const holdCase = () => {
    parked.current = question ? { message, answers, key: question.key } : null;
    setQuestion(null);
    setAgent(null);
    setMode(null);
    lastAsked.current = null;
    unknownCount.current = 0;
  };
  const nudgeFor = (key: string) => (key === "hourlyRateRm" || key === "basicSalaryRm" ? S().payNudge : S().numNudge);
  const runAgentStep = async (msg: string, ans: AgentRequest["answers"], correction?: string) => {
    const my = ++run.current;
    const ok = () => my === run.current;
    setMode("complaint");
    setBusy(true);
    setPending(null);
    setChecked(false);
    setAgent(null);
    setReviewedAgent(null);
    setReportText(null);
    setRepOpen(false);
    go("listen", true);
    const [r] = await Promise.all([
      callHakkuAgent({ message: msg, answers: ans, correction, caseTypeHint: ans?.caseType as AgentCaseType | undefined, mode: ilmuMode }),
      sleep(900),
    ]);
    if (!ok()) return;
    if (correction && r.caseType === "part_time") {
      const { hourlyRateRm, hoursThisMonth } = r.facts;
      setAnswers({ ...ans, caseType: "part_time", hourlyRateRm, hoursThisMonth });
    }
    setAgent(r);
    setReportText(null);
    if (r.questions.length) {
      const q = r.questions[0];
      // Never ask the exact same question twice in a row: explain what's needed instead.
      const repeat = lastAsked.current === q.key;
      lastAsked.current = q.key;
      setQuestion(q);
      go("ask");
      say(repeat && q.kind === "number" ? nudgeFor(q.key) : q.text);
      setBusy(false);
      return;
    }
    setQuestion(null);
    lastAsked.current = null;
    if (r.report || r.findings.length) lastNoMatch.current = false;
    if (!r.report && r.findings.length === 0) {
      go("ask");
      // Don't repeat the same line: the second time, say exactly what's missing.
      say(lastNoMatch.current ? S().noMatch2 : S().noMatch);
      lastNoMatch.current = true;
      setBusy(false);
      return;
    }
    go("law", true);
    say(S().lawCheck);
    await sleep(2000);
    if (!ok()) return;
    go("calc", true);
    setCalcDisplay(rm(r.totalRm || r.conditionalRm).replace("RM", "RM "));
    const infoOnly = r.totalRm === 0 && r.conditionalRm === 0 && r.findings.length > 0 && r.findings.every((f) => f.level === "info");
    const top = r.findings[0];
    say(
      r.totalRm > 0 ? S().owed(r.totalRm, r.conditionalRm)
      : r.conditionalRm > 0 ? S().maybeOwed(r.conditionalRm)
      : infoOnly && top ? `${talkLang() === "ms" ? top.titleMs : top.titleEn}. ${talkLang() === "ms" ? top.workingMs : top.workingEn}`
      : S().noMoney
    );
    if (infoOnly) {
      // Nothing to send (e.g. "your contract is exempt from stamp duty"): just show the result.
      await sleep(1600);
      if (!ok()) return;
      setRepOpen(true);
      setTab("rp");
      go("confirm");
      setBusy(false);
      return;
    }
    await sleep(2400);
    if (!ok()) return;
    go("write", true);
    setRepOpen(true);
    setTab("rp");
    await sleep(1200);
    if (!ok()) return;
    go("confirm");
    say(canReviewCaseFacts(r) ? S().reviewPrompt : S().reportReady);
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
    // Live: ILMU reads the message in context first. Plain numbers, greetings, chips and pasted
    // contracts keep the instant rule path.
    if (!displayLabel && useBrain(text)) {
      void think(text);
      return;
    }
    routeByRules(text, displayLabel);
  };

  const brainOn = ilmuMode === "live" && liveReady;
  const useBrain = (text: string) => {
    if (!brainOn || text.length > 400 || smallTalk(text)) return false;
    if (mode === "contract" && !contract) return false;
    if (question?.kind === "number" && /\d/.test(text)) {
      const read = interpretAnswer(question.key, text, agent?.caseType ?? null);
      if (read.kind === "value" && !misunderstood(text) && !isQuestion(text)) return false;
    }
    if (question?.options?.some((o) => o.label.toLowerCase() === text.toLowerCase() || o.value.toLowerCase() === text.toLowerCase())) return false;
    return true;
  };

  const think = async (text: string) => {
    setBusy(true);
    go("listen", true);
    const pending = mode === "complaint" && question ? { key: question.key, text: question.text, kind: question.kind, options: question.options?.map((o) => o.label) } : null;
    const known = agent ? Object.entries(agent.facts ?? {}).filter(([, v]) => typeof v === "number") : [];
    const facts = known.map(([k, v]) => `${k}=${v}`).join(", ");
    const decision = await chatHakku({
      text,
      lang: talkLang(),
      mode: ilmuMode,
      history: caps.slice(-8).map((c) => ({ role: c.w === "u" ? ("user" as const) : ("assistant" as const), content: c.text })).filter((m) => m.content),
      pending,
      caseSummary: mode === "complaint" && message ? `${agent?.caseType ?? "unknown role"}: "${message.slice(0, 300)}"${facts ? `; known: ${facts}` : ""}` : undefined,
      knownKeys: mode === "complaint" ? known.map(([k]) => k) : [],
      contractText: contract?.sourceText,
    });
    setBusy(false);
    go("ask");
    if (!decision) return routeByRules(text);
    if (decision.action === "answer" && pending && question) {
      const opt = question.options?.find((o) => o.label.toLowerCase() === decision.value.toLowerCase() || o.value.toLowerCase() === decision.value.toLowerCase());
      if (question.kind !== "number" && question.options?.length && !opt) return routeByRules(text);
      const next = { ...answers, [question.key]: opt ? opt.value : decision.value };
      setAnswers(next);
      unknownCount.current = 0;
      void runAgentStep(message, next);
      return;
    }
    if (decision.action === "correct") {
      // "不是2000，是2500": fix that fact and carry on with the case.
      const next = { ...answers, ...(agent?.caseType ? { caseType: agent.caseType } : {}), [decision.key]: decision.value };
      setAnswers(next);
      lastAsked.current = null;
      void runAgentStep(message, next);
      return;
    }
    if (decision.action === "reply") {
      const keep = mode === "complaint" && question && !decision.dropCase;
      if (decision.dropCase && mode === "complaint") holdCase();
      // A reply that already asks something ("你大概做了几天？") doesn't need the case question too.
      const asks = /[?？]\s*$/.test(decision.reply);
      say(decision.reply + (keep && question && !asks && sameScript(question.text, decision.reply) ? " " + S().backTo(question.text) : ""));
      return;
    }
    if (decision.action === "contract") {
      if (text.length > 200) void checkContractNow({ text });
      else startContract();
      return;
    }
    // "case": a work problem to calculate. Add to the open case, or start one.
    if (mode === "complaint" && message) {
      const merged = `${message}. ${text}`;
      setMessage(merged);
      setQuestion(null);
      void runAgentStep(merged, answers);
      return;
    }
    lastAsked.current = null;
    parked.current = null;
    const seed: AgentRequest["answers"] = mode === "contract" && contract ? contractToAnswers(contract.facts) : {};
    setMessage(text);
    setAnswers(seed);
    void runAgentStep(text, seed);
  };

  // The rule path: instant, offline, and the fallback whenever ILMU isn't available.
  const routeByRules = (text: string, displayLabel?: string) => {
    // Answering a pay question with "they want me to sign a contract…" means a new topic.
    if (mode === "complaint" && question && isContractQuestion(text) && !/\d/.test(text)) {
      setAgent(null);
      setQuestion(null);
      startContract();
      return;
    }
    if (!displayLabel) {
      // Thanks / hi / bye: reply kindly instead of starting a case.
      const chat = smallTalk(text);
      if (chat && !(mode === "complaint" && question)) {
        say(chat[talkLang()]);
        return;
      }
      // A general question ("Can they cut my pay for being late?") gets a direct answer.
      // "你听不懂", "不是这个", "that's not what I meant": say sorry, stop the form, listen again.
      if (misunderstood(text)) {
        if (mode === "complaint") holdCase();
        if (hasContentBeyond(text)) void askNow(text, undefined, S().sorry);
        else say(S().sorry + " " + S().sayAgain);
        return;
      }
      // "I don't know, I just want to know the minimum wage": they're asking, not opening a case.
      const onlyAsking = justAsking(text);
      if (onlyAsking && mode === "complaint") {
        parked.current = question ? { message, answers, key: question.key } : null;
        setQuestion(null);
        setAgent(null);
        setMode(null);
        lastAsked.current = null;
        unknownCount.current = 0;
      }
      const openQ = !onlyAsking && mode === "complaint" ? question : null;
      // Everyday government matters ("EPF 怎么提款", "perlu bayar cukai kalau gaji 3000?") go to the
      // right agency, even with numbers in them, as long as it's a question and not a story.
      const gov = answerGov(text);
      if (gov && (isQuestion(text) || onlyAsking) && !looksLikeClaim(text) && (GOV_FIRST.has(gov.id) || !answerFaq(text))) {
        void askNow(text, openQ ? S().backTo(openQ.text) : undefined);
        return;
      }
      const faq = answerFaq(text);
      // Numbers like "12 hours a day" are fine in a question; RM amounts mean a calculation.
      const hasMoney = /RM\s?\d|\d{3,}/i.test(text);
      if (faq && (!hasMoney || (faq.id === "deduction" && isQuestion(text)))) {
        if (onlyAsking) say(faq.text[talkLang()]);
        else answerFaqNow(faq);
        return;
      }
      // Any other general question ("怎么报税", "What is EIS?") gets an answer, not a pay form.
      if ((onlyAsking || isGeneralQuestion(text)) && !isContractQuestion(text)) {
        void askNow(text, openQ ? S().backTo(openQ.text) : undefined);
        return;
      }
    }
    if (mode === "complaint" && question) {
      if (question.kind === "text") {
        if (!readDayHoursList(text)) return say(question.text);
        const next = { ...answers, [question.key]: text };
        setAnswers(next);
        void runAgentStep(message, next);
        return;
      }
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
      if (!opt && question.key === "caseType") {
        // "he doesn't pay my overtime" instead of tapping a role: work out the role from it.
        const role = classifyCase(`${message}. ${text}`) ?? classifyCase(text);
        if (!role) return say(S().pickRole);
        const merged = `${message}. ${text}`;
        const next: AgentRequest["answers"] = { ...answers, caseType: role };
        setMessage(merged);
        setAnswers(next);
        setQuestion(null);
        lastAsked.current = null;
        void runAgentStep(merged, next);
        return;
      }
      if (!opt && question.kind === "number") {
        const read = interpretAnswer(question.key, text, agent?.caseType ?? null);
        if (read.kind === "switch") {
          // e.g. "I'm paid monthly" when asked for an hourly rate: change the case, don't repeat.
          const switched = { ...answers, ...read.answers };
          setAnswers(switched);
          setQuestion(null);
          lastAsked.current = null;
          void runAgentStep(`${message}. ${text}`, switched);
          return;
        }
        if (read.kind === "unknown") {
          unknownCount.current += 1;
          return say(unknownCount.current > 1 ? S().dontKnow2 : S().dontKnow);
        }
        unknownCount.current = 0;
        if (read.kind === "none") {
          // "我讲的是 face mask program" while asked for hours: a new topic, not a bad number.
          // "老板也没有付我工资" while asked for hours: more about the case, not a bad number.
          if (looksLikeClaim(text) || classifyCase(text)) {
            const merged = `${message}. ${text}`;
            setMessage(merged);
            setQuestion(null);
            lastAsked.current = null;
            void runAgentStep(merged, answers);
            return;
          }
          if (offTopicForNumber(text) && !classifyCase(text)) {
            holdCase();
            void askNow(text, undefined, S().leaveCase);
            return;
          }
          return say(nudgeFor(question.key));
        }
        const update = question.key === "hourlyRateRm" && agent?.caseType === "part_time" ? readPartTimeUpdate(text) : {};
        const next = { ...answers, ...(update.hoursThisMonth === undefined ? {} : { hoursThisMonth: update.hoursThisMonth }), [question.key]: String(read.value) };
        setAnswers(next);
        void runAgentStep(message, next);
        return;
      }
      const next = { ...answers, [question.key]: opt ? opt.value : text };
      setAnswers(next);
      void runAgentStep(message, next);
      return;
    }
    if (mode === "complaint" && agent) {
      if (agent.caseType === "part_time" && agent.report && !displayLabel) {
        const update = readPartTimeUpdate(text);
        if (update.hourlyRateRm !== undefined || update.hoursThisMonth !== undefined) {
          void runAgentStep(message, { ...answers, caseType: "part_time" }, text);
          return;
        }
      }
      const said = classifyCase(text);
      if (!(said && said !== agent.caseType)) {
        // After a report: extra details update the same case instead of starting over.
        if (agent.report && !/\d/.test(text) && !said && !isMeaningful(text)) {
          say(S().afterReport);
          return;
        }
        const more = `${message} ${text}`;
        setMessage(more);
        void runAgentStep(more, answers);
        return;
      }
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
    if (mode === null && parked.current && /^\s*(?:RM\s*)?\d/i.test(text)) {
      // "RM1500" after a question: carry on with the case that was put on hold.
      const p = parked.current;
      parked.current = null;
      const read = interpretAnswer(p.key as Parameters<typeof interpretAnswer>[0], text, (p.answers?.caseType as AgentCaseType | undefined) ?? null);
      if (read.kind === "value") {
        const next = { ...p.answers, [p.key]: String(read.value) };
        setMessage(p.message);
        setAnswers(next);
        void runAgentStep(p.message, next);
        return;
      }
    }
    if (mode === null && !isContractQuestion(text) && !isMeaningful(text)) {
      say(S().tellMore);
      return;
    }
    if (isContractQuestion(text) && mode === "contract" && contract && text.length <= 400) {
      // Already checked: repeat the verdict instead of asking for the contract again.
      const sv = S();
      say(`${contract.verdict === "risk" ? sv.vRisk(contract.counts.risk, contract.counts.ask) : contract.verdict === "ask" ? sv.vAsk(contract.counts.ask) : sv.vOk} ${sv.otherContract}`);
      setRepOpen(true);
      setTab("rp");
      return;
    }
    if (isContractQuestion(text)) {
      if (text.length > 400) void checkContractNow({ text });
      else startContract();
      return;
    }
    // A question Hakku has no ready answer for: ask ILMU (live) or explain what it can answer.
    if (isQuestion(text) && !/\d/.test(text) && !classifyCase(text) && !isContractQuestion(text) && !looksLikeClaim(text)) {
      void askNow(text);
      return;
    }
    // Nothing about work at all ("今天心情不好"): ask what happened instead of opening a pay form.
    if (mode === null && !classifyCase(text) && !looksLikeClaim(text) && !/(boss|bos\b|老板|老闆|majikan|employer|company|公司|syarikat|kerja|工作|做工|打工|work|job|\bHR\b|gaji|薪|工资|工資|salary|pay|bayar|contract|kontrak|合约|合約|kilang|kedai|shop|店)/i.test(text)) {
      say(S().tellMore);
      return;
    }
    // After a contract check, reuse what the contract already says (job type, salary).
    let seed: AgentRequest["answers"] = mode === "contract" && contract ? contractToAnswers(contract.facts) : {};
    const said = classifyCase(text);
    if (said && seed?.caseType && said !== seed.caseType) seed = {};
    lastAsked.current = null;
    parked.current = null;
    setMessage(text);
    setAnswers(seed);
    void runAgentStep(text, seed);
  };

  const onChip = (c: Chip) => {
    if (busy) return;
    if (c.act === "upload") {
      setRepOpen(true);
      setTab("ev");
      return;
    }
    if (c.act === "pay") {
      setMode("complaint");
      go("ask");
      say(t.payPrompt);
      document.querySelector<HTMLInputElement>('.hkd input[aria-label="Message"]')?.focus();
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
    return mode === null ? [
      { label: t.checkContract, act: "contract" },
      { label: t.checkPay, act: "pay" },
      { label: t.payExample, value: t.chips0[2] },
    ] : [{ label: t.payExample, value: t.chips0[2] }];
  })();

  // ---------- files ----------
  // Read any upload into text (PDF, Word, .txt) or page images (scanned PDF, photo).
  type DocRead =
    | { kind: "text"; text: string }
    | { kind: "images"; images: string[] }
    | { kind: "image"; data: string }
    | { kind: "locked" | "empty" | "unsupported" | "error" };
  const readDoc = async (file: File, cached?: string): Promise<DocRead> => {
    if (cached) return { kind: "text", text: cached };
    if (file.size === 0) return { kind: "empty" };
    if (isPdf(file)) {
      const pdf = await readPdf(file);
      return pdf.kind === "text" ? { kind: "text", text: pdf.text } : pdf.kind === "scanned" ? { kind: "images", images: pdf.images } : pdf.kind === "locked" ? { kind: "locked" } : { kind: "error" };
    }
    if (isDocx(file)) {
      const text = await readDocx(file);
      return text ? { kind: "text", text } : { kind: "error" };
    }
    if (file.type === "text/plain" || /\.(txt|md|csv)$/i.test(file.name)) {
      const text = (await file.text().catch(() => "")).trim();
      return text ? { kind: "text", text } : { kind: "empty" };
    }
    if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      try {
        return { kind: "image", data: await compressImage(file) };
      } catch {
        return { kind: "error" };
      }
    }
    return { kind: "unsupported" };
  };
  const looksLikePayslip = (name: string, text = "") =>
    guessKind(name) === "payslip" || /(payslip|pay slip|slip gaji|penyata gaji|net pay|gaji bersih|工资单|工資單|薪资单|薪水单)/i.test(text.slice(0, 600));

  // One place that decides what to do with an upload: contract check, payslip check, or a clear message.
  const handleDoc = async (file: File, name: string, cached?: string) => {
    setBusy(true);
    go("read", true);
    const r = await readDoc(file, cached);
    setBusy(false);
    if (r.kind === "text") {
      if (looksLikePayslip(name, r.text)) {
        // A payslip: check the pay on it (deductions, OT, minimum wage), as part of the current case if there is one.
        const msg = mode === "complaint" && message ? `${message}\n${r.text}` : r.text;
        const ans: AgentRequest["answers"] = mode === "complaint" ? answers : { caseType: "employee" };
        setMessage(msg);
        setAnswers(ans);
        setContract(null);
        void runAgentStep(msg, ans);
        return;
      }
      void checkContractNow({ text: r.text });
      return;
    }
    if (r.kind === "images") return void checkContractNow({ images: r.images });
    if (r.kind === "image") {
      if (looksLikePayslip(name)) {
        go("ask");
        say(S().payslipPhoto);
        return;
      }
      return void checkContractNow({ imageBase64: r.data });
    }
    go("ask");
    say(r.kind === "locked" ? S().pdfLocked : r.kind === "empty" ? S().emptyFile : r.kind === "unsupported" ? (/\.doc$/i.test(name) ? S().oldWord : S().unsupported) : S().pdfNote);
    if (r.kind !== "unsupported") window.setTimeout(() => document.getElementById("hkd-paste")?.focus(), 300);
  };

  const checkDoc = async (d: Doc) => {
    if (busy || !d.file) return;
    user(`📎 ${d.name}`);
    await handleDoc(d.file, d.name, d.textContent);
  };

  const addFiles = async (list: File[]) => {
    const added: Doc[] = [];
    for (const f of list) {
      const isImg = f.type.startsWith("image/");
      // Photos are shrunk before sending, so big phone photos are fine.
      if (f.size > (isImg ? 25 : 20) * 1048576) {
        showToast(t.tooBig(f.name));
        continue;
      }
      added.push({
        id: Date.now() + added.length,
        name: f.name,
        size: f.size,
        kind: mode === "complaint" ? guessKind(f.name) : guessKind(f.name) === "payslip" ? "payslip" : "contract",
        url: isImg ? URL.createObjectURL(f) : null,
        file: f,
      });
    }
    if (!added.length) return;
    setDocs((d) => [...d, ...added]);
    setRepOpen(true);
    setTab("ev");
    // Read the most useful file first: a document with text beats a photo.
    const rank = (d: Doc) => (d.file && (isPdf(d.file) || isDocx(d.file) || /\.txt$/i.test(d.name)) ? 0 : d.url ? 1 : 2);
    const pick = [...added].sort((a, b) => rank(a) - rank(b))[0];
    if (mode === "complaint") {
      // During a pay complaint, a payslip with text updates the case; anything else is kept as evidence.
      if (pick.file && looksLikePayslip(pick.name) && !pick.url) {
        user(`📎 ${pick.name}`);
        await handleDoc(pick.file, pick.name);
        return;
      }
      showToast(t.addedDoc(added[0].name));
      return;
    }
    if (pick.file) {
      user(`📎 ${pick.name}`);
      await handleDoc(pick.file, pick.name);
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
      // Show it in the box and send in 4 seconds, unless the user taps Edit or starts typing.
      setInput(text);
      inputLatest.current = text;
      draftAudio.current = audio;
      stopDraftTimer();
      let left = 4;
      setVoiceDraft({ audio, left });
      draftTimer.current = window.setInterval(() => {
        left -= 1;
        if (left <= 0) sendDraftRef.current();
        else setVoiceDraft((d) => (d && d.left > 0 ? { ...d, left } : d));
      }, 1000);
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
  // The user's own details replace the [brackets] in the letters.
  const fillIn = (body: string) => {
    let out = body;
    const name = details.name.trim();
    const co = details.co.trim();
    const phone = details.phone.trim();
    if (name) out = out.replace(/\[nama penuh(?: seperti dalam MyKad)?\]/gi, name);
    if (co) out = out.replace(/\[nama (?:majikan|syarikat|platform|klien)\]/gi, co);
    if (phone) out = out.replace(/\[(?:no\.|nombor) telefon\]/gi, phone);
    return out;
  };
  const hrBody = hrText ?? contract?.hrMessage[L] ?? "";
  const contractReportBody = fillIn(reportText ?? contract?.report?.body ?? "");
  const agentReportBody = fillIn(reportText ?? agent?.report?.body ?? "");
  const blanks = (target: "hr" | "report" | "complaint") => [...new Set(bodyFor(target).match(/\[(?:nama|no\.|nombor|jawatan|alamat|tarikh)[^\]]{0,40}\]/gi) ?? [])];
  // Real phones/tablets only: a touchscreen laptop also reports a coarse pointer, and there "mailto:" usually
  // opens nothing (no mail app set up), so laptops always get Gmail in the browser.
  const coarse = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const subjectFor = (target: "hr" | "report" | "complaint") =>
    target === "hr" ? (L === "ms" ? "Pertanyaan tentang kontrak pekerjaan" : "Questions about my employment contract") : target === "report" ? contract?.report?.perkara ?? "" : agent?.report?.perkara ?? "";
  const bodyFor = (target: "hr" | "report" | "complaint") => (target === "hr" ? hrBody : target === "report" ? contractReportBody : agentReportBody);
  const fullText = (target: "hr" | "report" | "complaint") => (target === "hr" ? hrBody : `Perkara: ${subjectFor(target)}\n\n${bodyFor(target)}`);

  const toFor = (target: "hr" | "report" | "complaint") => (target === "hr" ? emailTo : govTo);
  // Uploaded payslips / contracts go with the report to JTKSM as evidence (not with HR questions).
  const evidence = attachmentsThatFit(docs.filter((d) => d.file).map((d) => ({ name: d.name, file: d.file as File })));
  const gmailError = (e: unknown) => {
    const m = e instanceof Error ? e.message : "";
    if (m === "expired") {
      setGLink(null);
      return t.gExpired;
    }
    if (/popup/.test(m)) return t.gPopup;
    if (m === "gis-not-ready" || m === "gis-load") return t.gWait;
    return t.gFail(m || "error");
  };
  // Must run straight from the click: Google's popup is blocked if it opens after an await.
  const connectGmail = () => {
    linkGmail(gLink?.email)
      .then((l) => {
        setGLink(l);
        showToast(t.gLinked(l.email));
      })
      .catch((e) => showToast(gmailError(e)));
  };

  const confirmSend = async () => {
    if (!pending) return;
    const { kind, target } = pending;
    setPending(null);
    setChecked(false);
    if (target === "complaint" && (!agent?.report || (canReviewCaseFacts(agent) && reviewedAgent !== agent))) return;
    const text = fullText(target);
    if (kind === "gmail" || kind === "mail") {
      // Phones: the default mail app (Gmail app on most Android phones). Desktop: Gmail in the browser.
      const draft = { to: toFor(target), subject: subjectFor(target), body: bodyFor(target) };
      const url = kind === "mail" || coarse ? buildMailtoUrl(draft) : buildGmailComposeUrl(draft);
      if (url) {
        if (url.startsWith("mailto:")) window.location.href = url;
        else window.open(url, "_blank", "noopener,noreferrer");
      }
    } else if (kind === "copy" || kind === "portal") {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        /* still visible to select */
      }
      showToast(t.copied);
      if (kind === "portal") window.open(WFW_URL, "_blank", "noopener,noreferrer");
    } else if (kind === "send") {
      // Really sends, from the user's own Gmail. Failures stop here, so nothing is tracked as sent.
      const to = toFor(target);
      if (!linkIsFresh(gLink)) {
        setGLink(null);
        showToast(t.gExpired);
        return;
      }
      setGSending(true);
      try {
        await sendGmail(gLink, { to, subject: subjectFor(target), body: bodyFor(target), attachments: target === "hr" ? [] : evidence });
      } catch (e) {
        setGSending(false);
        showToast(gmailError(e));
        return;
      }
      setGSending(false);
      setGSentTo((x) => ({ ...x, [target]: to }));
      showToast(t.gSent(to));
    } else if (kind === "lapor" && agent) {
      const pack = buildJtksmReportPack(agent);
      if (pack) {
        saveReportPack(pack);
        router.push("/lapor");
      }
    }
    const isMail = kind === "gmail" || kind === "mail" || kind === "send";
    const toLabour = kind === "send" && /@mohr\.gov\.my$/i.test(toFor(target));
    const channel: TrackChannel = target === "hr" ? (isMail ? "email" : "wa") : toLabour ? "jtk" : isMail && target === "complaint" ? "email" : "jtk";
    const perkara = target === "hr" ? (L === "ms" ? "Semakan kontrak: soalan kepada HR" : "Contract check: questions to HR") : subjectFor(target);
    const total = target === "complaint" ? agent?.totalRm ?? 0 : 0;
    // Sending the same case by Gmail, WhatsApp and JTKSM is still one case in My cases.
    const already = cases.some((c) => c.perkara === perkara && c.totalRm === total && c.status !== "paid" && Date.now() - Date.parse(c.createdAt) < 12 * 3600 * 1000);
    if (!already) commitCases([createTrackedCase({ channel, caseType: target === "complaint" ? agent?.caseType ?? null : "employee", perkara, totalRm: total }), ...cases]);
    say(S().sent);
  };

  // A report with "[nama penuh]" still in it must not go to a government office for real.
  const sendBlocked = !!pending && pending.kind === "send" && pending.target !== "hr" && blanks(pending.target).length > 0;
  const ask = (kind: NonNullable<Pending>["kind"], target: NonNullable<Pending>["target"]) => {
    setChecked(false);
    setPending({ kind, target });
  };

  // ---------- render pieces ----------

  const toField = (
    <label className="hkd-to">
      <span>{t.to}</span>
      <input type="email" inputMode="email" autoComplete="email" value={emailTo} placeholder={t.toPh} onChange={(e) => setEmailTo(e.target.value)} />
    </label>
  );
  const govField = (
    <>
      <label className="hkd-to">
        <span>{t.to}</span>
        <input type="email" inputMode="email" autoComplete="off" value={govTo} placeholder={JTKSM_EMAIL} onChange={(e) => setGovTo(e.target.value)} />
      </label>
      <p className="rnote">{t.govTo}</p>
    </>
  );
  const sendBox = (target: "hr" | "report" | "complaint", toInDraft = false) => {
    const to = toFor(target);
    const gmailOk = isValidEmail(to);
    const live = linkIsFresh(gLink) ? gLink : null;
    const linked = !!live;
    const sentTo = gSentTo[target];
    return (
      <div className="hkd-send">
        {!toInDraft && (target === "hr" ? toField : govField)}
        {gmailConfigured() && (
          <div className="hkd-glink">
            {live ? (
              <p className="hkd-glinked">
                <span>✓ {t.gLinked(live.email)}</span>
                <button
                  type="button"
                  className="hkd-linkbtn"
                  onClick={() => {
                    unlinkGmail(live);
                    setGLink(null);
                  }}
                >
                  {t.gUnlink}
                </button>
              </p>
            ) : (
              <button type="button" className="g" onClick={connectGmail}>
                {t.gLink}
              </button>
            )}
            <p className="rnote">{t.gWhy}</p>
          </div>
        )}
        {linked && (
          <button type="button" className="g" disabled={!gmailOk || gSending} onClick={() => ask("send", target)}>
            {gSending ? t.gSending : target !== "hr" && to.trim().toLowerCase() === JTKSM_EMAIL ? t.gSendJtksm : t.gSend}
          </button>
        )}
        {linked && target !== "hr" && evidence.length > 0 && <p className="rnote">{t.gAttach(evidence.length)}</p>}
        {sentTo && <p className="hkd-gsent">✓ {t.gSent(sentTo)}</p>}
        <div className="ract hkd-ract">
          <button type="button" className={linked ? "p" : "g"} disabled={!gmailOk} onClick={() => ask(coarse ? "mail" : "gmail", target)}>
            {coarse ? t.mailApp : t.gmail}
          </button>
          {!gmailOk && <p className="rnote">{t.emailNeed}</p>}
          {gmailOk && !coarse && (
            <button type="button" className="hkd-linkbtn" onClick={() => ask("mail", target)}>
              {t.otherApp}
            </button>
          )}
          <button type="button" className="p" onClick={() => ask("copy", target)}>
            {t.copy}
          </button>
          <button type="button" className="p" onClick={() => window.print()}>
            {t.printPdf}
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
      <div className={`hkd-vd2 ${contract.verdict}`}>
        <h3>{contract.verdict === "risk" ? t.vHead.risk(contract.counts.risk) : contract.verdict === "ask" ? t.vHead.ask(contract.counts.ask) : t.vHead.ok()}</h3>
        <p>{t.vLine(contract.counts.risk, contract.counts.ask, contract.counts.ok, contract.verdict)}</p>
      </div>
      <div className="hkd-sheet">
        {(["risk", "ask", "ok"] as const).map((lv) => {
          const fs = contract.findings.filter((f) => f.level === lv);
          if (!fs.length) return null;
          return (
            <section key={lv} className={`hkd-grp ${lv}`}>
              <h4>{t.grp[lv]}</h4>
              <ul>
                {fs.map((f) => {
                  const cl: Lc = flippedCards[f.id] ? (L === "ms" ? "en" : "ms") : L;
                  const citeText = f.citation ? (cl === "ms" ? citationMs(f.citation) : f.citation) : "";
                  return (
                    <li key={f.id} className="hkd-row">
                      <span className="ic" aria-label={t.lv[lv]}>
                        {lv === "ok" ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                        ) : lv === "ask" ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14" /><circle cx="12" cy="18" r=".6" fill="currentColor" /></svg>
                        ) : (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M12 6.5v7" /><circle cx="12" cy="18" r=".6" fill="currentColor" /></svg>
                        )}
                      </span>
                      <div>
                        <b>{cl === "ms" ? f.titleMs : f.titleEn}</b>
                        <p>{cl === "ms" ? f.explainMs : f.explainEn}</p>
                        {citeText && <small className="law">{citeText}</small>}
                        <div className="hkd-card-act">
                          <button type="button" className="hkd-mini" onClick={() => flipCard(f.id)}>
                            {cl === "ms" ? "EN" : "BM"}
                          </button>
                          {lv !== "ok" && (
                            <button type="button" className="hkd-mini" disabled={busy} onClick={() => void explainContractFinding(f)}>
                              {t.explainBtn}
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <h3 className="sh">{t.askHrH}</h3>
      <div className="hkd-draft">
        {toField}
        <div className="hkd-subj">
          <span>{t.subj}</span>
          <span>{subjectFor("hr")}</span>
        </div>
        <textarea className="hkd-ta" rows={8} value={hrBody} onChange={(e) => setHrText(e.target.value)} aria-label={t.askHrH} />
        <div className="hkd-print-body" aria-hidden="true">{hrBody}</div>
      </div>
      <p className="rnote">{t.edit}</p>
      {sendBox("hr", true)}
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
                <div className="hkd-details">
                  <h4 className="hkd-h4">{t.dH}</h4>
                  <input aria-label={t.dName} placeholder={t.dName} autoComplete="name" value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} />
                  <input aria-label={t.dCo} placeholder={t.dCo} autoComplete="organization" value={details.co} onChange={(e) => setDetails((d) => ({ ...d, co: e.target.value }))} />
                  <input aria-label={t.dPhone} placeholder={t.dPhone} type="tel" autoComplete="tel" value={details.phone} onChange={(e) => setDetails((d) => ({ ...d, phone: e.target.value }))} />
                </div>
                <textarea className="hkd-ta hkd-paper-ta" rows={14} value={contractReportBody} onChange={(e) => setReportText(e.target.value)} aria-label={contract.report.perkara} />
                <div className="hkd-print-body" aria-hidden="true">{contractReportBody}</div>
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
      <CaseFactsReview result={agent} lang={L} busy={busy} reviewed={reviewedAgent === agent}
        onConfirm={() => setReviewedAgent(agent)}
        onEdit={() => { setReviewedAgent(null); setPending(null); }}
        onUpdate={(changes) => {
          const next = { ...answers, ...(agent.caseType ? { caseType: agent.caseType } : {}), ...changes };
          setAnswers(next);
          void runAgentStep(message, next);
        }} />
      {agent.findings.length > 0 && (
        <div className="hkd-sheet">
          {(["owed", "conditional", "info"] as const).map((g) => {
            const fs = agent.findings.filter((f) => (g === "owed" ? f.level !== "conditional" && f.level !== "info" : f.level === g));
            if (!fs.length) return null;
            const cls = g === "owed" ? "risk" : g === "conditional" ? "ask" : "ok";
            return (
              <section key={g} className={`hkd-grp ${cls}`}>
                <h4>{g === "owed" ? t.owedNow : g === "conditional" ? t.later : "Info"}</h4>
                <ul>
                  {fs.map((f, i) => {
                    const cardKey = `ag-${g}-${i}`;
                    const cl: Lc = flippedCards[cardKey] ? (L === "ms" ? "en" : "ms") : L;
                    return (
                      <li key={i} className="hkd-row">
                        <span className="ic" aria-hidden="true">
                          {g === "info" ? (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M12 11v6.5" /><circle cx="12" cy="7" r=".6" fill="currentColor" /></svg>
                          ) : (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 7h10M7 12h10M7 17h6" /></svg>
                          )}
                        </span>
                        <div>
                          <b>
                            {cl === "ms" ? f.titleMs : f.titleEn}
                            {f.amountRm > 0 && !(cl === "ms" ? f.titleMs : f.titleEn).includes(rm(f.amountRm)) && <span className="hkd-amt"> {rm(f.amountRm)}</span>}
                          </b>
                          <details>
                            <summary>{t.how}</summary>
                            <p>{cl === "ms" ? f.workingMs : f.workingEn}</p>
                          </details>
                          {f.citation && <small className="law">{cl === "ms" ? citationMs(f.citation) : f.citation}</small>}
                          <div className="hkd-card-act">
                            <button type="button" className="hkd-mini" onClick={() => flipCard(cardKey)}>
                              {cl === "ms" ? "EN" : "BM"}
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {agent.totalRm > 0 && (
            <div className="hkd-total">
              <span>{t.total}</span>
              <b>{rm(agent.totalRm)}</b>
            </div>
          )}
        </div>
      )}
      {agent.report && (!canReviewCaseFacts(agent) || reviewedAgent === agent) && (
        <>
          <div className="paper">
            <h3>{agent.report.perkara}</h3>
            <div className="hkd-details">
              <h4 className="hkd-h4">{t.dH}</h4>
              <input aria-label={t.dName} placeholder={t.dName} autoComplete="name" value={details.name} onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))} />
              <input aria-label={t.dCo} placeholder={t.dCo} autoComplete="organization" value={details.co} onChange={(e) => setDetails((d) => ({ ...d, co: e.target.value }))} />
              <input aria-label={t.dPhone} placeholder={t.dPhone} type="tel" autoComplete="tel" value={details.phone} onChange={(e) => setDetails((d) => ({ ...d, phone: e.target.value }))} />
            </div>
            <textarea className="hkd-ta hkd-paper-ta" rows={14} value={agentReportBody} onChange={(e) => setReportText(e.target.value)} aria-label={agent.report.perkara} />
            <div className="hkd-print-body" aria-hidden="true">{agentReportBody}</div>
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
  inputLatest.current = input;
  sendDraftRef.current = () => {
    stopDraftTimer();
    const text = inputLatest.current.trim();
    const audio = draftAudio.current;
    draftAudio.current = undefined;
    setVoiceDraft(null);
    setInput("");
    if (text) handle(text, audio);
  };
  const lastH = lastHIdx >= 0 ? caps[lastHIdx] : null;
  const lastUIdx = caps.map((c) => c.w).lastIndexOf("u");
  const lastU = lastUIdx >= 0 && lastUIdx >= caps.length - 2 ? caps[lastUIdx] : null;

  return (
    <div className={`hkd app${dark ? " dark" : ""}${sideOpen ? "" : " noside"}${repOpen ? " rep-on" : ""}`} lang={L === "ms" ? "ms" : "en"}>
      {showIntro && <Intro lang={L === "ms" ? "ms" : "en"} onDone={closeIntro} />}
      <div className="blobs" aria-hidden="true">
        <div className="blob a" />
        <div className="blob b" />
      </div>
      <header className="top">
        <button className="tbtn" type="button" aria-label={t.steps} aria-pressed={sideOpen} onClick={() => setSideOpen((v) => !v)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>{t.steps}</span>
        </button>
        <button type="button" className="brand" onClick={reset}>
          <HakkuLogo className="hkd-logo" size={36} />Hakku <small>{t.tag}</small>
        </button>
        <button type="button" className="tbtn hkd-how" onClick={() => setShowIntro(true)}>
          {t.howBtn}
        </button>
        <span className={`hkd-mode${liveReady && ilmuMode === "live" ? " on" : ""}`} title={liveReady && ilmuMode === "live" ? "YTL ILMU" : ""}>
          {liveReady && ilmuMode === "live" ? "ILMU live" : "Demo"}
        </span>
        <button
          className="tbtn"
          type="button"
          aria-label={t.voice}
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
        <button className="tbtn" type="button" aria-label={t.report} aria-pressed={repOpen} onClick={() => setRepOpen((v) => !v)}>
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
        <button type="button" className="tbtn hkd-theme" aria-label={dark ? t.lightMode : t.darkMode} aria-pressed={dark} title={dark ? t.lightMode : t.darkMode} onClick={toggleTheme}>
          {dark ? "☀" : "🌙"}
        </button>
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
                <div key={k} className="stepw">
                  <button
                    type="button"
                    className={`step${k === stage ? " cur" : ""}${visited.includes(k) && k !== stage ? " done" : ""}${openStep === k ? " open" : ""}`}
                    aria-expanded={openStep === k}
                    onClick={() => setOpenStep((o) => (o === k ? null : k))}
                  >
                    <span className="dot">{visited.includes(k) && k !== stage ? "✓" : i + 1}</span>
                    <span className="sl">{t.st[k]}</span>
                    <svg className="chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                  {openStep === k && (
                    <div className="stinfo">
                      <p>{t.stInfo[k]}</p>
                      <button
                        type="button"
                        onClick={() => {
                          if (k === "listen") void listen();
                          else if (k === "ask") (document.querySelector(".hkd .box input") as HTMLInputElement | null)?.focus();
                          else {
                            setRepOpen(true);
                            setTab(k === "read" ? "ev" : "rp");
                          }
                        }}
                      >
                        {t.stGo[k]}
                      </button>
                    </div>
                  )}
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

        <section className={`stage${mode === null ? " hkd-start" : ""}`}>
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
          <div className={`chips${mode === null ? " hkd-start-actions" : ""}`}>
            {chips.map((c) => (
              <button key={c.label} type="button" className="chip" onClick={() => onChip(c)}>
                {c.label}
              </button>
            ))}
          </div>
          {voiceDraft && (
            <div className="vdraft" role="status">
              <span className="vd-t">
                <b>🎙 {t.vdHeard}</b> {voiceDraft.left > 0 ? t.vdSending(voiceDraft.left) : t.vdEditing}
              </span>
              {voiceDraft.left > 0 && (
                <button type="button" className="vd-edit" onClick={editDraft}>
                  {t.vdEdit}
                </button>
              )}
              <button type="button" className="vd-send" onClick={() => sendDraftRef.current()}>
                {t.vdSend}
              </button>
              {voiceDraft.left > 0 && <span className="vd-bar" style={{ animationDuration: `${voiceDraft.left}s` }} key={voiceDraft.left === 4 ? "a" : "b"} />}
            </div>
          )}
          <form
            className="comp"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy) return;
              if (voiceDraft) return sendDraftRef.current();
              const v = input;
              setInput("");
              handle(v);
            }}
          >
            <div className="box">
              <button className="clip" type="button" aria-label={t.upload} onClick={() => onChip({ label: t.upload, act: "upload" })}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" />
                </svg>
              </button>
              <input
                type="text"
                autoComplete="off"
                aria-label="Message"
                placeholder={t.askShort}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (voiceDraft && voiceDraft.left > 0) editDraft();
                }}
                onFocus={() => voiceDraft && voiceDraft.left > 0 && editDraft()}
              />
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
              {listening && (
                <span className="micrec" role="status">
                  <i />
                  {t.recNow} · {t.recStop}
                </span>
              )}
              <button className={`mic${listening ? " on" : " idle"}`} type="button" aria-pressed={listening} aria-label={listening ? t.stopRecording : t.startRecording} disabled={transcribing || busy} onClick={() => void listen()}>
                {listening ? (
                  <span className="bars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                )}
              </button>
            </div>
          </form>
          <p className="hkd-foot">{t.disclaimer}</p>
          <div className="hkd-links">
            <Link href="/workspace">{t.toolWorkspace}</Link>
            <span aria-hidden="true">·</span>
            <Link href="/portals">{t.toolPortals}</Link>
            <span aria-hidden="true">·</span>
            <Link href="/tanya">{t.toolTanya}</Link>
            <span aria-hidden="true">·</span>
            <Link href="/vision">{t.toolVision}</Link>
          </div>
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
            {(contract || agent) && tab === "rp" && (
              <button type="button" className="hkd-print-btn" aria-label={t.printPdf} title={t.printPdf} onClick={() => window.print()}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 9V3h12v6" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="7" rx="1" />
                </svg>
              </button>
            )}
            <button className="x" type="button" aria-label="Close" onClick={() => setRepOpen(false)}>
              ×
            </button>
          </div>
          {tab === "ev" ? (
            <div className="pane">
              <div className="rbody">
                <p id="hkd-upload-privacy" className="rnote hkd-upload-privacy">{t.uploadPrivacy}</p>
                <button
                  type="button"
                  aria-describedby="hkd-upload-privacy"
                  onClick={() => fileRef.current?.click()}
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
                </button>
                <h3 className="sh">{t.pasteH}</h3>
                <textarea id="hkd-paste" className="hkd-ta" aria-label={t.pasteH} aria-describedby="hkd-upload-privacy" rows={5} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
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
                        {d.file && (d.file.type.startsWith("image/") || isPdf(d.file) || isDocx(d.file) || /\.txt$/i.test(d.name)) && (
                          <button type="button" className="hkd-doc-btn" disabled={busy} onClick={() => void checkDoc(d)}>
                            {d.kind === "payslip" ? t.readPayslip : t.readThis}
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
        accept="image/*,.pdf,.docx,.doc,.txt,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        hidden
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />

      <div className={`modal${pending ? " show" : ""}`} role="dialog" aria-modal="true" aria-labelledby="hkd-mt">
        <div className="dlg">
          <h3 id="hkd-mt">{t.mTitle}</h3>
          <p>{pending ? (pending.kind === "send" ? t.mSend(toFor(pending.target), gLink?.email ?? "") : t.mText[pending.kind]) : ""}</p>
          {pending && blanks(pending.target).length > 0 && <p className="hkd-warn">{t.mLeft(blanks(pending.target).join(", "))}</p>}
          {sendBlocked && <p className="hkd-warn">{t.mFill}</p>}
          <label>
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span>{t.mCheck}</span>
          </label>
          <div className="row">
            <button className="c" type="button" onClick={() => setPending(null)}>
              {t.cancel}
            </button>
            <button className="ok" type="button" disabled={!checked || sendBlocked || gSending} onClick={() => void confirmSend()}>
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
