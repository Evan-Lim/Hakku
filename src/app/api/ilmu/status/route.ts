import { NextResponse } from "next/server";
import { hasLiveIlmuCredentials, ILMU_CONFIG } from "@/lib/ilmu/client";

const CACHE_TTL_MS = 60_000;
let cachedProbe: { ok: boolean; checkedAt: number } | null = null;

async function checkIlmuReachable(): Promise<boolean> {
  if (!hasLiveIlmuCredentials()) {
    return false;
  }
  const now = Date.now();
  if (cachedProbe && now - cachedProbe.checkedAt < CACHE_TTL_MS) {
    return cachedProbe.ok;
  }
  let ok = false;
  try {
    const base = ILMU_CONFIG.baseUrl.replace(/\/$/, "");
    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${ILMU_CONFIG.apiKey}` },
      signal: AbortSignal.timeout(3000),
    });
    ok = res.ok;
  } catch {
    ok = false;
  }
  cachedProbe = { ok, checkedAt: now };
  return ok;
}

export async function GET() {
  const credentialsConfigured = hasLiveIlmuCredentials();
  const liveReachable = await checkIlmuReachable();
  return NextResponse.json({
    credentialsConfigured,
    liveReachable,
    baseUrl: ILMU_CONFIG.baseUrl,
    models: {
      chat: ILMU_CONFIG.chatModel,
      vision: ILMU_CONFIG.visionModel,
      asr: ILMU_CONFIG.asrModel,
      tts: ILMU_CONFIG.ttsModel,
      embedding: ILMU_CONFIG.embeddingModel,
    },
    residency: "Malaysia Onshore (YTL AI Cloud)",
  });
}
