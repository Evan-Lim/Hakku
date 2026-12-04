import { describe, expect, it } from "vitest";
import { detectTalkLang } from "@/lib/agent/language";

describe("answer in the user's language", () => {
  it("follows Chinese, Malay and English", () => {
    expect(detectTalkLang("HR叫我签合约，这个ok吗？", "en")).toBe("zh");
    expect(detectTalkLang("Gaji saya dua bulan tak dibayar", "en")).toBe("ms");
    expect(detectTalkLang("My boss did not pay my overtime", "ms")).toBe("en");
  });

  it("picks the main language of bahasa rojak", () => {
    expect(detectTalkLang("HR suruh saya sign contract, tapi saya tak faham nak ke tak nak eh", "en")).toBe("ms");
    expect(detectTalkLang("err boss aku suruh aku sign contract tapi contract ni aku tak faham", "en")).toBe("ms");
    expect(detectTalkLang("我的boss叫我sign这个合约可是我看不懂里面写什么", "en")).toBe("zh");
    expect(detectTalkLang("Can you check my contract, HR cakap kena sign hari ini", "ms")).toBe("en");
  });

  it("keeps the current language when it can't tell", () => {
    expect(detectTalkLang("RM2,000", "ms")).toBe("ms");
    expect(detectTalkLang("OK", "zh")).toBe("zh");
  });
});
