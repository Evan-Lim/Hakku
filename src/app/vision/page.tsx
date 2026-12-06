"use client";

import React from "react";
import Link from "next/link";
import { Button } from "@govtechmy/myds-react/button";
import { Tag } from "@govtechmy/myds-react/tag";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@govtechmy/myds-react/table";
import { useHakku } from "@/lib/store/HakkuContext";
import { ArrowRight, Cpu, Layers, Lock, ShieldCheck } from "lucide-react";

export default function VisionPage() {
  const { locale, setMyDigitalIdDialogOpen } = useHakku();

  return (
    <div className="mx-auto max-w-screen-xl space-y-6 px-4 py-8 md:px-6">
      <div className="space-y-2">
        <Tag variant="primary" size="small" mode="pill">
          {locale === "bm" ? "Hala Tuju Pengeluaran" : "Production Roadmap"}
        </Tag>
        <h1 className="font-heading text-2xl font-bold tracking-tight md:text-3xl">
          {locale === "bm"
            ? "Pautan Terus MyDigital ID & Portal Kerajaan"
            : "From Prototype to Direct Gov Sync"}
        </h1>
        <p className="max-w-2xl text-sm text-[#4f5f85] dark:text-[#a6b6dc]">
          {locale === "bm"
            ? "Menghubungkan rakyat dan PKS terus ke sistem kerajaan melalui AI berdaulat di Malaysia."
            : "Zero-retyping compliance connecting citizens and SMEs to official portals with onshore Malaysian AI."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="hk-card p-5">
          <div className="flex items-center gap-2 text-[#1f4fd8] dark:text-[#93b4ff]">
            <Lock className="h-4.5 w-4.5" />
            <h2 className="font-heading text-base font-bold">1. MyDigital ID</h2>
          </div>
          <p className="mt-2 text-sm text-[#4f5f85] dark:text-[#a6b6dc]">
            {locale === "bm"
              ? "Log masuk SSO OIDC tanpa menyimpan kata laluan pengguna."
              : "Consent-based OIDC sign-in with zero password storage."}
          </p>
        </div>

        <div className="hk-card p-5">
          <div className="flex items-center gap-2 text-txt-success">
            <Cpu className="h-4.5 w-4.5" />
            <h2 className="font-heading text-base font-bold">2. YTL ILMU + Rule Core</h2>
          </div>
          <p className="mt-2 text-sm text-[#4f5f85] dark:text-[#a6b6dc]">
            {locale === "bm"
              ? "AI membaca dokumen di Malaysia; enjin menentukan kiraan tepat."
              : "Onshore AI reads docs & speech; rule engines calculate every Ringgit."}
          </p>
        </div>

        <div className="hk-card p-5">
          <div className="flex items-center gap-2 text-[#1f4fd8] dark:text-[#93b4ff]">
            <Layers className="h-4.5 w-4.5" />
            <h2 className="font-heading text-base font-bold">3. MyGDX Sync</h2>
          </div>
          <p className="mt-2 text-sm text-[#4f5f85] dark:text-[#a6b6dc]">
            {locale === "bm"
              ? "Prapengisian borang PERKESO, KWSP, JTKSM dan MyTax."
              : "Consented pre-fill across PERKESO, KWSP, JTKSM, and MyTax."}
          </p>
        </div>
      </div>

      <div className="hk-card p-5">
        <h2 className="font-heading text-base font-bold">
          {locale === "bm" ? "Prototip vs Pengeluaran" : "Prototype vs. Production"}
        </h2>
        <div className="hk-scroll mt-3 overflow-x-auto">
          <Table className="min-w-[540px]">
            <TableHeader>
              <TableRow>
                <TableHead>{locale === "bm" ? "Lapisan" : "Layer"}</TableHead>
                <TableHead>{locale === "bm" ? "Hari Ini" : "Today (Hackathon)"}</TableHead>
                <TableHead>{locale === "bm" ? "Pengeluaran" : "Production"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-semibold">Identity</TableCell>
                <TableCell>MyDigital ID Modal</TableCell>
                <TableCell>Live OIDC / PKCE SSO</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">AI Stack</TableCell>
                <TableCell>ILMU Live / Local Demo Fallback</TableCell>
                <TableCell>Dedicated Onshore YTL Cloud</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">Statutory Math</TableCell>
                <TableCell>2026 EA 1955, Act 872 & Stamp Engines</TableCell>
                <TableCell>Live Gazetted Table Updates</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">Portals</TableCell>
                <TableCell>4 Pre-Filled Portal Mirrors</TableCell>
                <TableCell>Direct MyGDX API Submissions</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="hk-card p-5">
          <div className="flex items-center justify-between">
            <span className="font-heading text-sm font-bold">Workers & Gig</span>
            <Tag variant="success" size="small">Free Core</Tag>
          </div>
          <p className="mt-2 text-xs text-[#4f5f85] dark:text-[#a6b6dc]">
            Free contract, payslip & Act 872 checks in any Malaysian language.
          </p>
        </div>

        <div className="hk-card p-5">
          <div className="flex items-center justify-between">
            <span className="font-heading text-sm font-bold">Freelancers</span>
            <Tag variant="primary" size="small">RM19–39/mo</Tag>
          </div>
          <p className="mt-2 text-xs text-[#4f5f85] dark:text-[#a6b6dc]">
            Invoice 7-day trackers, SKSPS, i-Saraan Plus, and lease stamping.
          </p>
        </div>

        <div className="hk-card p-5">
          <div className="flex items-center justify-between">
            <span className="font-heading text-sm font-bold">SME Payroll</span>
            <Tag variant="warning" size="small">RM79–299/mo</Tag>
          </div>
          <p className="mt-2 text-xs text-[#4f5f85] dark:text-[#a6b6dc]">
            Pre-payday checks for local/foreign EPF, PERKESO, and e-Duti Setem.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button variant="primary-outline" size="small" className="rounded-full" onClick={() => setMyDigitalIdDialogOpen(true)}>
          <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
          MyDigital ID Modal
        </Button>
        <Button asChild variant="primary-fill" size="small" className="rounded-full">
          <Link href="/portals">
            {locale === "bm" ? "Lihat Simulasi Portal" : "Try Portal Mirrors"}
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
