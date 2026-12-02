import { NextResponse } from "next/server";
import { hasLiveIlmuCredentials, ILMU_CONFIG } from "@/lib/ilmu/client";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "hakku-virtual-staff",
    liveIlmuConfigured: hasLiveIlmuCredentials(),
    chatModel: ILMU_CONFIG.chatModel,
  });
}
