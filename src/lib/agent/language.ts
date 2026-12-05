// Which language Hakku should answer in: the language the user is writing or speaking in.
// For mixed "bahasa rojak" sentences, the language with the most words wins.

export type TalkLang = "en" | "ms" | "zh";

const MS = new Set(
  "saya aku awak kau kamu dia kami kita mereka tak tidak nak mahu hendak boleh kerja gaji dah sudah belum lagi bulan hari minggu tahun satu dua tiga empat lima suruh faham tapi tetapi dan atau ini ni itu tu ke kah lah je saja apa macam mana bila kenapa sebab kena bayar dibayar kontrak majikan pekerja ada tiada untuk dengan yang pun juga tolong semak eh betul salah cuti sakit lebih masa jam sehari dapat berapa buat pergi cakap sikit banyak lepas kat dekat bos tahan potong lewat lambat bagi terima baru lama sangat memang jangan mesti patut seminggu sebulan berapa minta beri bagi kat dekat sini sana".split(" ")
);
const EN = new Set(
  "the a an i you your my me he she we they is are was were be to of for in on at it this that with have has had what when how why can could will would should please pay paid work worked working not no and but or if do does did my our their want need help check sign signed contract salary boss overtime hours days month months week leave sick get got claim late company manager extra last legal fired notice resign know think said told".split(" ")
);

export function detectTalkLang(text: string, fallback: TalkLang): TalkLang {
  const cjk = (text.match(/[㐀-鿿]/g) ?? []).length;
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let ms = 0;
  let en = 0;
  for (const w of words) {
    if (MS.has(w)) ms++;
    else if (EN.has(w)) en++;
  }
  // About 1.5 Chinese characters make one "word".
  const scores: [TalkLang, number][] = [
    ["zh", cjk / 1.5],
    ["ms", ms],
    ["en", en],
  ];
  const best = Math.max(...scores.map((x) => x[1]));
  if (best === 0) return fallback;
  const top = scores.filter((x) => x[1] === best).map((x) => x[0]);
  return top.includes(fallback) ? fallback : top[0];
}
