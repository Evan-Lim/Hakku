"use client";

import dynamic from "next/dynamic";

// Hakku desk (v6): one helper for contract checks and workplace complaints.
// Runs in the browser too, so the static Netlify export still works (rule engines only).
const HakkuDesk = dynamic(() => import("@/components/desk/HakkuDesk"), { ssr: false });

export default function HomePage() {
  return <HakkuDesk />;
}
