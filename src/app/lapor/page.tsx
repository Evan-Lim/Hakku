"use client";

// /lapor — the JTKSM report page. The agent pre-fills everything it can; the user adds their own
// name, IC and phone, ticks the declaration and submits. Submitting goes to the Hakku mirror only
// (POST /api/agent/submit); the official portal is opened by the user, who pastes with Copy buttons.

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@govtechmy/myds-react/button";
import { useHakku } from "@/lib/store/HakkuContext";
import { callHakkuAgentSubmit } from "@/lib/agent/agentBridge";
import { loadReportPack, missingUserFields, type JtksmReportPack } from "@/lib/agent/handoff";
import type { PortalField } from "@/lib/agent/types";

const TEXT = {
  en: {
    title: "Complaint to the Labour Department (JTKSM)",
    sub: "Everything below is filled in from your check. Fix anything that is wrong, then submit.",
    demo: "This is a Hakku page. The official complaint is made on the portal below, where you log in with your own account.",
    empty: "There is no report to show yet. Start a check first, and Hakku will prepare the report for you.",
    start: "Start a check",
    you: "you fill this in",
    hakku: "filled by Hakku",
    copy: "Copy",
    copied: "Copied",
    consent: "I have checked this report and the details are true.",
    missing: (list: string) => `Please fill in these required fields first: ${list}.`,
    submit: "Submit report",
    sending: "Submitting…",
    official: "Open the official portal",
    officialNote: "On the official portal, log in and paste each part with the Copy buttons.",
    done: "Report submitted",
    doneNote: "Demo reference number, not an official JTKSM number.",
    failed: "We could not submit the report. Please try again.",
    attachments: "Documents to attach",
    attachNote: "Upload these yourself on the official portal. Hakku does not attach files for you.",
  },
  bm: {
    title: "Aduan kepada Jabatan Tenaga Kerja (JTKSM)",
    sub: "Semua di bawah diisi daripada semakan anda. Betulkan jika ada yang salah, kemudian hantar.",
    demo: "Ini halaman Hakku. Aduan rasmi dibuat di portal di bawah, di mana anda log masuk dengan akaun anda sendiri.",
    empty: "Belum ada laporan untuk dipaparkan. Mulakan semakan dahulu dan Hakku akan menyediakan laporan untuk anda.",
    start: "Mula semakan",
    you: "anda isi",
    hakku: "diisi oleh Hakku",
    copy: "Salin",
    copied: "Disalin",
    consent: "Saya telah menyemak laporan ini dan maklumat adalah benar.",
    missing: (list: string) => `Sila isi medan wajib ini dahulu: ${list}.`,
    submit: "Hantar laporan",
    sending: "Menghantar…",
    official: "Buka portal rasmi",
    officialNote: "Di portal rasmi, log masuk dan tampal setiap bahagian dengan butang Salin.",
    done: "Laporan dihantar",
    doneNote: "Nombor rujukan demo, bukan nombor rasmi JTKSM.",
    failed: "Laporan tidak dapat dihantar. Sila cuba lagi.",
    attachments: "Dokumen untuk dilampirkan",
    attachNote: "Muat naik dokumen ini sendiri di portal rasmi. Hakku tidak melampirkan fail untuk anda.",
  },
} as const;

export default function LaporPage() {
  const { locale } = useHakku();
  const tx = TEXT[locale === "bm" ? "bm" : "en"];
  const [pack, setPack] = useState<JtksmReportPack | null>(null);
  const [fields, setFields] = useState<PortalField[]>([]);
  const [consent, setConsent] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [reference, setReference] = useState<string | null>(null);
  // The letter as Hakku wrote it, with [placeholders]. Until the user edits the letter themselves,
  // their name, phone and the employer/platform name are filled into it as they type.
  const [template, setTemplate] = useState("");
  const [letterEdited, setLetterEdited] = useState(false);

  useEffect(() => {
    const loaded = loadReportPack();
    setPack(loaded);
    setFields(loaded ? loaded.fields.filter((f) => f.key !== "declaration") : []);
    setTemplate(loaded?.fields.find((f) => f.key === "description")?.value ?? "");
  }, []);

  const missingFields = useMemo(() => missingUserFields(fields), [fields]);
  const missing = missingFields.length > 0;
  const canSubmit = consent && !missing && status !== "sending";

  const fillLetter = (letter: string, fs: PortalField[]) => {
    const v = (k: string) => fs.find((f) => f.key === k)?.value.trim() ?? "";
    const name = v("complainantName");
    const phone = v("phone");
    const party = v("employerName") || v("counterparty");
    let out = letter;
    if (name) out = out.replace(/\[nama penuh seperti dalam MyKad\]|\[nama penuh\]/g, name);
    if (phone) out = out.replace(/\[no\. telefon\]/g, phone);
    if (party) out = out.replace(/\[nama (?:majikan|platform|klien)\]/g, party);
    return out;
  };

  const update = (key: string, value: string) => {
    if (key === "description") setLetterEdited(true);
    setFields((prev) => {
      const next = prev.map((f) => (f.key === key ? { ...f, value } : f));
      if (key === "description" || letterEdited || !template) return next;
      return next.map((f) => (f.key === "description" ? { ...f, value: fillLetter(template, next) } : f));
    });
  };

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard blocked: the text is still selectable in the field */
    }
    setCopiedKey(key);
  };

  const submit = async () => {
    if (!pack || !canSubmit) return;
    setStatus("sending");
    try {
      const res = await callHakkuAgentSubmit({
        portalId: pack.portalId,
        target: "mirror",
        consentConfirmed: true,
        fields: [...fields, { key: "declaration", labelMs: "Pengakuan maklumat adalah benar", value: "Ya", filledBy: "user" }],
      });
      setReference(res.referenceNo);
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  };

  if (!pack) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="hk-card p-6 text-center">
          <h1 className="font-heading text-xl font-bold">{tx.title}</h1>
          <p className="mt-2 text-sm text-[#4f5f85] dark:text-[#a6b6dc]">{tx.empty}</p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#1f4fd8] px-6 text-sm font-semibold text-white transition hover:bg-[#143aa8]"
          >
            {tx.start}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <header className="space-y-1.5">
        <p className="text-xs font-bold uppercase tracking-wider text-[#1f4fd8] dark:text-[#93b4ff]">{pack.agencyMs}</p>
        <h1 className="font-heading text-2xl font-bold tracking-tight">{tx.title}</h1>
        <p className="text-sm text-[#4f5f85] dark:text-[#a6b6dc]">{tx.sub}</p>
        <p className="hk-soft px-3.5 py-2 text-xs text-[#4f5f85] dark:text-[#a6b6dc]">{tx.demo}</p>
      </header>

      {reference && (
        <section role="status" className="rounded-2xl border border-otl-success-200 bg-bg-success-50 p-5 text-center">
          <p className="text-body-lg font-semibold">{tx.done}</p>
          <p className="mt-2 font-mono text-body-lg font-semibold">{reference}</p>
          <p className="mt-2 text-body-sm text-txt-black-700">{tx.doneNote}</p>
        </section>
      )}

      <section className="hk-card divide-y divide-[#e3ebfb] px-5 dark:divide-[#23335a]">
        <div className="py-3">
          <p className="text-body-sm font-semibold">Perkara</p>
          <p className="mt-1 text-body-md">{pack.perkara}</p>
        </div>
        {fields.map((f) => {
          const long = f.key === "description";
          return (
            <div key={f.key} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`f-${f.key}`} className="min-w-0 text-body-sm font-semibold">
                  {f.labelMs}
                </label>
                <span className="flex shrink-0 items-center gap-2">
                  <span
                    className={
                      f.filledBy === "user"
                        ? "shrink-0 whitespace-nowrap rounded-full bg-bg-warning-50 px-2 py-0.5 text-body-2xs font-semibold text-txt-warning"
                        : "shrink-0 whitespace-nowrap rounded-full bg-bg-primary-50 px-2 py-0.5 text-body-2xs font-semibold text-txt-primary"
                    }
                  >
                    {f.filledBy === "user" ? tx.you : tx.hakku}
                  </span>
                  <button
                    type="button"
                    onClick={() => copy(f.key, f.value)}
                    className="rounded-md border border-otl-gray-200 px-2 py-1 text-body-xs font-semibold"
                  >
                    {copiedKey === f.key ? tx.copied : tx.copy}
                  </button>
                </span>
              </div>
              {long ? (
                <textarea
                  id={`f-${f.key}`}
                  rows={10}
                  value={f.value}
                  onChange={(e) => update(f.key, e.target.value)}
                  className="hk-scroll w-full rounded-lg border border-otl-gray-200 bg-bg-white p-3 text-body-sm leading-relaxed text-txt-black-900"
                />
              ) : (
                <input
                  id={`f-${f.key}`}
                  value={f.value}
                  onChange={(e) => update(f.key, e.target.value)}
                  className="h-11 w-full rounded-lg border border-otl-gray-200 bg-bg-white px-3 text-body-md text-txt-black-900"
                />
              )}
            </div>
          );
        })}
        {pack.attachments.length > 0 && (
          <div className="py-3">
            <p className="text-body-sm font-semibold">{tx.attachments}</p>
            <p className="mt-1 text-body-xs text-txt-black-700">{tx.attachNote}</p>
            <ol className="mt-1 list-decimal pl-5 text-body-sm">
              {pack.attachments.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
          </div>
        )}
      </section>

      {!reference && (
        <section className="space-y-3">
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-body-md">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="h-5 w-5" />
            {tx.consent}
          </label>
          {missing && <p className="text-body-sm text-txt-warning">{tx.missing(missingFields.map((f) => f.labelMs).join(", "))}</p>}
          {status === "error" && <p className="text-body-sm text-txt-danger">{tx.failed}</p>}
          <Button variant="primary-fill" size="large" className="w-full justify-center" disabled={!canSubmit} onClick={submit}>
            {status === "sending" ? tx.sending : tx.submit}
          </Button>
        </section>
      )}

      <a
        href={pack.officialUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center rounded-lg border border-otl-gray-200 font-semibold text-txt-primary"
      >
        {tx.official}
      </a>
      <p className="text-center text-body-sm text-txt-black-700">{tx.officialNote}</p>
    </div>
  );
}
