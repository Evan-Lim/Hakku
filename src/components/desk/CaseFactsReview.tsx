"use client";

import { useState } from "react";
import { readDayHoursList } from "@/lib/agent/payEvidence";
import type { AgentFactKey, AgentRequest, AgentResponse } from "@/lib/agent/types";

type Field = { key: AgentFactKey; en: string; ms: string; kind?: "days" | "status" | "term" };

const salary: Field = { key: "basicSalaryRm", en: "Basic monthly salary (RM)", ms: "Gaji pokok bulanan (RM)" };
const payment: Field[] = [
  { key: "daysSinceWorkCompleted", en: "Days since completion", ms: "Hari sejak kerja siap" },
  { key: "hasPaymentTerm", en: "Agreed payment term", ms: "Tempoh bayaran dipersetujui", kind: "term" },
  { key: "contractPaymentDays", en: "Agreed payment days", ms: "Bilangan hari bayaran dipersetujui" },
];

function fieldsFor({ caseType, facts }: AgentResponse): Field[] {
  if (caseType === "part_time") return [
    { key: "hourlyRateRm", en: "Hourly rate (RM)", ms: "Kadar sejam (RM)" },
    { key: "hoursThisMonth", en: "Hours this month", ms: "Jam bulan ini" },
    { key: "epfStatus", en: "EPF / KWSP", ms: "KWSP", kind: "status" },
    { key: "socsoStatus", en: "SOCSO / PERKESO", ms: "PERKESO", kind: "status" },
  ];
  if (caseType === "employee") return [
    salary,
    ...((facts.otHours !== undefined || facts.otPaidRm !== undefined) ? [
      { key: "otHours", en: "Ordinary overtime hours", ms: "Jam lebih masa biasa" },
      { key: "otPaidRm", en: "Overtime paid (RM)", ms: "Bayaran lebih masa (RM)" },
    ] satisfies Field[] : []),
    ...(facts.restDayHoursByDay ? [{ key: "restDayHoursByDay", en: "Hours per rest day", ms: "Jam bagi setiap hari rehat", kind: "days" }] satisfies Field[] : []),
    ...(facts.publicHolidayHoursByDay ? [{ key: "publicHolidayHoursByDay", en: "Hours per public holiday", ms: "Jam bagi setiap cuti umum", kind: "days" }] satisfies Field[] : []),
    ...((facts.restDayHoursByDay || facts.publicHolidayHoursByDay) ? [{ key: "normalDayHours", en: "Normal hours per workday", ms: "Jam kerja biasa sehari" }] satisfies Field[] : []),
  ];
  if (caseType === "gig_rider" && facts.pendingPayoutRm !== undefined) return [
    { key: "pendingPayoutRm", en: "Pending payout (RM)", ms: "Bayaran tertunggak (RM)" }, ...payment,
  ];
  if (caseType === "freelancer") return [
    { key: "invoiceAmountRm", en: "Invoice amount (RM)", ms: "Jumlah invois (RM)" }, ...payment,
  ];
  return [];
}

export const canReviewCaseFacts = (result: AgentResponse) => fieldsFor(result).length > 0;

export default function CaseFactsReview({ result, lang, busy, reviewed, onConfirm, onEdit, onUpdate }: {
  result: AgentResponse;
  lang: "en" | "ms";
  busy: boolean;
  reviewed: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onUpdate: (answers: NonNullable<AgentRequest["answers"]>) => void;
}) {
  const [error, setError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const fields = fieldsFor(result);
  const valueFor = (key: AgentFactKey) => {
    const value = key === "caseType" || key === "payrollFile" ? undefined : result.facts[key];
    if (Array.isArray(value)) return value.join(", ");
    return value === undefined && (key === "epfStatus" || key === "socsoStatus") ? "unknown" : String(value ?? "");
  };
  if (!fields.length) return null;
  return (
    <form className="hkd-fact-review" onChange={() => { setDirty(true); onEdit(); }} onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const changes: NonNullable<AgentRequest["answers"]> = {};
      for (const field of fields) {
        const value = String(data.get(field.key) ?? "").trim();
        if (!value || value === valueFor(field.key)) continue;
        if ((field.kind === "days" && !readDayHoursList(value))
          || (field.key === "contractPaymentDays" && !/^[1-9]\d{0,2}$/.test(value))) {
          setError(true);
          return;
        }
        changes[field.key] = value;
      }
      if (changes.contractPaymentDays !== undefined && changes.hasPaymentTerm !== "false") changes.hasPaymentTerm = true;
      setError(false);
      if (Object.keys(changes).length) onUpdate(changes);
      else setDirty(false);
    }}>
      <h3>{lang === "ms" ? "Semak maklumat kes" : "Check your case details"}</h3>
      <p>{lang === "ms" ? "Betulkan maklumat sebelum menggunakan draf." : "Correct any details before using the draft."}</p>
      <div className="hkd-fact-grid">
        {fields.map((field) => (
          <label key={field.key}>
            {field[lang]}
            {field.kind === "status" || field.kind === "term" ? (
              <select name={field.key} defaultValue={valueFor(field.key)}>
                {field.kind === "status" ? <>
                  <option value="unknown">{lang === "ms" ? "Belum disahkan" : "Unknown"}</option>
                  <option value="paid">{lang === "ms" ? "Dibayar" : "Paid"}</option>
                  <option value="unpaid">{lang === "ms" ? "Belum dibayar" : "Unpaid"}</option>
                </> : <>
                  <option value="" disabled>{lang === "ms" ? "Tidak dinyatakan" : "Unspecified"}</option>
                  <option value="true">{lang === "ms" ? "Ada" : "Yes"}</option>
                  <option value="false">{lang === "ms" ? "Tiada" : "No"}</option>
                </>}
              </select>
            ) : (
              <input name={field.key} defaultValue={valueFor(field.key)}
                type={field.kind === "days" ? "text" : "number"} inputMode={field.kind === "days" ? "text" : "decimal"}
                min={field.key === "hourlyRateRm" ? 0.01 : field.key === "contractPaymentDays" || field.key === "normalDayHours" ? 1 : 0}
                max={field.key === "contractPaymentDays" ? 999 : field.key === "normalDayHours" ? 24 : undefined}
                step={field.key === "contractPaymentDays" || field.key === "daysSinceWorkCompleted" ? 1 : 0.01} />
            )}
          </label>
        ))}
      </div>
      {error && <p role="alert">{lang === "ms" ? "Semak bilangan hari atau senarai jam dan cuba lagi." : "Check the number of days or the list of hours and try again."}</p>}
      <div className="hkd-fact-actions">
        <button type="submit" className="hkd-btn" disabled={busy || !dirty}>{lang === "ms" ? "Kemas kini kiraan" : "Update calculation"}</button>
        {result.report && !reviewed && <button type="button" className="hkd-btn" disabled={busy || dirty} onClick={onConfirm}>
          {lang === "ms" ? "Sahkan dan buka draf" : "Confirm details and open draft"}
        </button>}
      </div>
    </form>
  );
}
