"use client";

import dynamic from "next/dynamic";

const VirtualStaffApp = dynamic(
  () => import("@/components/virtual-staff/VirtualStaffApp"),
  { ssr: false }
);

export default function HomePage() {
  return <VirtualStaffApp />;
}
