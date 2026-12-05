import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getIlmuClient,
  ILMU_CONFIG,
  resolveEffectiveMode,
} from "@/lib/ilmu/client";
import { runDemoAsr } from "@/lib/ilmu/demoEngine";

const asrRequestSchema = z.object({
  mode: z.enum(["demo", "live"]).optional(),
  persona: z.enum(["freelancer", "sme", "worker"]).default("freelancer"),
  scenarioId: z.string().optional(),
  audioBase64: z.string().optional(),
  customSpokenHint: z.string().optional(),
});

const ASR_HINT =
  "Malaysian speaker using bahasa rojak: Bahasa Melayu, English and 中文 mixed in one sentence, e.g. \"boss saya tak bayar OT, I kerja 20 jam\", \"我的boss没有pay我OT\", \"HR suruh I sign contract\". Write each word in the language it was spoken: English words in English, Malay words in Malay, Chinese in Chinese characters. Do not translate. Common words: HR, boss, bos, sign, contract, kontrak, offer letter, OT, overtime, gaji, salary, payslip, slip gaji, EPF, KWSP, SOCSO, PERKESO, resign, notice, probation, annual leave, MC, cuti, part-time, Grab, rider, potong gaji, tak, nak, faham, ok tak, lah, meh, 老板, 加班, 薪水, 合约.";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = asrRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid ASR request" }, { status: 400 });
    }

    const { mode, persona, scenarioId, audioBase64, customSpokenHint } = parsed.data;
    const resolution = resolveEffectiveMode(mode);

    if (resolution.activeMode === "live" && audioBase64) {
      const client = getIlmuClient();
      if (client) {
        try {
          const mimeMatch = /^data:(audio\/[^;,]+)/i.exec(audioBase64);
          const rawMime = mimeMatch?.[1]?.toLowerCase() ?? "audio/webm";
          const mimeType = rawMime.split(";")[0].trim();
          const ext =
            mimeType === "audio/mp4" || mimeType === "audio/x-m4a"
              ? "m4a"
              : mimeType === "audio/ogg"
                ? "ogg"
                : mimeType === "audio/wav" || mimeType === "audio/x-wav"
                  ? "wav"
                  : mimeType === "audio/mpeg"
                    ? "mp3"
                    : "webm";
          const cleanB64 = audioBase64.includes(",")
            ? audioBase64.split(",")[1]
            : audioBase64;
          const buffer = Buffer.from(cleanB64, "base64");
          if (buffer.length > 0) {
            const file = new File([buffer], `voice-note.${ext}`, { type: mimeType });
            // Malaysians mix languages in one sentence ("HR suruh saya sign contract"); tell the
            // model so English words stay English. If ILMU rejects the hint, transcribe without it.
            const transcription = await client.audio.transcriptions
              .create({ model: ILMU_CONFIG.asrModel, file, prompt: ASR_HINT })
              .catch(() => client.audio.transcriptions.create({ model: ILMU_CONFIG.asrModel, file }));
            return NextResponse.json({
              executionMode: "live",
              modelUsed: ILMU_CONFIG.asrModel,
              transcript: transcription.text,
              detectedLanguages: ["BM", "EN", "中文", "Manglish"],
            });
          }
        } catch (err) {
          console.warn("ILMU ASR fallback triggered:", err);
        }
      }
    }

    return NextResponse.json(
      runDemoAsr({
        persona,
        scenarioId,
        customSpokenHint,
        fallbackNotice: resolution.fallbackNotice,
      })
    );
  } catch {
    return NextResponse.json({ error: "ASR processing failed" }, { status: 500 });
  }
}
