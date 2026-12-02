"use client";

import dynamic from "next/dynamic";

// Hakku v5: the full workers' rights app runs in the browser (no server needed),
// so it also works on the static Netlify export.
const HakkuApp = dynamic(() => import("@/components/hakku-v5/HakkuApp"), { ssr: false });

export default function HomePage() {
  return <HakkuApp />;
}
