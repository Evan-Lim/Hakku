// Quick answers to common work-rights questions ("Can they cut my pay for being late?",
// "Am I entitled to maternity leave?"), so "Ask Hakku anything" really answers questions
// instead of always starting a claim. Pure, offline, works on the static site.
// Every figure here is from the Employment Act 1955 (as amended 2022) or the Minimum Wages Order 2024.

import { STATUTORY_CONSTANTS_2026 as C } from "@/data/statutory-2026/rules";
import { MIN_HOURLY_WAGE_2026_RM } from "@/lib/engines/partTimeEngine";

export type FaqLang = "en" | "ms" | "zh";
export interface FaqAnswer {
  id: string;
  text: Record<FaqLang, string>;
  /** Contract finding ids this topic relates to (to point at the user's own contract). */
  findingIds?: string[];
}

const rm = (n: number) => "RM" + n.toLocaleString("en-MY", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

interface Topic extends FaqAnswer {
  match: RegExp;
  /** Extra words that must also appear (AND), when the topic words alone are too broad. */
  also?: RegExp;
  /** Answer even when it's said as a statement ("boss tahan passport saya"), not only as a question. */
  always?: boolean;
}

const TOPICS: Topic[] = [
  {
    id: "passport",
    always: true,
    match: /^(?!.*(?:renew|expired|hilang|lost|baharu|perbaharui|过期|過期|丢了|丟了|遗失|遺失|更新|补办|補辦|申请护照|申請護照)).*(passport|pasport|护照|護照|கடவுச்சீட்டு)/i,
    text: {
      en: "No. Your employer can't keep your passport, even if you agree. Holding someone else's passport is an offence under the Passports Act 1966 (s.12), and it can also be a sign of forced labour. Ask for it back in writing; if they refuse, report it to the Labour Department (JTKSM) or the police.",
      ms: "Tidak boleh. Majikan tidak boleh menyimpan pasport anda, walaupun anda bersetuju. Menyimpan pasport orang lain ialah kesalahan di bawah Akta Pasport 1966 (s.12), dan boleh menjadi tanda buruh paksa. Minta pasport anda secara bertulis; jika enggan, laporkan kepada Jabatan Tenaga Kerja (JTKSM) atau polis.",
      zh: "不可以。就算你同意，雇主也不能扣留你的护照。扣留别人的护照是违反《1966年护照法令》第12条的罪行，也可能是强迫劳动的迹象。请以书面要回护照；如果对方拒绝，可以向劳工局（JTKSM）或警方举报。",
    },
  },
  {
    id: "forced_resign",
    always: true,
    match: /(force[ds]? (?:me )?to (?:resign|quit|sign)|resignation letter|paksa (?:saya )?(?:letak jawatan|berhenti|sign|tandatangan)|surat (?:letak jawatan|perletakan)|逼我辞职|逼我離職|叫我自己辞职|要我签辞职信)/i,
    text: {
      en: "You don't have to sign a resignation letter you didn't choose to write. If your employer pushes you out (forcing you to resign, cutting your pay or making work unbearable so you leave), that can count as dismissal, and you can file an unfair dismissal claim with the Industrial Relations Department within 60 days. Keep messages and write down what was said and when.",
      ms: "Anda tidak perlu menandatangani surat letak jawatan yang bukan pilihan anda. Jika majikan memaksa anda keluar (memaksa letak jawatan, memotong gaji atau menyusahkan kerja supaya anda berhenti), ia boleh dikira sebagai pemecatan, dan anda boleh membuat tuntutan pembuangan kerja tidak adil di Jabatan Perhubungan Perusahaan dalam 60 hari. Simpan mesej dan catat apa yang dikatakan serta bila.",
      zh: "你不需要签一封不是你自愿写的辞职信。如果雇主逼你离开（逼你辞职、减薪或故意刁难让你做不下去），这可以算是被解雇，你可以在60天内向劳资关系局（JPPM）提出不公平解雇的投诉。请保存讯息，并记下对方说了什么、什么时候说的。",
    },
  },
  {
    id: "employee_status",
    match: /(employee or (?:a )?freelanc|freelanc\w* or (?:an )?employee|am i (?:an? )?(?:employee|freelancer|contractor)|pekerja atau freelanc|员工还是自由|算不算员工|是不是员工)/i,
    text: {
      en: "It depends on how you work, not what the contract calls you. If the company sets your hours, tells you how to do the job, gives you the tools or uniform, and you can't send someone else in your place, you're most likely an employee, with minimum wage, EPF, SOCSO, leave and overtime. If you choose your own hours, use your own tools and can take other clients, you're more likely a freelancer.",
      ms: "Ia bergantung pada cara anda bekerja, bukan apa yang ditulis dalam kontrak. Jika syarikat menetapkan waktu kerja, cara kerja, memberi peralatan atau pakaian seragam, dan anda tidak boleh menghantar orang lain menggantikan anda, anda kemungkinan besar pekerja, dengan gaji minimum, KWSP, PERKESO, cuti dan kerja lebih masa. Jika anda memilih waktu sendiri, guna peralatan sendiri dan boleh ambil klien lain, anda lebih kepada freelancer.",
      zh: "要看你实际怎么工作，而不是合约怎么称呼你。如果公司规定你的工作时间、怎么做事、提供工具或制服，而且你不能找别人代替你，你很可能是员工，享有最低工资、公积金、社险、假期和加班费。如果你自己决定时间、用自己的工具、可以接其他客户，就比较像自由职业者。",
    },
  },
  {
    id: "freelance_unpaid",
    match: /(small claims?|tuntutan kecil|小额索偿|client (?:not|hasn'?t|didn'?t|never) pa(?:y|id)|klien (?:tak|tidak|belum) bayar|客户(?:不|没)付|invoice (?:not|unpaid)|invois (?:tak|belum))/i,
    text: {
      en: "First send a written reminder with the invoice and a payment deadline (for example 7 days). If they still don't pay, you can file a claim at the Small Claims Court for amounts up to RM5,000 without a lawyer, at the Magistrates' Court near you or online through e-Filing. If the work came through a platform like Grab or Foodpanda, the Gig Workers Act 2025 also protects your payout. Tell me the amount and how long ago you finished the work, and I'll write the demand letter.",
      ms: "Mula-mula hantar peringatan bertulis bersama invois dan tarikh akhir bayaran (contohnya 7 hari). Jika masih tidak dibayar, anda boleh memfailkan tuntutan di Mahkamah Tuntutan Kecil untuk jumlah sehingga RM5,000 tanpa peguam, di Mahkamah Majistret berdekatan atau dalam talian melalui e-Filing. Jika kerja melalui platform seperti Grab atau Foodpanda, Akta Pekerja Gig 2025 juga melindungi bayaran anda. Beritahu jumlah dan bila kerja siap, saya akan tulis surat tuntutan.",
      zh: "先发一封书面提醒，附上发票并给付款期限（例如7天）。如果还是不付，金额在RM5,000以内的可以不请律师，到附近的推事庭小额索偿法庭或网上 e-Filing 提出索偿。如果是通过 Grab、Foodpanda 等平台接的工作，《2025年零工法令》也保护你的收入。告诉我金额和完成工作多久了，我帮你写催款信。",
    },
  },
  {
    id: "pay_method",
    match: /(payslip|pay slip|slip gaji|工资单|cash (?:salary|wages|pay)|pay(?:s|ing)? (?:me )?(?:in )?cash|gaji tunai|bayar tunai|现金(?:发|付)?(?:薪|工资)?)/i,
    also: /(no |tak ada|tiada|没有|不给|ok|legal|boleh|can|should|吗|\?)/i,
    text: {
      en: "Your salary should be paid into your bank account; paying in cash or cheque needs approval from the Labour Department (Employment Act s.25). You should also be able to see how your pay was worked out each month. If you only get cash with no payslip, keep your own record of the dates, amounts and hours, and take photos or messages as proof. It helps a lot if you ever need to claim.",
      ms: "Gaji anda patut dibayar ke dalam akaun bank; bayaran tunai atau cek memerlukan kelulusan Jabatan Tenaga Kerja (Akta Kerja s.25). Anda juga patut boleh melihat cara gaji dikira setiap bulan. Jika hanya dapat tunai tanpa slip gaji, simpan rekod sendiri tentang tarikh, jumlah dan jam kerja, serta gambar atau mesej sebagai bukti. Ia sangat membantu jika anda perlu membuat tuntutan.",
      zh: "薪水应该转进你的银行户口；用现金或支票付薪需要劳工局批准（《雇佣法》第25条）。你每个月也应该能看到薪水是怎么算的。如果只拿现金、没有工资单，请自己记录日期、金额和工时，并保留照片或讯息作证据，以后要索偿时会很有帮助。",
    },
  },
  {
    id: "dont_sign",
    match: /(don'?t sign|not sign|refuse to sign|tak (?:nak |mahu )?(?:sign|tandatangan)|tidak (?:mahu )?(?:menandatangani|tandatangan|sign)|不签|不簽|不想签|negotiate|berunding|nego|谈判|讨价还价)/i,
    text: {
      en: "You don't have to sign straight away. It's normal to ask HR to explain or change terms before signing, especially anything below the legal minimum, which the law overrides anyway. The company can withdraw the offer if you don't sign, but it can't make an illegal term valid just because you signed it. Ask for changes in writing (email or WhatsApp) so you have a record.",
      ms: "Anda tidak perlu menandatangani dengan segera. Biasa untuk meminta HR menerangkan atau mengubah terma sebelum menandatangani, terutamanya terma di bawah syarat minimum undang-undang, yang tetap terbatal oleh undang-undang. Syarikat boleh menarik balik tawaran jika anda tidak menandatangani, tetapi terma yang menyalahi undang-undang tidak menjadi sah hanya kerana anda menandatanganinya. Minta perubahan secara bertulis (e-mel atau WhatsApp) supaya ada rekod.",
      zh: "你不需要马上签。签约前请 HR 解释或修改条款是很正常的，特别是低于法定标准的条款（法律本来就会推翻这些条款）。如果你不签，公司可以收回录取，但违法的条款不会因为你签了就变成合法。请用书面方式（email 或 WhatsApp）要求修改，这样就有记录。",
    },
  },
  {
    id: "deduction",
    always: true,
    match: /(deduct|potong|扣|fine[sd]?\b|denda|罚|cut (?:my )?(?:pay|salary|wage)|கழி)/i,
    also: /(late|lewat|lambat|迟到|遲到|mistake|silap|salah|damage|rosak|弄坏|错|resign|berhenti|辞职|absent|ponteng|MC|uniform|fine|denda|罚|可以吗|可以|能不能|吗|嗎|boleh|can|allowed|legal|ok|slow|perlahan|lembap|生意不好)/i,
    findingIds: ["deduction"],
    text: {
      en: "Generally no. Under s.24 of the Employment Act, your employer can only deduct what the law allows: EPF, SOCSO, EIS, tax (PCB), salary advances, overpayments, or something you agreed to in writing that benefits you. Fines for being late, mistakes or damage are not on that list, and your employer also can't cut your agreed salary without your consent, even if business is slow. If it already happened, keep your payslips: I can work out the amount and write the complaint.",
      ms: "Secara umumnya tidak boleh. Di bawah s.24 Akta Kerja, majikan hanya boleh memotong apa yang dibenarkan undang-undang: KWSP, PERKESO, SIP, cukai (PCB), pendahuluan gaji, lebihan bayaran, atau perkara yang anda setuju secara bertulis untuk faedah anda. Denda kerana lewat, silap atau kerosakan tiada dalam senarai itu, dan majikan juga tidak boleh memotong gaji yang dipersetujui tanpa persetujuan anda, walaupun bisnes perlahan. Jika sudah berlaku, simpan slip gaji anda: saya boleh kira jumlahnya dan tulis aduan.",
      zh: "一般来说不可以。根据《雇佣法》第24条，雇主只能扣法律允许的项目：公积金（EPF）、社险（SOCSO）、EIS、所得税（PCB）、预支薪水、多付的钱，或你书面同意、而且对你有好处的项目。迟到、做错事、弄坏东西的罚款不在这个名单里；就算生意不好，雇主也不能未经你同意减你的薪水。如果已经被扣了，请保留工资单，我可以帮你算金额并写投诉。",
    },
  },
  {
    id: "pay_day",
    always: true,
    match: /(gaji[^.?]{0,20}(?:lambat|lewat)|(?:lambat|lewat)[^.?]{0,10}(?:bayar )?gaji|salary[^.?]{0,20}\blate\b|薪水[^。？]{0,6}(?:迟|遲)|(?:迟|遲)(?:发|發)|pay ?day|when (?:should|do|will) (?:i|we) (?:get|be) paid|salary (?:is )?late|late salary|gaji lewat|bila (?:dapat|masuk) gaji|几号发薪|几号出粮|迟发薪|迟出粮|薪水迟|சம்பளம் தாமத)/i,
    findingIds: ["pay_day"],
    text: {
      en: "Your salary must be paid no later than the 7th day after each wage period ends; for a monthly salary, by the 7th of the next month (Employment Act s.19). If it's later than that, it's a breach you can report to the Labour Department (JTKSM).",
      ms: "Gaji mesti dibayar tidak lewat daripada hari ke-7 selepas tamat setiap tempoh gaji; untuk gaji bulanan, sebelum 7 haribulan bulan berikutnya (Akta Kerja s.19). Jika lewat daripada itu, ia satu pelanggaran yang boleh dilaporkan kepada Jabatan Tenaga Kerja (JTKSM).",
      zh: "薪水必须在每个工资期结束后的第7天之前发；月薪的话，就是下个月7号之前（《雇佣法》第19条）。比这个迟就是违法，可以向劳工局（JTKSM）投诉。",
    },
  },
  {
    id: "report",
    match: /(report|complain|aduan|adu|lapor|投诉|投訴|举报|舉報|புகார்|JTKSM|JTK\b|labou?r (?:department|office)|jabatan tenaga kerja|劳工局|勞工局)/i,
    also: /(labour|labor|JTK|JTKSM|tenaga kerja|劳工|勞工|boss|employer|majikan|company|syarikat|老板|公司|how|where|contact|call|macam mana|bagaimana|mana|hubungi|怎么|哪里|在哪|联系|聯絡|电话|எப்படி)/i,
    text: {
      en: "For unpaid wages, overtime, leave or illegal deductions, you can file a complaint with the Labour Department (JTKSM) online through the Working for Workers portal, or at your nearest labour office. Bring your IC, payslips, contract or offer letter, and any proof like attendance records or chats. Tell me what happened and I'll calculate what you're owed and write the complaint letter for you.",
      ms: "Untuk gaji tidak dibayar, kerja lebih masa, cuti atau potongan haram, anda boleh membuat aduan kepada Jabatan Tenaga Kerja (JTKSM) secara dalam talian melalui portal Working for Workers, atau di pejabat tenaga kerja terdekat. Bawa IC, slip gaji, kontrak atau surat tawaran, dan bukti lain seperti rekod kehadiran atau mesej. Ceritakan apa yang berlaku, saya akan kira jumlah yang patut anda terima dan tulis surat aduan untuk anda.",
      zh: "如果是欠薪、加班费、假期或非法扣薪，可以在网上通过 Working for Workers 平台向劳工局（JTKSM）投诉，或者去最近的劳工局办公室。请带上身份证、工资单、合约或录取信，以及打卡记录、聊天记录等证据。告诉我发生了什么，我帮你算可以拿多少，并帮你写投诉信。",
    },
  },
  {
    id: "min_wage",
    match: /(minimum (?:hourly )?(?:wage|pay|rate)|min(?:imum)? (?:salary|hourly)|lowest (?:pay|wage|salary)|gaji (?:minimum|minima)|kadar minimum|gaji paling rendah|最低的?工资|最低的?工資|最低的?薪|最低的?时薪|最低的?時薪|最低的?人工|时薪最低|時薪最低|最低工錢|最少(?:要)?(?:给|付)?多少钱?(?:一个?小时|时薪)|குறைந்தபட்ச சம்பளம்)/i,
    findingIds: ["pay_min", "pay_hourly"],
    text: {
      en: `The minimum wage is ${rm(C.minimumWageRm)} a month (basic pay, not counting allowances or overtime), or ${rm(MIN_HOURLY_WAGE_2026_RM)} an hour for hourly workers. For daily pay it's RM65.38 (6-day week), RM78.46 (5-day) or RM98.08 (4-day). It has applied to all employers since 1 Aug 2025, for locals and foreign workers.`,
      ms: `Gaji minimum ialah ${rm(C.minimumWageRm)} sebulan (gaji pokok, tidak termasuk elaun atau kerja lebih masa), atau ${rm(MIN_HOURLY_WAGE_2026_RM)} sejam untuk pekerja yang dibayar ikut jam. Untuk bayaran harian: RM65.38 (6 hari seminggu), RM78.46 (5 hari) atau RM98.08 (4 hari). Ia terpakai kepada semua majikan sejak 1 Ogos 2025, untuk pekerja tempatan dan asing.`,
      zh: `最低工资是每月 ${rm(C.minimumWageRm)}（底薪，不包括津贴和加班费），按小时计算的是每小时 ${rm(MIN_HOURLY_WAGE_2026_RM)}。按日计算：一周做6天 RM65.38、5天 RM78.46、4天 RM98.08。从2025年8月1日起所有雇主都要遵守，本地和外劳都一样。`,
    },
  },
  {
    id: "overtime",
    match: /(overtime|\bOT\b|lebih masa|加班|கூடுதல் நேர)/i,
    findingIds: ["ot", "hours"],
    text: {
      en: `Overtime is work beyond your normal hours (max 8 a day or 45 a week). If your wage is up to ${rm(C.ea1955OtWageCeilingRm)} (or you're a manual worker or driver), OT must be paid at least 1.5× your hourly rate on a normal day, 2× on a rest day and 3× on a public holiday. A contract saying "salary includes OT" doesn't remove this. Tell me your basic salary and OT hours and I'll calculate it.`,
      ms: `Kerja lebih masa ialah kerja melebihi waktu biasa (maks 8 jam sehari atau 45 jam seminggu). Jika gaji anda sehingga ${rm(C.ea1955OtWageCeilingRm)} (atau anda pekerja manual atau pemandu), OT mesti dibayar sekurang-kurangnya 1.5× kadar sejam pada hari biasa, 2× pada hari rehat dan 3× pada cuti umum. Kontrak yang kata "gaji termasuk OT" tidak membatalkan hak ini. Beritahu gaji pokok dan jam OT anda, saya akan kira.`,
      zh: `加班是指超过正常工时的工作（每天最多8小时或每周45小时）。如果你的薪水不超过 ${rm(C.ea1955OtWageCeilingRm)}（或你是劳力工人、司机），加班费最少是：平日1.5倍时薪、休息日2倍、公共假期3倍。合约写“薪水已包含加班费”也不能取消这个权利。告诉我你的底薪和加班时数，我帮你算。`,
    },
  },
  {
    id: "annual_leave",
    match: /(annual leave|cuti tahunan|年假|வருடாந்திர விடுப்பு|how many (?:days )?leave|berapa (?:hari )?cuti)/i,
    findingIds: ["annual_leave"],
    text: {
      en: "Paid annual leave is at least 8 days a year if you've worked under 2 years, 12 days for 2 to 5 years, and 16 days after 5 years (Employment Act s.60E). You qualify after 12 months of continuous service; many employers give it pro-rated from day one.",
      ms: "Cuti tahunan berbayar sekurang-kurangnya 8 hari setahun jika bekerja kurang 2 tahun, 12 hari untuk 2 hingga 5 tahun, dan 16 hari selepas 5 tahun (Akta Kerja s.60E). Anda layak selepas 12 bulan perkhidmatan berterusan; ramai majikan memberi secara pro-rata dari hari pertama.",
      zh: "带薪年假最少：工作不到2年每年8天，2到5年12天，超过5年16天（《雇佣法》第60E条）。连续工作满12个月就有资格，很多公司从第一天起按比例给。",
    },
  },
  {
    id: "sick_leave",
    match: /(sick leave|\bMC\b|medical leave|cuti sakit|病假|hospitali[sz]|masuk wad|住院|மருத்துவ விடுப்பு)/i,
    findingIds: ["sick_leave"],
    text: {
      en: "Paid sick leave (with a doctor's certificate) is at least 14 days a year if you've worked under 2 years, 18 days for 2 to 5 years, and 22 days after 5 years. If you're hospitalised you get up to 60 days a year on top of that (Employment Act s.60F).",
      ms: "Cuti sakit berbayar (dengan sijil doktor) sekurang-kurangnya 14 hari setahun jika bekerja kurang 2 tahun, 18 hari untuk 2 hingga 5 tahun, dan 22 hari selepas 5 tahun. Jika dimasukkan ke hospital, anda dapat sehingga 60 hari setahun lagi (Akta Kerja s.60F).",
      zh: "有医生证明的带薪病假最少：工作不到2年每年14天，2到5年18天，超过5年22天。如果需要住院，另外每年最多60天住院假（《雇佣法》第60F条）。",
    },
  },
  {
    id: "maternity",
    match: /(maternity|pregnan|hamil|bersalin|mengandung|产假|怀孕|懷孕|生孩子|மகப்பேறு|கர்ப்ப)/i,
    text: {
      en: "You get 98 consecutive days of maternity leave. It's paid if you've worked for the employer at least 90 days in the 9 months before giving birth and have fewer than 5 living children. Your employer can't end your contract because you're pregnant or on maternity leave, except for misconduct, breach of contract or the business closing (Employment Act s.37 and s.41A).",
      ms: "Anda berhak 98 hari berturut-turut cuti bersalin. Ia berbayar jika anda bekerja dengan majikan sekurang-kurangnya 90 hari dalam 9 bulan sebelum bersalin dan mempunyai kurang daripada 5 anak yang masih hidup. Majikan tidak boleh menamatkan kontrak kerana anda hamil atau bercuti bersalin, kecuali atas salah laku, pelanggaran kontrak atau perniagaan ditutup (Akta Kerja s.37 dan s.41A).",
      zh: "你有连续98天的产假。如果你在生产前9个月内为雇主工作至少90天，而且现有孩子少于5个，产假是带薪的。雇主不能因为你怀孕或放产假而解雇你，除非是行为不当、违反合约或公司结业（《雇佣法》第37条和第41A条）。",
    },
  },
  {
    id: "paternity",
    match: /(paternity|cuti isteri bersalin|cuti paterniti|陪产假|陪產假|wife (?:gave|is giving) birth|isteri bersalin|老婆生)/i,
    text: {
      en: "Married fathers get 7 consecutive days of paid paternity leave per birth, for up to 5 births. You need to have worked for the employer at least 12 months and tell them at least 30 days before the due date, or as early as possible (Employment Act s.60FA).",
      ms: "Bapa yang berkahwin berhak 7 hari berturut-turut cuti paterniti berbayar bagi setiap kelahiran, sehingga 5 kelahiran. Anda perlu bekerja dengan majikan sekurang-kurangnya 12 bulan dan memaklumkan sekurang-kurangnya 30 hari sebelum tarikh jangka bersalin, atau secepat mungkin (Akta Kerja s.60FA).",
      zh: "已婚父亲每次生产有连续7天带薪陪产假，最多5次。你需要为雇主工作至少12个月，并在预产期前至少30天（或尽早）通知雇主（《雇佣法》第60FA条）。",
    },
  },
  {
    id: "hours",
    match: /(working hours|work(?:ing)? hours|max(?:imum)? (?:working )?hours|一天最多|每天最多|最多(?:可以|能)?(?:工作|做)|几个钟|幾個鐘|jam maksimum|maksimum jam|how (?:many|long) hours|waktu kerja|jam kerja|berapa jam|工作时间|工时|几个小时|வேலை நேரம்|\d+\s*(?:hours?|hrs?|jam)\s*(?:a|per|each|every|se)?\s*(?:day|hari)|\d+\s*(?:days?|hari)\s*(?:a|per|se)?\s*(?:week|minggu)|一天(?:做|工作)?\s*\d+\s*个?小时|每天(?:做|工作)?\s*\d+\s*个?小时|(?:一|每)周(?:做|工作)?\s*\d+\s*天|没有休息日|no rest day|tiada hari rehat)/i,
    findingIds: ["hours", "rest_day"],
    text: {
      en: "Normal hours can't be more than 8 a day or 45 a week, and you must get at least 30 minutes' break after 5 hours of work and one rest day a week. Anything beyond your normal hours is overtime and must be paid (Employment Act s.59 and s.60A).",
      ms: "Waktu kerja biasa tidak boleh melebihi 8 jam sehari atau 45 jam seminggu, dan anda mesti dapat rehat sekurang-kurangnya 30 minit selepas 5 jam bekerja serta satu hari rehat seminggu. Kerja melebihi waktu biasa ialah kerja lebih masa dan mesti dibayar (Akta Kerja s.59 dan s.60A).",
      zh: "正常工时每天不能超过8小时、每周不能超过45小时；连续工作5小时后至少要有30分钟休息，每周要有1天休息日。超过正常工时就是加班，必须付加班费（《雇佣法》第59条和第60A条）。",
    },
  },
  {
    id: "notice",
    match: /(resign|quit|notice period|letak jawatan|berhenti kerja|notis|辞职|辭職|辞工|辭工|通知期|提前多久|离职|離職|ராஜினாமா)/i,
    findingIds: ["notice"],
    text: {
      en: "You can resign by giving the notice written in your contract, and it must be the same length for you and the company. If the contract says nothing, the minimum is 4 weeks if you've worked under 2 years, 6 weeks for 2 to 5 years, and 8 weeks after 5 years. Either side can pay salary instead of notice (Employment Act s.12 and s.13).",
      ms: "Anda boleh meletak jawatan dengan memberi notis seperti dalam kontrak, dan tempohnya mesti sama untuk anda dan syarikat. Jika kontrak tidak menyatakan, minimumnya 4 minggu jika bekerja kurang 2 tahun, 6 minggu untuk 2 hingga 5 tahun, dan 8 minggu selepas 5 tahun. Kedua-dua pihak boleh membayar gaji sebagai ganti notis (Akta Kerja s.12 dan s.13).",
      zh: "辞职时按合约写的通知期通知就可以，而且你和公司的通知期必须一样长。如果合约没写，最少是：工作不到2年4个星期，2到5年6个星期，超过5年8个星期。双方都可以用薪水代替通知期（《雇佣法》第12和13条）。",
    },
  },
  {
    id: "probation",
    match: /(probation|percubaan|试用期|試用期|தகுதிகாண்)/i,
    findingIds: ["probation"],
    text: {
      en: "The law doesn't set a fixed probation length, but 3 to 6 months is normal. During probation you're still an employee: you get at least the minimum wage, EPF, SOCSO, leave and overtime like everyone else. If they end your job during probation, they still need a fair reason and the notice in your contract.",
      ms: "Undang-undang tidak menetapkan tempoh percubaan, tetapi 3 hingga 6 bulan adalah biasa. Semasa percubaan anda tetap pekerja: anda berhak sekurang-kurangnya gaji minimum, KWSP, PERKESO, cuti dan kerja lebih masa seperti orang lain. Jika kerja anda ditamatkan semasa percubaan, majikan masih perlukan sebab yang adil dan notis seperti dalam kontrak.",
      zh: "法律没有规定试用期多长，但一般是3到6个月。试用期间你仍然是员工：一样有最低工资、公积金、社险、假期和加班费。如果在试用期被解雇，公司也需要合理的理由，并按合约给通知期。",
    },
  },
  {
    id: "fired",
    match: /(fire[ds]? me|can (?:they|my boss|the company) (?:fire|sack|terminate|dismiss)|sacked|terminate|dismiss|pecat|buang kerja|diberhentikan|炒我|炒鱿鱼|解雇|辞退|வேலை நீக்க)/i,
    text: {
      en: "An employer needs a valid reason to end your job (for example misconduct after a proper inquiry, poor performance after warnings, or redundancy) and must give notice or pay instead of notice. If you've worked 12 months or more and are let go for reasons other than misconduct, you're also owed termination benefits. If you think it was unfair, you can file a claim at the Industrial Relations Department within 60 days. Tell me your salary and years of service and I'll work out what you're owed.",
      ms: "Majikan perlukan sebab yang sah untuk menamatkan kerja anda (contohnya salah laku selepas siasatan dalaman, prestasi lemah selepas amaran, atau lebihan pekerja) dan mesti memberi notis atau bayaran ganti notis. Jika anda bekerja 12 bulan atau lebih dan diberhentikan bukan kerana salah laku, anda juga berhak faedah penamatan. Jika anda rasa ia tidak adil, anda boleh membuat tuntutan di Jabatan Perhubungan Perusahaan dalam 60 hari. Beritahu gaji dan tempoh perkhidmatan anda, saya akan kira.",
      zh: "雇主要有正当理由才可以解雇你（例如经过内部调查证实行为不当、警告后表现仍然不好、或裁员），而且必须给通知期或用薪水代替。如果你工作满12个月、而且不是因为行为不当被解雇，还可以拿解雇赔偿。如果觉得不公平，可以在60天内向劳资关系局（JPPM）投诉。告诉我你的薪水和工作年数，我帮你算可以拿多少。",
    },
  },
  {
    id: "epf_socso",
    match: /(\bEPF\b|KWSP|SOCSO|PERKESO|\bEIS\b|\bSIP\b|公积金|社险|社險)/i,
    findingIds: ["epf_socso"],
    text: {
      en: "Your employer must register you and pay EPF (employer 13% if you earn RM5,000 or less, 12% above that; you pay 11%) and SOCSO plus EIS every month. Check your payslip and your KWSP i-Akaun: if money is deducted from your pay but not showing in your account, report it to KWSP or PERKESO.",
      ms: "Majikan mesti mendaftarkan anda dan mencarum KWSP (majikan 13% jika gaji RM5,000 ke bawah, 12% jika lebih; anda 11%) serta PERKESO dan SIP setiap bulan. Semak slip gaji dan i-Akaun KWSP anda: jika wang dipotong daripada gaji tetapi tidak masuk ke akaun, laporkan kepada KWSP atau PERKESO.",
      zh: "雇主必须帮你登记，并每个月缴公积金（薪水 RM5,000 或以下雇主缴13%，以上缴12%；你缴11%）以及社险（SOCSO）和就业保险（EIS）。请检查工资单和 KWSP i-Akaun：如果薪水被扣了但户口里没有，可以向公积金局或社险机构举报。",
    },
  },
  {
    id: "public_holiday",
    match: /(public holiday|cuti umum|公共假期|公假|பொது விடுமுறை|hari raya|deepavali|chinese new year|\bCNY\b|christmas|krismas|merdeka|national day|hari kebangsaan|labour day|hari pekerja|新年|过年|开斋节|屠妖节|圣诞)/i,
    text: {
      en: "You get at least 11 paid public holidays a year, 5 of which are fixed: National Day, the King's Birthday, Malaysia Day, Labour Day, and Hari Raya Aidilfitri, Chinese New Year or Deepavali depending on your state. If you work on a public holiday, you're paid an extra 2 days' wages for normal hours, and 3× your hourly rate for overtime (Employment Act s.60D).",
      ms: "Anda berhak sekurang-kurangnya 11 hari cuti umum berbayar setahun, 5 daripadanya wajib: Hari Kebangsaan, Hari Keputeraan Agong, Hari Malaysia, Hari Pekerja, dan hari perayaan negeri. Jika bekerja pada cuti umum, anda dibayar tambahan 2 hari gaji untuk waktu biasa, dan 3× kadar sejam untuk kerja lebih masa (Akta Kerja s.60D).",
      zh: "每年最少有11天带薪公共假期，其中5天是固定的：国庆日、最高元首诞辰、马来西亚日、劳动节，以及你所在州的节日。公共假期上班，正常工时可以多拿2天薪水，加班就是3倍时薪（《雇佣法》第60D条）。",
    },
  },
  {
    id: "non_compete",
    match: /(non[- ]?compete|competitor|pesaing|竞争对手|競爭對手|不能去别家|tak boleh kerja (?:dengan|di) )/i,
    findingIds: ["non_compete"],
    text: {
      en: "In Malaysia, a clause stopping you from working in your trade after you leave is generally void under s.28 of the Contracts Act 1950. The company can still stop you from taking its confidential information or clients' data.",
      ms: "Di Malaysia, klausa yang menghalang anda bekerja dalam bidang yang sama selepas berhenti secara umumnya tidak sah di bawah s.28 Akta Kontrak 1950. Syarikat masih boleh melarang anda mengambil maklumat sulit atau data pelanggannya.",
      zh: "在马来西亚，限制你离职后不能在同行工作的条款，根据《1950年合约法》第28条一般是无效的。不过公司仍然可以禁止你带走机密资料或客户资料。",
    },
  },
];

const QUESTION = /(\?|？|吗|嗎|呢$|可不可以|可以不|能不能|会不会|有没有|有沒有|几天|几个|幾個|几号|几点|多少|多久|多长|怎么|怎麼|怎样|怎樣|如何|什么|什麼|哪里|哪裡|哪些|哪个|哪個|在哪|为什么|為什麼|是不是|要不要|\bwhere\b|\bwhy\b|\bwho\b|\bhow much\b|\bhow many\b|\bmana\b|\bkenapa\b|\bsiapa\b|\bperlu\b|\bwajib\b|\bcan\b|\bcould\b|\bis it\b|\bam i\b|\bdo i\b|\bdoes\b|\bshould\b|\bhow\b|\bwhat\b|\bwhen\b|\bwhich\b|\ballowed\b|\blegal\b|\bentitled\b|\bboleh\b|\bke\b\s*$|\bkah\b|\bberapa\b|\bbila\b|\bapa\b|\bbagaimana\b|\bmacam mana\b|\bpatut\b|\bberhak\b|என்ன|எப்படி|எத்தனை|முடியுமா)/i;
/** A story of something that already happened (with amounts), which is a claim to calculate. */
const CLAIM =
  /(hasn'?t paid|haven'?t paid|has not paid|have not paid|not been paid|wasn'?t paid|belum dapat gaji|tak dapat gaji|没发薪|没出粮|还没发|didn'?t pay|did not pay|not paid|unpaid|never paid|tak bayar|x bayar|tidak dibayar|belum (?:di)?bayar|tak dibayar|拖欠|没给|沒給|没付|未付|欠我|kena pecat|dipecat|diberhentikan|got (?:fired|sacked|terminated)|was (?:fired|sacked|terminated)|被炒|被辞退|被解雇|digantung|suspended|invois|invoice|deducted|dipotong|kena potong|扣了|被扣)/i;

/** A story of something that already happened and needs a calculation. */
export function looksLikeClaim(text: string): boolean {
  if (!CLAIM.test(text)) return false;
  return !isHypothetical(text);
}

/** "Can they fire me during probation?" asks about a rule; "I was fired yesterday" tells what happened. */
const HAPPENED = /(了|已经|已經|昨天|今天|上个?月|上週|上周|我被|I (?:was|got|have been|been)|(?:they|he|she|boss|company) (?:has|have|already)|yesterday|last (?:week|month)|saya (?:dah|telah|sudah|kena)|dah kena|semalam|bulan lepas|RM\s?\d)/i;
const HYPOTHETICAL = /(可以|可不可以|能不能|会不会|會不會|算不算|合法|是不是|\bcan\b|\bcould\b|\bis it\b|\ballowed\b|\blegal\b|\bif\b|\bboleh\b|\bbolehkah\b|\bkalau\b|\bjika\b|\bsah\b|如果|要是)/i;
function isHypothetical(text: string): boolean {
  return isQuestion(text) && HYPOTHETICAL.test(text) && !HAPPENED.test(text);
}

export function isQuestion(text: string): boolean {
  return QUESTION.test(text.trim());
}

/** A ready answer when the message is a general question about a topic Hakku knows. */
export function answerFaq(text: string): FaqAnswer | null {
  const t = text.trim();
  if (!t || looksLikeClaim(t)) return null;
  const asked = isQuestion(t) || justAsking(t);
  for (const topic of TOPICS) {
    if (!asked && !topic.always) continue;
    if (topic.match.test(t) && (!topic.also || topic.also.test(t))) return { id: topic.id, text: topic.text, findingIds: topic.findingIds };
  }
  return null;
}

/** Greetings, thanks and goodbyes: answer kindly instead of starting a case. */
export function smallTalk(text: string): Record<FaqLang, string> | null {
  const t = text.trim().toLowerCase().replace(/[!.。！~]+$/g, "");
  if (/^(ok(ay)?\s*)?(thanks?|thank you|thx|tq|ty|terima kasih|tqvm|谢谢|謝謝|多谢|多謝|感谢|நன்றி)(\s*(so much|ya|banyak|you|啦|哦|你))*$/i.test(t) || /^(ok(ay)?|okok|baik|alright|noted|got it|faham|好的?|好啦|明白|知道了)(\s*(ok|noted|thanks?|tq|terima kasih|谢谢|lah|la|ya))*$/i.test(t)) {
    return {
      en: "You're welcome. If anything else comes up at work, just ask me.",
      ms: "Sama-sama. Jika ada apa-apa lagi tentang kerja, tanya sahaja saya.",
      zh: "不客气。工作上有其他问题，随时问我。",
    };
  }
  if (/^(hi|hello|hey|helo|hai|halo|assalamualaikum|salam|你好|您好|哈喽|嗨|வணக்கம்)\b/i.test(t) && t.length < 25) {
    return {
      en: "Hi! What's happening at work? You can ask me a question, check a contract before you sign, or tell me if you weren't paid properly.",
      ms: "Hai! Apa yang berlaku di tempat kerja? Anda boleh tanya soalan, semak kontrak sebelum tandatangan, atau beritahu jika gaji tidak dibayar dengan betul.",
      zh: "你好！工作上发生了什么事？你可以问我问题、签约前让我检查合约，或告诉我薪水哪里没付对。",
    };
  }
  if (/(what can you do|what do you do|how can you help|who are you|what are you|apa (?:awak|kamu|anda) boleh (?:buat|bantu|tolong)|awak (?:ni )?siapa|你(?:可以|能)?(?:帮|幫)(?:我)?(?:做)?什么|你(?:会|會|能)做什么|你是谁|你是誰|你是做什么的)/i.test(t)) {
    return {
      en: "I'm Hakku, like a staff member at a labour help desk. I can: answer questions about pay, minimum wage, overtime, leave, EPF/SOCSO and your rights at work; check a contract before you sign; work out how much you're owed; and write the complaint to HR or the Labour Department (JTKSM). I can also point you to the right government office for other things. Just ask in BM, English or 中文.",
      ms: "Saya Hakku, macam pegawai di kaunter bantuan buruh. Saya boleh: jawab soalan tentang gaji, gaji minimum, kerja lebih masa, cuti, KWSP/PERKESO dan hak anda di tempat kerja; semak kontrak sebelum tandatangan; kira berapa yang patut anda dapat; dan tulis aduan kepada HR atau Jabatan Tenaga Kerja (JTKSM). Saya juga boleh tunjukkan pejabat kerajaan yang betul untuk hal lain. Tanya sahaja dalam BM, English atau 中文.",
      zh: "我是 Hakku，就像劳工服务柜台的职员。我可以：回答薪水、最低工资、加班、假期、公积金/社险和工作权益的问题；签约前帮你检查合约；算出你应该拿多少钱；帮你写投诉信给 HR 或劳工局（JTKSM）。其他生活上的事，我也可以告诉你该找哪个政府部门。用中文、BM 或 English 问我都可以。",
    };
  }
  if (/^(bye|goodbye|see you|jumpa lagi|selamat tinggal|拜拜|再见|再見)\b/i.test(t)) {
    return { en: "Take care! Come back any time.", ms: "Jaga diri! Datang lagi bila-bila masa.", zh: "保重！有需要随时回来。" };
  }
  return null;
}

/** "I just want to know…" — the user isn't opening a case, they only want an answer. */
const JUST_ASKING = /(只是想(?:知道|问|問|了解)|只想(?:知道|问|問)|单纯(?:想)?(?:问|知道)|單純(?:想)?(?:問|知道)|随便问问|隨便問問|就问问|just (?:want(?:ed)?|wanna|trying) to (?:know|ask)|only want(?:ed)? to (?:know|ask)|just asking|just curious|saja (?:nak|mahu|ingin) (?:tahu|tanya)|cuma (?:nak|mahu|ingin) (?:tahu|tanya)|nak tahu je|tanya je)/i;
export function justAsking(text: string): boolean {
  return JUST_ASKING.test(text);
}

/**
 * A general question to answer directly (not a case to calculate): "最低时薪是多少", "Can they fire
 * me during probation?", "怎么报税". Questions with amounts or a story of what happened are cases.
 */
export function isGeneralQuestion(text: string): boolean {
  const t = text.trim().replace(DONT_KNOW_LEAD, "").trim();
  if (!t || !isQuestion(t) || looksLikeClaim(t)) return false;
  return !/RM\s?\d|\d{3,}/i.test(t) && !/\d+\s*(?:hours?|hrs?|jam|个?小时|小時|days?|hari|天)(?![a-z])/i.test(t);
}
const DONT_KNOW_LEAD = /^(?:i\s*)?(?:don'?t know|dunno|not sure|no idea|tak tahu|tidak tahu|tak pasti|我不知道|不知道|不清楚)[,，.。!！ ]*(?:but|tapi|但是?|可是)?\s*/i;

/** "你听不懂", "不是这个", "that's not what I meant", "bukan itu": Hakku got it wrong. */
const MISUNDERSTOOD = /(听不懂|聽不懂|不听懂|不聽懂|听不明白|聽不明白|不明白我|不懂我|搞错|搞錯|误会|誤會|不是这个|不是這個|不是那个|不是那個|不是啦|不是我要|我不是(?:问|問|说|說|讲|講)|我讲的是|我講的是|我说的是|我說的是|我问的是|我問的是|你理解错|你理解錯|答非所问|答非所問|you (?:don'?t|do not|didn'?t) (?:understand|get it|get me)|not what i (?:said|meant|asked|mean)|that'?s not (?:it|what)|you misunderstood|i (?:said|meant|asked about)\b|wrong answer|tak faham|tidak faham|salah faham|bukan (?:itu|ini|macam tu|tu)\b|saya (?:cakap|tanya|maksudkan) (?:pasal|tentang)|bukan pasal)/i;
export function misunderstood(text: string): boolean {
  return MISUNDERSTOOD.test(text);
}

/** Leftover words after the complaint ("其实我讲face mask这个program"): is there something to answer? */
export function hasContentBeyond(text: string): boolean {
  const rest = text.replace(new RegExp(MISUNDERSTOOD.source, "gi"), " ").replace(/(你|我|为什么|為什麼|怎么|怎麼|是|啊|吗|嗎|呢|吧|的|了|why|you|me|i|kenapa|awak|saya|[?？!！,，.。\s])+/gi, "");
  return rest.length >= 3;
}

/** A reply to "how many hours?" that is clearly about something else (no number, no amount words). */
export function offTopicForNumber(text: string): boolean {
  if (/\d|[一二三四五六七八九十两兩半]/.test(text)) return false;
  if (/(很多|好多|一些|几|幾|多少|不少|少|lot|lots|many|some|few|banyak|sikit|sedikit|beberapa|hours?|hrs?|jam|小时|小時|钟头|鐘頭|RM|ringgit|块|塊|令吉|day|hari|天|month|bulan|月|week|minggu|周|星期|tak tahu|不知道|don'?t know|not sure)/i.test(text)) return false;
  return text.replace(/[\s?？!！,，.。]/g, "").length >= 4;
}
