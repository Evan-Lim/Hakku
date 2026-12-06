"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "@govtechmy/myds-react/hooks";
import { ToastProvider, ToastViewport } from "@govtechmy/myds-react/toast";
import { Skiplink } from "@govtechmy/myds-react/skiplink";
import {
  Navbar,
  NavbarAction,
  NavbarLogo,
  NavbarMenu,
  NavbarMenuItem,
} from "@govtechmy/myds-react/navbar";
import { ThemeSwitch } from "@govtechmy/myds-react/theme-switch";
import { Button } from "@govtechmy/myds-react/button";
import { HakkuProvider, useHakku } from "@/lib/store/HakkuContext";
import { t } from "@/lib/i18n/dictionary";
import { MyDigitalIdModal } from "@/components/shell/MyDigitalIdModal";
import { callIlmuStatus } from "@/lib/ilmu/browserBridge";
import { Cpu, Globe, ShieldCheck } from "lucide-react";

function InnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    locale,
    setLocale,
    ilmuMode,
    setIlmuMode,
    digitalIdProfile,
    setMyDigitalIdDialogOpen,
  } = useHakku();
  const [liveAvailable, setLiveAvailable] = useState(false);

  useEffect(() => {
    callIlmuStatus()
      .then((d) => setLiveAvailable(Boolean(d.credentialsConfigured)))
      .catch(() => setLiveAvailable(false));
  }, []);

  // The desk on "/" and the older v5 app on "/v5" bring their own header and layout.
  if (pathname === "/" || pathname === "/v5" || pathname === "/v5/") return <>{children}</>;

  return (
    <div className="hk-aura flex min-h-screen flex-col">
      <Skiplink href="#main-content">
        {locale === "bm" ? "Langkau ke kandungan utama" : "Skip to main content"}
      </Skiplink>

      <Navbar className="no-print border-b border-[#e3ebfb] bg-white/85 backdrop-blur-md dark:border-[#2d406b] dark:bg-[#0f1933]/85">
        <NavbarLogo src="/hakku-logo.svg" alt="Hakku" href="/">
          Hakku
        </NavbarLogo>

        <NavbarMenu>
          <NavbarMenuItem href="/" asChild>
            <Link href="/">{t(locale, "navHome")}</Link>
          </NavbarMenuItem>
          <NavbarMenuItem href="/workspace" asChild>
            <Link href="/workspace">{t(locale, "navWorkspace")}</Link>
          </NavbarMenuItem>
          <NavbarMenuItem href="/portals" asChild>
            <Link href="/portals">{t(locale, "navPortals")}</Link>
          </NavbarMenuItem>
          <NavbarMenuItem href="/vision" asChild>
            <Link href="/vision">{t(locale, "navVision")}</Link>
          </NavbarMenuItem>
        </NavbarMenu>

        <NavbarAction>
          <div className="ml-2 flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setIlmuMode(ilmuMode === "demo" ? "live" : "demo")}
              title={
                liveAvailable
                  ? "Toggle Live YTL ILMU / Demo"
                  : "Demo mode (set ILMU_API_KEY for Live)"
              }
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-[#d3e0fb] bg-[#f5f8ff] px-2.5 py-1 text-xs font-semibold text-[#1f4fd8] transition hover:bg-[#eaf1ff] dark:border-[#2d406b] dark:bg-[#19274a] dark:text-[#93b4ff] md:flex"
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>
                {ilmuMode === "live"
                  ? liveAvailable
                    ? "ILMU Live"
                    : "ILMU (Demo)"
                  : "Demo"}
              </span>
            </button>

            <Button
              variant="default-outline"
              size="small"
              onClick={() => setLocale(locale === "en" ? "bm" : "en")}
              aria-label="Toggle language"
              className="whitespace-nowrap rounded-full border-[#d3e0fb] dark:border-[#2d406b]"
            >
              <Globe className="mr-1 hidden h-3.5 w-3.5 sm:block" />
              {locale === "en" ? "BM" : "EN"}
            </Button>

            <ThemeSwitch />

            <Button
              variant={digitalIdProfile.authenticated ? "primary-outline" : "primary-fill"}
              size="small"
              onClick={() => setMyDigitalIdDialogOpen(true)}
              className="whitespace-nowrap rounded-full"
              aria-label={t(locale, "signInMyDigitalId")}
            >
              <ShieldCheck className="mr-1 h-3.5 w-3.5" />
              <span>
                {digitalIdProfile.authenticated
                  ? digitalIdProfile.nama.split(" ")[0]
                  : "MyDigital ID"}
              </span>
            </Button>
          </div>
        </NavbarAction>
      </Navbar>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="no-print border-t border-[#e3ebfb] bg-white/75 px-4 py-5 text-xs text-[#4f5f85] backdrop-blur-sm dark:border-[#2d406b] dark:bg-[#0f1933]/75 dark:text-[#a6b6dc]">
        <div className="mx-auto flex max-w-screen-xl flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
          <p className="max-w-xl">{t(locale, "disclaimer")}</p>
          <nav aria-label="Footer links" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-semibold text-[#1f4fd8] dark:text-[#93b4ff]">
            <Link href="/" className="hover:underline">{t(locale, "navHome")}</Link>
            <span aria-hidden="true" className="text-[#9fb6e6]">·</span>
            <Link href="/workspace" className="hover:underline">{t(locale, "navWorkspace")}</Link>
            <span aria-hidden="true" className="text-[#9fb6e6]">·</span>
            <Link href="/portals" className="hover:underline">{t(locale, "navPortals")}</Link>
            <span aria-hidden="true" className="text-[#9fb6e6]">·</span>
            <Link href="/tanya" className="hover:underline">{t(locale, "navAsk")}</Link>
            <span aria-hidden="true" className="text-[#9fb6e6]">·</span>
            <Link href="/vision" className="hover:underline">{t(locale, "navVision")}</Link>
          </nav>
        </div>
      </footer>

      <MyDigitalIdModal />
      <ToastViewport />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider defaultTheme="light" storageKey="hakku-myds-theme">
      <ToastProvider>
        <HakkuProvider>
          <InnerShell>{children}</InnerShell>
        </HakkuProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
