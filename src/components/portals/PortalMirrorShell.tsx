"use client";

import React from "react";
import Link from "next/link";
import { Tag } from "@govtechmy/myds-react/tag";
import { Button } from "@govtechmy/myds-react/button";
import { useHakku } from "@/lib/store/HakkuContext";
import { t } from "@/lib/i18n/dictionary";
import { ArrowLeft, ShieldCheck } from "lucide-react";

interface PortalMirrorShellProps {
  agencyName: string;
  portalTitle: string;
  mirroredUrl: string;
  children: React.ReactNode;
}

export function PortalMirrorShell({
  agencyName,
  portalTitle,
  mirroredUrl,
  children,
}: PortalMirrorShellProps) {
  const { locale, digitalIdProfile, setMyDigitalIdDialogOpen } = useHakku();

  return (
    <div className="pb-12">
      <div className="mx-auto max-w-screen-xl space-y-5 px-4 pt-6 md:px-6">
        <div className="hk-card no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4f5f85] dark:text-[#a6b6dc]">
              <Link
                href="/portals"
                className="inline-flex items-center font-semibold text-[#1f4fd8] hover:underline dark:text-[#93b4ff]"
              >
                <ArrowLeft className="mr-1 h-3.5 w-3.5" />
                {t(locale, "navPortals")}
              </Link>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#0a1b45] dark:text-[#edf2ff]">
                {agencyName}
              </span>
              <Tag variant="warning" size="small">
                SIMULATION
              </Tag>
            </div>
            <h1 className="truncate font-heading text-lg font-bold tracking-tight">
              {portalTitle}
            </h1>
            <p className="text-xs text-[#4f5f85] dark:text-[#a6b6dc]">
              {t(locale, "mirrorWarning")} · <code>{mirroredUrl}</code>
            </p>
          </div>

          <Button
            variant={digitalIdProfile.authenticated ? "default-outline" : "primary-fill"}
            size="small"
            className="shrink-0 rounded-full"
            onClick={() => setMyDigitalIdDialogOpen(true)}
          >
            <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
            {digitalIdProfile.authenticated
              ? digitalIdProfile.nama.split(" ")[0]
              : locale === "bm"
                ? "Auto-Isi MyDigital ID"
                : "Auto-Fill ID"}
          </Button>
        </div>

        {children}
      </div>
    </div>
  );
}
