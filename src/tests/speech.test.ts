import { describe, expect, it } from "vitest";
import { speechLangFor } from "@/components/agent/speech";

describe("voice language for Hakku's reply", () => {
  it("reads BM and rojak with a Malay voice, English with English, Chinese with Chinese", () => {
    expect(speechLangFor("Baik, mari semak sebelum anda tandatangan. Hantar gambar kontrak, atau tampal teksnya.")).toBe("ms-MY");
    expect(speechLangFor("HR suruh saya sign contract, tapi saya tak faham nak ke tak nak")).toBe("ms-MY");
    expect(speechLangFor("Sure, let's check it before you sign. Send me a photo of the contract.")).toBe("en-MY");
    expect(speechLangFor("为了检查对的项目，请问你是哪一种？")).toBe("zh-CN");
  });
});
