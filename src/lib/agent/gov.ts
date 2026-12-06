// Everyday government questions outside work rights ("怎么报税", "how to apply STR", "passport hilang"),
// answered like a counter officer would: which agency, where to go, how to reach them.
// Offline and deliberately short: no amounts or dates that change often. Live ILMU answers more.

import type { FaqLang } from "./faq";

export interface GovAnswer {
  id: string;
  text: Record<FaqLang, string>;
}

interface GovTopic extends GovAnswer {
  match: RegExp;
}

const TOPICS: GovTopic[] = [
  {
    id: "scam",
    match: /(scam|scammer|penipuan|tertipu|kena tipu|macau scam|诈骗|詐騙|被骗|被騙|骗子|騙子)/i,
    text: {
      en: "If money was just transferred to a scammer, call the National Scam Response Centre at 997 as soon as possible, then call your bank and make a police report. The faster you call, the better the chance the money can be frozen.",
      ms: "Jika wang baru dipindahkan kepada penipu, hubungi Pusat Respons Scam Kebangsaan di talian 997 secepat mungkin, kemudian hubungi bank anda dan buat laporan polis. Lebih cepat anda telefon, lebih besar peluang wang itu dibekukan.",
      zh: "如果钱刚转给骗子，请尽快打 997 联系国家反诈骗中心（NSRC），再打给你的银行并报警。越快打电话，钱被冻结的机会越大。",
    },
  },
  {
    id: "emergency",
    match: /(emergency|kecemasan|ambulan|ambulance|bomba|fire brigade|紧急|緊急|救护车|救護車|火灾|火災)/i,
    text: {
      en: "For police, ambulance or fire emergencies, call 999 (or 112 from a mobile phone).",
      ms: "Untuk kecemasan polis, ambulans atau bomba, hubungi 999 (atau 112 dari telefon bimbit).",
      zh: "遇到需要警察、救护车或消防的紧急情况，请打 999（手机也可以打 112）。",
    },
  },
  {
    id: "str",
    match: /(\bSTR\b|sumbangan tunai rahmah|bantuan tunai|\bBSH\b|\bBR1M\b|现金援助|現金援助|rahmah)/i,
    text: {
      en: "Sumbangan Tunai Rahmah (STR) is handled by LHDN (HASiL). You can apply, update your details or check your status at bantuantunai.hasil.gov.my, or at any LHDN branch. Have your MyKad and your bank account details ready.",
      ms: "Sumbangan Tunai Rahmah (STR) diuruskan oleh LHDN (HASiL). Anda boleh memohon, mengemas kini maklumat atau semak status di bantuantunai.hasil.gov.my, atau di mana-mana cawangan LHDN. Sediakan MyKad dan maklumat akaun bank anda.",
      zh: "STR（Sumbangan Tunai Rahmah）由内陆税收局（LHDN / HASiL）负责。你可以在 bantuantunai.hasil.gov.my 申请、更新资料或查询状态，也可以去任何一间 LHDN 分行办理。请准备好 MyKad 和银行户口资料。",
    },
  },
  {
    id: "tax",
    match: /(income tax|cukai pendapatan|bayar cukai|isi cukai|e-?filing|\bLHDN\b|\bHASiL\b|MyTax|tax return|file (?:my )?tax|报税|報稅|所得税|所得稅|交税|交稅|税务局|稅務局)/i,
    text: {
      en: "Income tax is handled by LHDN (HASiL). You file online through e-Filing on MyTax (mytax.hasil.gov.my). If you only have employment income, the BE form is normally due by 30 April each year (e-Filing usually gets a little extra time). Whether you actually pay depends on your income after reliefs. Questions: HASiL Care Line 03-8911 1000.",
      ms: "Cukai pendapatan diuruskan oleh LHDN (HASiL). Anda isi secara dalam talian melalui e-Filing di MyTax (mytax.hasil.gov.my). Jika hanya ada pendapatan penggajian, borang BE biasanya perlu dihantar sebelum 30 April setiap tahun (e-Filing biasanya diberi sedikit masa tambahan). Sama ada anda perlu bayar bergantung pada pendapatan selepas pelepasan cukai. Soalan: HASiL Care Line 03-8911 1000.",
      zh: "所得税由内陆税收局（LHDN / HASiL）负责，可以在 MyTax（mytax.hasil.gov.my）用 e-Filing 网上报税。如果你只有受薪收入，BE 表格一般要在每年 4 月 30 日前提交（网上报税通常会多给一点时间）。最后要不要交税，要看扣除各种减免后的收入。有问题可以打 HASiL Care Line 03-8911 1000。",
    },
  },
  {
    id: "epf_withdraw",
    match: /((?:withdraw|keluarkan|pengeluaran|tarik|check|semak|baki|balance|statement|penyata)[^.?]{0,20}(?:EPF|KWSP)|(?:EPF|KWSP)[^.?]{0,20}(?:withdraw|keluarkan|pengeluaran|baki|balance|statement|penyata|i-?akaun)|i-?Akaun|(?:提|领|領|查)[^。？]{0,6}(?:公积金|公積金|EPF|KWSP)|(?:公积金|公積金|EPF|KWSP)[^。？]{0,6}(?:提|领|領|余额|餘額|户口))/i,
    text: {
      en: "You can check your EPF balance and statements in the KWSP i-Akaun app or at kwsp.gov.my. Withdrawals depend on the account and the reason (age, housing, education, health and others); the app shows which ones you qualify for and lets you apply. EPF contact centre: 03-8922 6000.",
      ms: "Anda boleh semak baki dan penyata KWSP dalam aplikasi KWSP i-Akaun atau di kwsp.gov.my. Pengeluaran bergantung pada akaun dan sebabnya (umur, perumahan, pendidikan, kesihatan dan lain-lain); aplikasi itu tunjukkan yang mana anda layak dan boleh terus memohon. Pusat panggilan KWSP: 03-8922 6000.",
      zh: "可以用 KWSP i-Akaun 应用程序或在 kwsp.gov.my 查公积金余额和结单。能不能提款要看户口和用途（年龄、买房、教育、医疗等），应用程序会显示你符合哪些提款，也可以直接申请。公积金客服：03-8922 6000。",
    },
  },
  {
    id: "socso_claim",
    match: /((?:claim|tuntut|tuntutan|apply|mohon|索赔|索賠|申请|申請)[^.?]{0,25}(?:SOCSO|PERKESO|EIS|SIP)|(?:SOCSO|PERKESO|EIS|SIP)[^.?]{0,25}(?:claim|tuntut|tuntutan|apply|mohon|索赔|索賠|申请|申請|accident|kemalangan|意外))/i,
    text: {
      en: "SOCSO (PERKESO) claims, for workplace or commuting accidents, illness or losing your job (EIS), are made through PERKESO at perkeso.gov.my or any PERKESO office. Report an accident to your employer quickly. PERKESO hotline: 1-300-22-8000.",
      ms: "Tuntutan PERKESO, untuk kemalangan semasa kerja atau dalam perjalanan, penyakit, atau hilang pekerjaan (SIP), dibuat melalui PERKESO di perkeso.gov.my atau mana-mana pejabat PERKESO. Laporkan kemalangan kepada majikan dengan segera. Talian PERKESO: 1-300-22-8000.",
      zh: "工作中或上下班途中发生意外、生病，或失业（EIS）要向社险（PERKESO）索赔，可以在 perkeso.gov.my 或任何一间 PERKESO 办事处办理。发生意外要尽快通知雇主。PERKESO 热线：1-300-22-8000。",
    },
  },
  {
    id: "foreign_worker_transfer",
    match: /((?:foreign worker|pekerja asing|migrant worker|外劳|外勞|外籍劳工|外籍勞工)[^.?]{0,30}(?:change|tukar|switch|transfer|pindah|换|換|转|轉)|(?:change|tukar|switch|transfer|pindah|换|換|转|轉)[^.?]{0,30}(?:foreign worker|pekerja asing|外劳|外勞))/i,
    text: {
      en: "A foreign worker usually can't switch employers on their own: the work permit is tied to the employer, and a transfer needs approval from the Labour Department (JTKSM) and Immigration. If you're being underpaid, your passport is kept or you're mistreated, you can still complain to JTKSM, and I can help you write it.",
      ms: "Pekerja asing biasanya tidak boleh menukar majikan sendiri: permit kerja terikat kepada majikan, dan pertukaran perlu kelulusan Jabatan Tenaga Kerja (JTKSM) dan Imigresen. Jika gaji tidak dibayar dengan betul, pasport disimpan atau anda dianiaya, anda masih boleh mengadu kepada JTKSM, dan saya boleh bantu tulis aduan.",
      zh: "外劳一般不能自己换雇主：工作准证是跟雇主绑在一起的，转换雇主要劳工局（JTKSM）和移民局批准。不过如果薪水没付够、护照被扣或被虐待，你仍然可以向劳工局投诉，我可以帮你写投诉信。",
    },
  },
  {
    id: "passport_ic",
    match: /(passport (?:renew|baru|expired|hilang|lost)|renew (?:my )?passport|(?:renew|buat|tukar|hilang|lost|replace)[^.?]{0,15}(?:MyKad|IC\b|kad pengenalan)|(?:MyKad|kad pengenalan)[^.?]{0,15}(?:hilang|rosak|lost|baru)|IC (?:hilang|rosak|lost)|(?:换|換|更新|补办|補辦|丢了|丟了|遗失|遺失)[^。？]{0,6}(?:护照|護照|身份证|身份證|IC)|(?:护照|護照|身份证|身份證|IC)[^。？]{0,6}(?:过期|過期|丢了|丟了|遗失|遺失|更新|补办|補辦))/i,
    text: {
      en: "Passports are handled by the Immigration Department (Imigresen, imi.gov.my); you can renew at an Immigration office or UTC, and online renewal is available for some applicants. A lost or damaged MyKad is replaced at the National Registration Department (JPN, jpn.gov.my) or a UTC. Bring your other ID documents.",
      ms: "Pasport diuruskan oleh Jabatan Imigresen (imi.gov.my); anda boleh memperbaharui di pejabat Imigresen atau UTC, dan pembaharuan dalam talian tersedia untuk sesetengah pemohon. MyKad yang hilang atau rosak diganti di Jabatan Pendaftaran Negara (JPN, jpn.gov.my) atau UTC. Bawa dokumen pengenalan lain.",
      zh: "护照由移民局（Imigresen，imi.gov.my）负责，可以去移民局办事处或 UTC 更新，部分申请人也可以网上更新。身份证（MyKad）遗失或损坏，要去国民登记局（JPN，jpn.gov.my）或 UTC 补办，记得带其他身份证明文件。",
    },
  },
  {
    id: "jpj",
    match: /(\bJPJ\b|road tax|cukai jalan|lesen memandu|driving licen[cs]e|MyJPJ|saman (?:JPJ|trafik)|traffic (?:summons|fine)|路税|路稅|驾照|駕照|驾驶执照|罚单|罰單)/i,
    text: {
      en: "Road tax, driving licences and JPJ summons are handled by the Road Transport Department (JPJ). You can check and renew most of them in the MyJPJ app or at jpj.gov.my; road tax can also be renewed at post offices and other appointed agents. Police traffic summons are checked on the PDRM / MyBayar portal.",
      ms: "Cukai jalan, lesen memandu dan saman JPJ diuruskan oleh Jabatan Pengangkutan Jalan (JPJ). Kebanyakannya boleh disemak dan diperbaharui dalam aplikasi MyJPJ atau di jpj.gov.my; cukai jalan juga boleh diperbaharui di pejabat pos dan ejen lantikan lain. Saman trafik polis disemak di portal PDRM / MyBayar.",
      zh: "路税、驾照和 JPJ 罚单由陆路交通局（JPJ）负责，大部分可以在 MyJPJ 应用程序或 jpj.gov.my 查询和更新；路税也可以在邮局等指定代理更新。警察开的交通罚单可以在 PDRM / MyBayar 网站查询。",
    },
  },
  {
    id: "ptptn",
    match: /(PTPTN|student loan|pinjaman pendidikan|助学贷款|助學貸款|学贷|學貸)/i,
    text: {
      en: "PTPTN loans (applying, checking your balance, repayment or deferment) are handled at ptptn.gov.my or in the myPTPTN app.",
      ms: "Pinjaman PTPTN (memohon, semak baki, bayaran balik atau penangguhan) diuruskan di ptptn.gov.my atau dalam aplikasi myPTPTN.",
      zh: "PTPTN 贷款（申请、查余额、还款或延迟还款）可以在 ptptn.gov.my 或 myPTPTN 应用程序办理。",
    },
  },
  {
    id: "consumer",
    match: /(consumer|pengguna|overcharg|caj berlebihan|harga (?:naik|mahal)|tipu harga|refund|KPDN|KPDNHEP|消费者|消費者|乱开价|亂開價|退款)/i,
    text: {
      en: "Complaints about shops, prices, refunds or products go to KPDN (Ministry of Domestic Trade and Cost of Living): use the Ez ADU KPDN app or call 1-800-886-800. Keep your receipt and photos.",
      ms: "Aduan tentang kedai, harga, bayaran balik atau produk boleh dibuat kepada KPDN: guna aplikasi Ez ADU KPDN atau hubungi 1-800-886-800. Simpan resit dan gambar.",
      zh: "商店、价格、退款或产品的投诉可以找贸消部（KPDN）：用 Ez ADU KPDN 应用程序或打 1-800-886-800。记得保留收据和照片。",
    },
  },
  {
    id: "weather",
    match: /(weather|cuaca|hujan|banjir|flood|天气|天氣|下雨|水灾|水災|淹水)/i,
    text: {
      en: "For the weather forecast and warnings, check the Malaysian Meteorological Department (MetMalaysia) at met.gov.my or the myCuaca app. For floods, follow official alerts and call 999 in an emergency.",
      ms: "Untuk ramalan cuaca dan amaran, semak Jabatan Meteorologi Malaysia (MetMalaysia) di met.gov.my atau aplikasi myCuaca. Untuk banjir, ikut amaran rasmi dan hubungi 999 jika kecemasan.",
      zh: "天气预报和警报可以看马来西亚气象局（MetMalaysia）的 met.gov.my 或 myCuaca 应用程序。遇到水灾请留意官方警报，紧急情况打 999。",
    },
  },
];

export function answerGov(text: string): GovAnswer | null {
  const t = text.trim();
  for (const topic of TOPICS) if (topic.match.test(t)) return { id: topic.id, text: topic.text };
  return null;
}
