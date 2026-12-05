"use client";

import { useEffect, useState } from "react";
import HakkuDesk from "@/components/desk/HakkuDesk";

// Hakku desk (v6): one helper for contract checks and workplace complaints.
// Runs purely after mount so Next.js doesn't emit Suspense bailout comments on /.
export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return <HakkuDesk />;
}
