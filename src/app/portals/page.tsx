"use client";

import React from "react";
import Link from "next/link";
import { Button } from "@govtechmy/myds-react/button";
import { Tag } from "@govtechmy/myds-react/tag";
import { useHakku } from "@/lib/store/HakkuContext";
import { ArrowRight, FileCheck, Landmark, Scale, ShieldCheck } from "lucide-react";

export default function PortalsDirectoryPage() {
  const { locale, portalPayload } = useHakku();

  const portals = [
    {
      href: "/portals/perkeso",
      agency: "PERKESO",
      title: "ASSIST & Lindung",
      url: "assist.perkeso.gov.my",
      badge: "SME & Gig",
      descEn: "Pre-filled Borang 8A, Lindung 24 Jam (0.75%), and SKSPS (1.25%).",
      descBm: "Borang 8A pra-isi, Lindung 24 Jam (0.75%) dan SKSPS (1.25%).",
      icon: ShieldCheck,
    },
    {
      href: "/portals/kwsp",
      agency: "KWSP",
      title: "i-Akaun & i-Saraan",
      url: "kwsp.gov.my",
      badge: "EPF",
      descEn: "Borang A payroll schedule, 2% foreign-worker EPF, and i-Saraan matching.",
      descBm: "Jadual Borang A, KWSP 2% pekerja asing dan padanan i-Saraan.",
      icon: Landmark,
    },
    {
      href: "/portals/kesuma",
      agency: "KESUMA · JTKSM",
      title: "Working for Workers & Gig Tribunal",
      url: "workforworkers.com.my",
      badge: "Claims",
      descEn: "Drafted JTKSM labour reports and Act 872 Gig Tribunal filings.",
      descBm: "Laporan WFW JTKSM pra-isi dan pemfailan Tribunal Gig Akta 872.",
      icon: Scale,
    },
    {
      href: "/portals/mytax",
      agency: "LHDN · SSM",
      title: "e-Duti Setem & BizTrust",
      url: "mytax.hasil.gov.my",
      badge: "Stamp Duty",
      descEn: "Item 4 contracts, Item 49(a) leases, and PKPS 2026 certificate preview.",
      descBm: "Kontrak Butiran 4, sewa 49(a) dan pratonton Sijil Setem PKPS.",
      icon: FileCheck,
    },
  ];

  return (
    <div className="mx-auto max-w-screen-xl space-y-6 px-4 py-8 md:px-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight">
            {locale === "bm" ? "Simulasi Portal Kerajaan" : "Portal Mirrors"}
          </h1>
          <p className="mt-1 text-sm text-[#4f5f85] dark:text-[#a6b6dc]">
            {locale === "bm"
              ? `Data sedia dipraisi untuk ${portalPayload.entityOrWorkerName}.`
              : `Active record ready: ${portalPayload.entityOrWorkerName}`}
          </p>
        </div>
        <Tag variant="warning" size="small">
          {locale === "bm" ? "Mod Simulasi" : "Interactive Sandbox"}
        </Tag>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {portals.map((p) => {
          const Icon = p.icon;
          return (
            <div
              key={p.href}
              className="hk-card flex flex-col justify-between p-5"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#1f4fd8] dark:bg-[#1d2e5c] dark:text-[#93b4ff]">
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#4f5f85] dark:text-[#a6b6dc]">
                      {p.agency}
                    </span>
                  </div>
                  <Tag size="small" variant="primary">
                    {p.badge}
                  </Tag>
                </div>

                <h2 className="font-heading text-lg font-bold">
                  {p.title}
                </h2>
                <p className="font-mono text-xs text-[#1f4fd8] dark:text-[#93b4ff]">
                  {p.url}
                </p>
                <p className="text-sm text-[#4f5f85] dark:text-[#a6b6dc]">
                  {locale === "bm" ? p.descBm : p.descEn}
                </p>
              </div>

              <div className="mt-4">
                <Button
                  asChild
                  variant="primary-fill"
                  size="medium"
                  className="w-full justify-center rounded-xl"
                >
                  <Link href={p.href}>
                    {locale === "bm" ? "Buka Portal" : "Open Mirror"}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
