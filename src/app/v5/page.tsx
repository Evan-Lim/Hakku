"use client";

import dynamic from "next/dynamic";

// The previous home page (Hakku v5 step-by-step app), kept for reference.
const HakkuApp = dynamic(() => import("@/components/hakku-v5/HakkuApp"), { ssr: false });

export default function V5Page() {
  return <HakkuApp />;
}
