#!/usr/bin/env python3
"""Apply the 28 Nov QA fixes (Steve's review) to the Hakku v5 design source (Main.dc.html)."""
import sys

path = sys.argv[1]
s = open(path, encoding="utf-8").read()


def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        raise SystemExit(f"expected {count} match(es), found {n}: {old[:90]!r}")
    s = s.replace(old, new)


def cut(start, end_marker):
    """Return the exact text from `start` up to and including the first `end_marker` after it."""
    i = s.index(start)
    j = s.index(end_marker, i) + len(end_marker)
    return s[i:j]


# ---------------------------------------------------------------- Kumar (rider)
# Confirmed payout first; the suspension payment is only possible until the inquiry ends.
rep("const R = { firstName: 'Kumar', amount: 1685,", "const R = { firstName: 'Kumar', amount: 640,")
rep("resultLabel: T('KilatGo may owe you', 'KilatGo mungkin berhutang dengan anda'), resultSub: T('19 days suspended · payout 4 days late', 'Digantung 19 hari · bayaran lewat 4 hari'),",
    "resultLabel: T('KilatGo owes you now', 'KilatGo berhutang dengan anda sekarang'), resultSub: T('Payout 4 days late · suspension money not counted', 'Bayaran lewat 4 hari · wang penggantungan tidak dikira'), "
    "possibleNote: T('Possible later: up to RM1,045.00 for the 19-day suspension, only if the inquiry finds no grounds. It is not added to the total.', 'Mungkin kemudian: sehingga RM1,045.00 untuk penggantungan 19 hari, hanya jika siasatan tidak menemui alasan. Jumlah ini tidak dicampur.'),")
old_items = cut("items: [['p', T('KilatGo may owe you a suspension allowance'", "T('PERKESO self-employment scheme', 'Skim PERKESO bekerja sendiri')]],")
susp_item = "['p', T('You may also get a suspension payment', 'Anda mungkin juga layak mendapat bayaran penggantungan'), 'RM1,045.00', T('Your account has been suspended for 19 days. KilatGo should finish its inquiry within 14 days. If it finds no grounds to deactivate you, it must restore your account and pay you half of your average daily earnings for the suspension. Until then this is only possible, so it is not in your total.', 'Akaun anda telah digantung selama 19 hari. KilatGo sepatutnya menyelesaikan siasatan dalam 14 hari. Jika tiada alasan untuk menyahaktifkan akaun anda, KilatGo mesti memulihkan akaun dan membayar separuh daripada purata pendapatan harian anda bagi tempoh penggantungan. Sehingga itu ia hanya berkemungkinan, jadi ia tidak dikira dalam jumlah anda.'), T('Gig Workers Act 2025 (Act 872), section 14', 'Akta Pekerja Gig 2025 (Akta 872), seksyen 14')]"
payout_item = "['v', T('Your RM640.00 payout is 4 days late', 'Bayaran RM640.00 anda lewat 4 hari'), '+RM640.00', T('You finished this work 11 days ago and have not been paid. When your agreement sets no other date, the law says you must be paid within 7 days.', 'Anda menyiapkan kerja ini 11 hari lalu dan belum dibayar. Jika perjanjian anda tidak menetapkan tarikh lain, undang-undang menetapkan anda mesti dibayar dalam tempoh 7 hari.'), T('Gig Workers Act 2025 (Act 872), section 11', 'Akta Pekerja Gig 2025 (Akta 872), seksyen 11')]"
assert "['ok', T('Your PERKESO deduction is correct'" in old_items
ok_item = old_items[old_items.index("['ok', T('Your PERKESO deduction is correct'"):-2]
rep(old_items, "items: [" + payout_item + ",\n" + susp_item + ",\n" + ok_item + "],")

old_det = cut("details: [{ steps: [T('Your account was suspended on 8 November", "laws: ['GIGW'] }],")
d_payout = old_det[old_det.index("{ steps: [T('You completed this work 11 days ago."):old_det.index("laws: ['GIG'] },\n{ steps: [T('Your earnings for November") + len("laws: ['GIG'] }")]
d_ok = old_det[old_det.index("{ steps: [T('Your earnings for November"):-2]
d_susp = ("{ steps: [T('Your account was suspended on 8 November, which is 19 days ago.', 'Akaun anda digantung pada 8 November, iaitu 19 hari lalu.'), "
          "T('The law gives KilatGo 14 days to finish its inquiry, so ask for the outcome in writing.', 'Undang-undang memberi KilatGo 14 hari untuk menyelesaikan siasatan, jadi minta keputusannya secara bertulis.'), "
          "T('Your average daily earnings were RM110.00, so half of that is RM55.00 a day.', 'Purata pendapatan harian anda ialah RM110.00, jadi separuh daripadanya ialah RM55.00 sehari.'), "
          "T('For 19 days that would be RM1,045.00, but only if the inquiry finds no grounds. Until then we keep it separate from the RM640.00.', 'Bagi 19 hari jumlahnya RM1,045.00, tetapi hanya jika siasatan tidak menemui alasan. Sehingga itu kami asingkan daripada RM640.00.')], "
          "confirm: T('This is possible, not confirmed. It depends on the outcome of the inquiry and on your earnings records.', 'Ini berkemungkinan, belum disahkan. Ia bergantung pada keputusan siasatan dan rekod pendapatan anda.'), snip: 2, laws: ['GIG'] }")
rep(old_det, "details: [" + d_payout + ",\n" + d_susp + ",\n" + d_ok + "],")

old_dr = cut("drafts: { friendly: T(\"Hi KilatGo team,", "Kumar a/l Subramaniam\" },")
rep(old_dr, 'drafts: { friendly: T("Hi KilatGo team,\\n\\nMy RM640.00 payout for work I finished 11 days ago has not been paid yet. Could you tell me when it will be settled?\\n\\nSeparately, my rider account has been suspended since 8 November. Could you update me on the inquiry and when I will get a decision?\\n\\nThank you!\\n\\nKumar", "Hai pasukan KilatGo,\\n\\nBayaran RM640.00 untuk kerja yang saya siapkan 11 hari lalu masih belum dibayar. Boleh maklumkan bila ia akan dijelaskan?\\n\\nSecara berasingan, akaun rider saya digantung sejak 8 November. Boleh beri maklumat terkini tentang siasatan dan bila keputusan akan dibuat?\\n\\nTerima kasih!\\n\\nKumar"),\n'
    'firm: T("Dear KilatGo team,\\n\\nThe RM640.00 for work I completed 11 days ago is still unpaid. With no other date in my agreement, it was due within 7 days under the Gig Workers Act 2025 (Act 872). Please pay it and confirm the date.\\n\\nSeparately, my account has been suspended since 8 November, beyond the 14-day inquiry period. Please give me the outcome and its grounds in writing. If there are no grounds, please restore my account and send the earnings calculation for the suspension period.\\n\\nPlease give me a reference for both matters.\\n\\nKumar a/l Subramaniam", "Pasukan KilatGo,\\n\\nBayaran RM640.00 bagi kerja yang saya siapkan 11 hari lalu masih belum dibayar. Oleh kerana perjanjian saya tidak menetapkan tarikh lain, ia sepatutnya dibayar dalam 7 hari di bawah Akta Pekerja Gig 2025 (Akta 872). Sila bayar dan sahkan tarikhnya.\\n\\nSecara berasingan, akaun saya digantung sejak 8 November, melebihi tempoh siasatan 14 hari. Sila berikan keputusan dan alasannya secara bertulis. Jika tiada alasan, sila pulihkan akaun saya dan berikan pengiraan pendapatan bagi tempoh penggantungan.\\n\\nSila berikan nombor rujukan bagi kedua-dua perkara.\\n\\nKumar a/l Subramaniam"),\n'
    'formal: "Kepada: KilatGo Delivery Sdn Bhd\\n\\nPerkara: Bayaran Tertunggak dan Permohonan Keputusan Bertulis (Akta 872)\\n\\nDengan hormatnya saya merujuk perkara di atas. Bayaran RM640.00 bagi kerja yang telah saya siapkan 11 hari lalu masih belum dijelaskan. Mohon pihak tuan/puan menyemak rekod dan memaklumkan tarikh pembayaran.\\n\\nAkaun saya turut digantung sejak 8 November 2026. Saya memohon status siasatan dan keputusan bertulis berserta alasan. Sekiranya tiada alasan untuk menyahaktifkan akaun saya, mohon akses dipulihkan dan pengiraan bayaran bagi tempoh penggantungan diberikan.\\n\\nMohon nombor rujukan untuk tindakan susulan.\\n\\nSekian, terima kasih.\\n\\nKumar a/l Subramaniam" },')
rep("summary: { en: 'KilatGo may owe you RM1,685. That is RM1,045 for 19 days of suspension, and RM640 for a payout that is 4 days late.', ms: 'KilatGo mungkin berhutang RM1,685 dengan anda: RM1,045 untuk penggantungan 19 hari, dan RM640 bayaran yang lewat 4 hari.', zh: 'KilatGo可能欠你1685令吉：包括停号19天的1045令吉，以及迟了4天的640令吉收入。', yue: 'KilatGo可能欠你1685令吉：停咗你19日嘅1045令吉，同埋遲咗4日嘅640令吉收入。' },",
    "summary: { en: 'KilatGo owes you RM640 for a payout that is 4 days late. Money for the suspension is still uncertain: up to RM1,045, only if the inquiry finds no grounds. Ask KilatGo when it will pay, and ask for the inquiry decision in writing.', ms: 'KilatGo berhutang RM640 untuk bayaran yang lewat 4 hari. Wang penggantungan masih belum pasti: sehingga RM1,045, hanya jika siasatan tidak menemui alasan. Tanya KilatGo bila ia akan membayar, dan minta keputusan siasatan secara bertulis.', zh: 'KilatGo欠你640令吉，这笔收入已经迟了4天。停号期间的钱还不确定：最多1045令吉，只有在调查找不到理由时才有。请问KilatGo什么时候付款，并要求书面的调查结果。', yue: 'KilatGo欠你640令吉，呢筆收入已經遲咗4日。停號期間嘅錢仲未確定：最多1045令吉，要調查搵唔到理由先有。問KilatGo幾時俾錢，同埋要佢書面交代調查結果。' },")

# Kumar answers "They found no fault": the suspension payment becomes due.
R_VARIANT = """
R.variant = (a) => a[0] !== 2 ? null : { amount: 1685, possibleNote: '', resultLabel: T('KilatGo owes you', 'KilatGo berhutang dengan anda'), resultSub: T('Payout 4 days late · inquiry found no fault', 'Bayaran lewat 4 hari · siasatan tiada kesalahan'),
items: R.items.map((it, i) => i !== 1 ? it : ['v', T('KilatGo owes you a suspension payment', 'KilatGo perlu membayar bayaran penggantungan kepada anda'), '+RM1,045.00', T('The inquiry found no fault, so KilatGo must restore your account and pay you half of your average daily earnings for the 19 days you were suspended.', 'Siasatan tidak menemui kesalahan, jadi KilatGo mesti memulihkan akaun anda dan membayar separuh daripada purata pendapatan harian anda bagi 19 hari penggantungan.'), it[4]]),
summary: { en: 'KilatGo owes you RM1,685: RM640 for a payout that is 4 days late, and RM1,045 for the suspension, because the inquiry found no fault.', ms: 'KilatGo berhutang RM1,685: RM640 bayaran yang lewat 4 hari, dan RM1,045 untuk penggantungan kerana siasatan tidak menemui kesalahan.', zh: 'KilatGo欠你1685令吉：迟了4天的640令吉，以及停号期间的1045令吉，因为调查没有发现你有过错。', yue: 'KilatGo欠你1685令吉：遲咗4日嘅640令吉，同埋停號期間嘅1045令吉，因為調查搵唔到你有錯。' } };
"""

# ---------------------------------------------------------------- Hafiz (freelancer)
# If a payment date was agreed in writing, the 7-day rule does not apply.
H_VARIANT = """
H.variant = (a) => a[1] !== 1 ? null : { amount: 0, possibleNote: T('RM2,800.00 is still unpaid, but it only becomes late after the date in your agreement. Check that date, for example 30 days after your client received the invoice.', 'RM2,800.00 masih belum dibayar, tetapi ia hanya lewat selepas tarikh dalam perjanjian anda. Semak tarikh itu, contohnya 30 hari selepas klien menerima invois.'),
resultLabel: T('Overdue today', 'Tertunggak hari ini'), resultSub: T('Not late yet · RM2,800.00 unpaid', 'Belum lewat · RM2,800.00 belum dibayar'),
fields: H.fields.map((f, i) => i !== 3 ? f : [f[0], T('Yes, in writing', 'Ya, bertulis')]),
items: [['i', T('Your invoice is not late yet', 'Invois anda belum lewat'), 'RM2,800.00', T('You agreed a payment date in writing, so the 7-day rule does not apply. Your client is only late after that date. Until then, you can ask them to confirm when they will pay.', 'Anda bersetuju tarikh bayaran secara bertulis, jadi peraturan 7 hari tidak terpakai. Klien hanya lewat selepas tarikh itu. Sehingga itu, anda boleh minta mereka mengesahkan bila mereka akan membayar.'), T('Gig Workers Act 2025 (Act 872), section 11', 'Akta Pekerja Gig 2025 (Akta 872), seksyen 11')], H.items[2], H.items[3]],
details: [{ steps: [T('You told us a payment date was agreed in writing.', 'Anda memberitahu kami tarikh bayaran dipersetujui secara bertulis.'), T('The 7-day rule only applies when no payment date was agreed.', 'Peraturan 7 hari hanya terpakai jika tiada tarikh bayaran dipersetujui.'), T('So the RM2,800.00 is not overdue until the agreed date.', 'Jadi RM2,800.00 itu belum tertunggak sehingga tarikh yang dipersetujui.'), T('If it is still unpaid the day after that date, Hakku can help you send a formal reminder.', 'Jika masih belum dibayar sehari selepas tarikh itu, Hakku boleh bantu anda menghantar peringatan rasmi.')], confirm: T('Upload the agreement or the message with the payment date, so that we can show you the exact due date.', 'Muat naik perjanjian atau mesej yang menyatakan tarikh bayaran supaya kami dapat menunjukkan tarikh akhir yang tepat.'), snip: 3, laws: ['GIGW'] }, H.details[2], H.details[3]],
actionTitle: T('Ask your client to confirm the payment date', 'Minta klien mengesahkan tarikh bayaran'),
drafts: { friendly: T("Hi [client name],\\n\\nCould you confirm the payment date for invoice HSC-0117 (RM2,800.00, event photography), as set out in our agreement? Let me know if you need the invoice again.\\n\\nThank you!\\n\\nHafiz\\nHafiz Studio Creative", "Hai [nama klien],\\n\\nBoleh sahkan tarikh bayaran bagi invois HSC-0117 (RM2,800.00, fotografi acara) seperti dalam perjanjian kita? Maklumkan jika perlukan invois sekali lagi.\\n\\nTerima kasih!\\n\\nHafiz\\nHafiz Studio Creative"),
firm: T("Dear [client name],\\n\\nPlease confirm that invoice HSC-0117 for RM2,800.00 is scheduled for payment on the date in our agreement, and send me the payment reference once it is paid.\\n\\nHafiz\\nHafiz Studio Creative", "[Nama klien],\\n\\nSila sahkan bahawa invois HSC-0117 berjumlah RM2,800.00 dijadualkan untuk dibayar pada tarikh dalam perjanjian kita, dan hantarkan rujukan bayaran sebaik sahaja dibayar.\\n\\nHafiz\\nHafiz Studio Creative"),
formal: "Kepada: Bahagian Akaun, Lensa Korporat Events Sdn Bhd\\n\\nPerkara: Pengesahan Tarikh Bayaran Invois HSC-0117 (RM2,800.00)\\n\\nDengan hormatnya saya merujuk perkara di atas. Perkhidmatan fotografi acara telah diserahkan pada 12 November 2026. Mohon pihak tuan/puan mengesahkan tarikh bayaran invois ini seperti yang dipersetujui dalam perjanjian kita.\\n\\nSekian, terima kasih.\\n\\nHafiz\\nHafiz Studio Creative" },
summary: { en: 'Your RM2,800 invoice is not late yet, because you agreed a payment date. Ask your client to confirm it. Your studio lease also needs RM97 stamp duty.', ms: 'Invois RM2,800 anda belum lewat kerana anda bersetuju tarikh bayaran. Minta klien mengesahkannya. Perjanjian sewa studio anda juga perlu duti setem RM97.', zh: '你的2800令吉发票还没有逾期，因为你们约定了付款日期。请客户确认付款日期。你的工作室租约也需要缴97令吉印花税。', yue: '你張2800令吉發票仲未過期，因為你哋約咗付款日期。叫客戶確認付款日期。你間工作室嘅租約仲要交97令吉印花稅。' },
reminder: T("We'll remind you the day after the agreed payment date", 'Kami akan ingatkan anda sehari selepas tarikh bayaran yang dipersetujui') };
"""

# ---------------------------------------------------------------- Aina (worker)
# The LINDUNG 24 Jam refund only counts when she says she opted out.
W_VARIANT = """
W.variant = (a) => a[1] === 0 ? null : { amount: 97.68, resultSub: T('Paid RM1,801.95 · should be RM1,899.63', 'Dibayar RM1,801.95 · sepatutnya RM1,899.63'),
possibleNote: T('Possible extra: RM15.40 for LINDUNG 24 Jam, only if you opted out before 31 Aug 2026. It is not added to the total.', 'Mungkin tambahan: RM15.40 untuk LINDUNG 24 Jam, hanya jika anda menarik diri sebelum 31 Ogos 2026. Ia tidak dicampur dalam jumlah.'),
items: W.items.map((it, i) => i !== 2 ? it : ['i', T('LINDUNG 24 Jam: check whether you opted out', 'LINDUNG 24 Jam: semak sama ada anda menarik diri'), 'RM15.40', T('RM15.40 was deducted for LINDUNG 24 Jam. That is correct unless you signed an opt-out before 31 August 2026. If you did, send us the confirmation and we will count it as owed to you.', 'Sebanyak RM15.40 dipotong untuk LINDUNG 24 Jam. Ini betul kecuali anda menandatangani perakuan tarik diri sebelum 31 Ogos 2026. Jika ya, hantar pengesahannya dan kami akan mengiranya sebagai terhutang kepada anda.'), it[4]]),
details: W.details.map((x, i) => i !== 2 ? x : Object.assign({}, x, { steps: [T('Your payslip shows a deduction of RM15.40 for LINDUNG 24 Jam.', 'Slip gaji anda menunjukkan potongan RM15.40 untuk LINDUNG 24 Jam.'), T('This deduction is correct unless you opted out before 31 August 2026.', 'Potongan ini betul kecuali anda menarik diri sebelum 31 Ogos 2026.'), T('Because you have not confirmed an opt-out, we have not counted it in your total.', 'Oleh kerana anda belum mengesahkan tarik diri, kami tidak mengiranya dalam jumlah anda.')] })),
drafts: { friendly: T("Hi Puan [HR name],\\n\\nI'd like to check my November payslip. My basic pay is RM1,650.00, below the RM1,700.00 minimum, and my 16 hours of overtime may not follow the right rate.\\n\\nCould you also check whether there is a LINDUNG 24 Jam opt-out on record for me? Thank you!\\n\\nAina", "Hai Puan [nama HR],\\n\\nSaya ingin semak slip gaji November saya. Gaji pokok saya RM1,650.00, di bawah minimum RM1,700.00, dan bayaran OT 16 jam saya mungkin tidak ikut kadar yang betul.\\n\\nBoleh juga semak sama ada ada rekod tarik diri LINDUNG 24 Jam atas nama saya? Terima kasih!\\n\\nAina"),
firm: T("Dear Puan [HR name],\\n\\nMy November payslip is short by RM97.68: overtime of RM56.08 (Employment Act 1955, s.60A) and basic pay RM50.00 below the RM1,700 minimum, less RM8.40 of under-deducted EPF, SOCSO and EIS.\\n\\nPlease correct this in the next payroll, send me a written breakdown, and tell me whether there is a LINDUNG 24 Jam opt-out on record for me.\\n\\nAina Sofia binti Ahmad", "Puan [nama HR],\\n\\nSlip gaji November saya terkurang RM97.68: OT RM56.08 (Akta Kerja 1955, s.60A) dan gaji pokok RM50.00 di bawah minimum RM1,700, ditolak RM8.40 potongan KWSP, PERKESO dan SIP yang terkurang.\\n\\nSila betulkan dalam gaji akan datang, berikan pecahan bertulis, dan maklumkan sama ada ada rekod tarik diri LINDUNG 24 Jam atas nama saya.\\n\\nAina Sofia binti Ahmad"),
formal: "Kepada: Pengurus Sumber Manusia, Seri Mart Trading Sdn Bhd\\n\\nPerkara: Semakan Semula Gaji Bulan November 2026\\n\\nDengan hormatnya saya merujuk perkara di atas. Berdasarkan semakan, gaji saya terkurang sebanyak RM97.68, iaitu bayaran kerja lebih masa RM56.08 (Seksyen 60A, Akta Kerja 1955) dan gaji pokok RM50.00 di bawah Perintah Gaji Minimum 2024, ditolak RM8.40 potongan caruman yang terkurang.\\n\\nSaya memohon pihak tuan/puan membuat pelarasan dalam pembayaran gaji akan datang, dan menyemak sama ada terdapat rekod pilihan keluar LINDUNG 24 Jam atas nama saya.\\n\\nSekian, terima kasih.\\n\\nAina Sofia binti Ahmad" },
summary: { en: 'You may be owed RM97.68 this month. The main reason is overtime paid at the wrong rate. Your basic pay is also below the RM1,700 minimum. Ask HR whether you opted out of LINDUNG 24 Jam.', ms: 'Anda mungkin terkurang bayar RM97.68 bulan ini. Sebab utama, kerja lebih masa dibayar pada kadar yang salah. Gaji pokok anda juga di bawah gaji minimum RM1,700. Tanya HR sama ada anda telah menarik diri daripada LINDUNG 24 Jam.', zh: '你这个月可能少拿了97.68令吉。主要原因是加班费的费率算错了，你的底薪也低于1700令吉的最低薪金。请向人事部确认你是否已退出LINDUNG 24 Jam。', yue: '你今個月可能少咗97.68令吉。主要係加班費計錯咗，你嘅底薪仲低過1700令吉最低工資。問下人事部你有冇退出LINDUNG 24 Jam。' } };
"""

# ---------------------------------------------------------------- Encik Razak (SME): Budi's PERKESO
rep("['Budi · KWSP', '0.00'],", "['Budi · KWSP', '0.00'], ['Budi · PERKESO', '24.40 / 0.00'],")
rep("resultSub: T('3 items · 4 of 5 staff already correct', '3 perkara · 4 daripada 5 staf sudah betul'),",
    "resultSub: T('4 items · 4 of 5 staff already correct', '4 perkara · 4 daripada 5 staf sudah betul'),")
rep("const S = { firstName: 'Encik Razak', amount: 750,", "const S = { firstName: 'Encik Razak', amount: 784.15,")
budi_socso = ("['v', T(\"Budi's PERKESO is set up wrongly\", 'PERKESO Budi tidak betul'), 'RM34.15', "
              "T(\"Budi is in PERKESO Category 1. On his RM1,902.53 wages this month (basic pay plus overtime), you pay RM34.15 and Budi pays RM24.40, which includes RM14.65 for LINDUNG 24 Jam. Your payroll shows RM24.40 for you and nothing for Budi.\", "
              "'Budi berada dalam PERKESO Kategori 1. Bagi upahnya RM1,902.53 bulan ini (gaji pokok dan kerja lebih masa), anda mencarum RM34.15 dan Budi RM24.40, termasuk RM14.65 untuk LINDUNG 24 Jam. Senarai gaji anda menunjukkan RM24.40 untuk anda dan tiada untuk Budi.'), "
              "T(\"Employees' Social Security Act 1969 and LINDUNG 24 Jam\", 'Akta Keselamatan Sosial Pekerja 1969 dan LINDUNG 24 Jam')],\n")
rep("['v', T('Your shop lease has not been stamped', 'Perjanjian sewa kedai anda belum disetem'), 'RM658.00',",
    budi_socso + "['v', T('Your shop lease has not been stamped', 'Perjanjian sewa kedai anda belum disetem'), 'RM658.00',")
rep("T(\"Budi's wages this month are RM1,751.00.\", 'Gaji Budi bulan ini ialah RM1,751.00.'),",
    "T(\"Budi's basic pay this month is RM1,751.00. Overtime does not count for EPF.\", 'Gaji pokok Budi bulan ini ialah RM1,751.00. Kerja lebih masa tidak dikira untuk KWSP.'),")
budi_det = ("{ steps: [T(\"Budi's wages this month are RM1,902.53: RM1,751.00 basic pay plus RM151.53 for 12 hours of overtime.\", 'Upah Budi bulan ini ialah RM1,902.53: gaji pokok RM1,751.00 dan RM151.53 untuk 12 jam kerja lebih masa.'), "
            "T('PERKESO uses the wage band above RM1,900.00 up to RM2,000.00.', 'PERKESO menggunakan julat upah melebihi RM1,900.00 hingga RM2,000.00.'), "
            "T('In that band you pay RM34.15. Budi pays RM9.75, plus RM14.65 for LINDUNG 24 Jam, which makes RM24.40.', 'Dalam julat itu anda mencarum RM34.15. Budi mencarum RM9.75, ditambah RM14.65 untuk LINDUNG 24 Jam, menjadikan RM24.40.'), "
            "T('Your payroll shows RM24.40 for you and RM0.00 for Budi, so add RM9.75 to your share and RM24.40 to his.', 'Senarai gaji anda menunjukkan RM24.40 untuk anda dan RM0.00 untuk Budi, jadi tambah RM9.75 pada bahagian anda dan RM24.40 pada bahagiannya.')], "
            "confirm: T('This assumes Budi was first registered before age 55 and that the RM151.53 overtime is final. If the overtime changes, the band may change too.', 'Ini menganggap Budi didaftarkan kali pertama sebelum umur 55 tahun dan bayaran lebih masa RM151.53 adalah muktamad. Jika ia berubah, julat juga mungkin berubah.'), snip: 3, laws: ['SOCSO', 'L24'] },\n")
rep("{ steps: [T('The yearly rent is RM4,500.00 a month times 12, which is RM54,000.00.'",
    budi_det + "{ steps: [T('The yearly rent is RM4,500.00 a month times 12, which is RM54,000.00.'")
# SME drafts and summary
rep("1. Add 2% EPF for Budi: RM36 employee + RM36 employer.\\n2. Stamp the shop lease on MyTax e-Duti Setem: RM658 (PKPS, before 31 Dec 2026).\\n3. Stamp Faridah's contract: RM20.",
    "1. Add 2% EPF for Budi: RM36 employee + RM36 employer.\\n2. Fix Budi's PERKESO: RM34.15 employer + RM24.40 employee (incl. RM14.65 LINDUNG 24 Jam).\\n3. Stamp the shop lease on MyTax e-Duti Setem: RM658 (PKPS, before 31 Dec 2026).\\n4. Stamp Faridah's contract: RM20.")
rep("Before we pay November salaries, three quick fixes:", "Before we pay November salaries, four quick fixes:")
rep("Sebelum bayar gaji November, tiga pembetulan:\\n1. Tambah KWSP 2% untuk Budi: RM36 pekerja + RM36 majikan.\\n2. Setem perjanjian sewa kedai di MyTax e-Duti Setem: RM658 (PKPS, sebelum 31 Dis 2026).\\n3. Setem kontrak Faridah: RM20.",
    "Sebelum bayar gaji November, empat pembetulan:\\n1. Tambah KWSP 2% untuk Budi: RM36 pekerja + RM36 majikan.\\n2. Betulkan PERKESO Budi: RM34.15 majikan + RM24.40 pekerja (termasuk RM14.65 LINDUNG 24 Jam).\\n3. Setem perjanjian sewa kedai di MyTax e-Duti Setem: RM658 (PKPS, sebelum 31 Dis 2026).\\n4. Setem kontrak Faridah: RM20.")
rep("1. Budi's 2% EPF (RM36 + RM36) is mandatory from October 2025 wages.\\n2. The shop lease", "1. Budi's 2% EPF (RM36 + RM36) is mandatory from October 2025 wages.\\n2. Budi's PERKESO must be RM34.15 (employer) and RM24.40 (employee, incl. LINDUNG 24 Jam).\\n3. The shop lease")
rep("PKPS penalty waiver.\\n3. Stamp Faridah's contract (RM20).", "PKPS penalty waiver.\\n4. Stamp Faridah's contract (RM20).")
rep("1. KWSP 2% Budi (RM36 + RM36) wajib mulai gaji Oktober 2025.\\n2. Perjanjian sewa kedai", "1. KWSP 2% Budi (RM36 + RM36) wajib mulai gaji Oktober 2025.\\n2. PERKESO Budi mesti RM34.15 (majikan) dan RM24.40 (pekerja, termasuk LINDUNG 24 Jam).\\n3. Perjanjian sewa kedai")
rep("pengecualian penalti PKPS.\\n3. Setem kontrak Faridah (RM20).", "pengecualian penalti PKPS.\\n4. Setem kontrak Faridah (RM20).")
rep("1. Caruman KWSP 2% bagi pekerja asing Budi: RM36 (pekerja) dan RM36 (majikan).\\n2. Penyeteman perjanjian sewa kedai melalui e-Duti Setem MyTax: RM658, sebelum 31 Disember 2026 di bawah PKPS.\\n3. Penyeteman kontrak pekerjaan Faridah: RM20.",
    "1. Caruman KWSP 2% bagi pekerja asing Budi: RM36 (pekerja) dan RM36 (majikan).\\n2. Caruman PERKESO Budi: RM34.15 (majikan) dan RM24.40 (pekerja, termasuk RM14.65 LINDUNG 24 Jam).\\n3. Penyeteman perjanjian sewa kedai melalui e-Duti Setem MyTax: RM658, sebelum 31 Disember 2026 di bawah PKPS.\\n4. Penyeteman kontrak pekerjaan Faridah: RM20.")
rep("summary: { en: \"Before payday, fix three things worth RM750: Budi's EPF, and stamp duty for your shop lease and Faridah's contract. The other four staff are correct.\", ms: 'Sebelum hari gaji, betulkan tiga perkara bernilai RM750: KWSP Budi, serta duti setem sewa kedai dan kontrak Faridah. Empat staf lain sudah betul.', zh: '发薪前要处理三件事，共750令吉：Budi的公积金、店铺租约和Faridah合约的印花税。其他四名员工都没问题。', yue: '出糧之前要搞掂三樣嘢，共750令吉：Budi嘅公積金，同埋舖頭租約同Faridah合約嘅印花稅。其他四個員工都冇問題。' },",
    "summary: { en: \"Before payday, fix four things worth RM784.15: Budi's EPF and PERKESO, and stamp duty for your shop lease and Faridah's contract. The other four staff are correct.\", ms: 'Sebelum hari gaji, betulkan empat perkara bernilai RM784.15: KWSP dan PERKESO Budi, serta duti setem sewa kedai dan kontrak Faridah. Empat staf lain sudah betul.', zh: '发薪前要处理四件事，共784.15令吉：Budi的公积金和社险、店铺租约和Faridah合约的印花税。其他四名员工都没问题。', yue: '出糧之前要搞掂四樣嘢，共784.15令吉：Budi嘅公積金同社保，同埋舖頭租約同Faridah合約嘅印花稅。其他四個員工都冇問題。' },")
rep("caseTitle: T('Payroll · Nov 2026 · 3 fixes', 'Gaji · Nov 2026 · 3 pembetulan')", "caseTitle: T('Payroll · Nov 2026 · 4 fixes', 'Gaji · Nov 2026 · 4 pembetulan')")

# ---------------------------------------------------------------- attach variants inside buildPersonas
rep("return { worker: W, rider: R, freelancer: H, sme: S, parttime: PT",
    W_VARIANT + R_VARIANT + H_VARIANT + "return { worker: W, rider: R, freelancer: H, sme: S, parttime: PT")

# ---------------------------------------------------------------- engine plumbing
# Store each answer; apply the persona's variant for those answers.
rep("pick: () => { if (qi < d.questions.length - 1) go('q', { qi: qi + 1 }); else go('calc'); } })) }));",
    "pick: () => { const ans = Object.assign({}, s.ans || {}, { [qi]: oi }); if (qi < d.questions.length - 1) go('q', { qi: qi + 1, ans }); else go('calc', { ans }); } })) }));")
rep("d.amountText = d.rm(d.amount);",
    "if (typeof d.variant === 'function') Object.assign(d, d.variant(this.state.ans || {}) || {});\nd.amountText = d.rm(d.amount);")
# Switching person resets everything that belongs to the previous case.
rep("extra = Object.assign({ repFields: {}, emailTo: '', subjectDraft: null,",
    "extra = Object.assign({ repFields: {}, emailTo: '', subjectDraft: null, draftEdits: {}, ans: {}, tone: 'friendly', voiceMsg: null,")

# Editable drafts (both places that build the message).
rep("const draft = d.drafts[s.tone] || d.drafts.friendly;",
    "const draftKey = s.persona + '|' + (s.tone || 'friendly') + '|' + s.lang; const draft = (s.draftEdits && s.draftEdits[draftKey] != null) ? s.draftEdits[draftKey] : (d.drafts[s.tone] || d.drafts.friendly);",
    count=2)
rep("toAction: () => go('action'), tones, channels, draft,",
    "toAction: () => go('action'), tones, channels, draft,\n"
    "editDraft: (e) => this.setState({ copied: false, draftEdits: Object.assign({}, this.state.draftEdits || {}, { [draftKey]: e.target.value }) }),\n"
    "draftEdited: !!(s.draftEdits && s.draftEdits[draftKey] != null), resetDraft: () => { const de = Object.assign({}, this.state.draftEdits || {}); delete de[draftKey]; this.setState({ draftEdits: de, copied: false }); },\n"
    "editMsgLabel: L ? 'Mesej (boleh diubah)' : 'Message (you can edit it)', resetDraftLabel: L ? 'Guna semula versi Hakku' : 'Use Hakku’s version again',\n"
    "attachNote: L ? 'Semak penerima sebelum hantar. Hakku tidak melampirkan fail: tambah slip gaji, tangkapan skrin atau invois anda sendiri dalam WhatsApp atau e-mel.' : 'Check who it goes to before you send. Hakku does not attach files: add your payslip, screenshots or invoice yourself in WhatsApp or email.',\n"
    "possibleNote: d.possibleNote || '', hasPossible: !!d.possibleNote, countStyle: 'font-size: 50px; font-weight: 700; letter-spacing: -.03em; margin: 6px 0 4px; font-variant-numeric: tabular-nums; color: ' + (d.amount > 0 ? '#DC2626' : '#16A34A'),")

# JTKSM report: never claim files are already attached.
rep("'4. Bersama-sama ini saya lampirkan dokumen sokongan seperti yang disenaraikan.",
    "'4. Saya akan mengemukakan dokumen sokongan yang disenaraikan di bawah bersama aduan ini.")

# ---------------------------------------------------------------- template
rep('<div aria-live="polite" style="font-size: 50px; font-weight: 700; letter-spacing: -.03em; color: #DC2626; margin: 6px 0 4px; font-variant-numeric: tabular-nums">{{countText}}</div>\n<div style="font-size: 14px; color: var(--muted)">{{d.resultSub}}</div>',
    '<div aria-live="polite" style="{{countStyle}}">{{countText}}</div>\n<div style="font-size: 14px; color: var(--muted)">{{d.resultSub}}</div>\n'
    '<sc-if value="{{hasPossible}}" hint-placeholder-val="{{false}}"><div style="margin: 12px auto 0; max-width: 460px; font-size: 14px; line-height: 1.5; color: #78350F; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 12px; padding: 10px 12px">{{possibleNote}}</div></sc-if>')
editor = ('<label style="display: block"><span style="display: block; font-size: 13px; font-weight: 700; color: var(--muted); margin-bottom: 6px">{{editMsgLabel}}</span>'
          '<textarea aria-label="{{editMsgLabel}}" rows="11" value="{{draft}}" onChange="{{editDraft}}" style="font: inherit; width: 100%; box-sizing: border-box; font-size: 15px; line-height: 1.6; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line2); background: var(--bg); color: var(--ink); resize: vertical"></textarea></label>'
          '<sc-if value="{{draftEdited}}" hint-placeholder-val="{{false}}"><button class="hk-btn" onClick="{{resetDraft}}" style="font: inherit; margin-top: 6px; min-height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--line2); background: var(--card); color: var(--ink); font-size: 14px; cursor: pointer">{{resetDraftLabel}}</button></sc-if>'
          '<p style="margin: 10px 0 0; font-size: 13px; line-height: 1.5; color: var(--muted)">{{attachNote}}</p>')
rep('<div style="font-size: 13px; color: var(--muted2); margin-bottom: 10px">{{toLine}}</div>\n<p style="margin: 0; font-size: 15px; line-height: 1.65; white-space: pre-line">{{draft}}</p>',
    '<div style="font-size: 13px; color: var(--muted2); margin-bottom: 10px">{{toLine}}</div>\n' + editor)
rep('<p style="margin: 0; padding: 16px; font-size: 15px; line-height: 1.65; white-space: pre-line">{{draft}}</p>',
    '<div style="padding: 16px">' + editor + '</div>')
# Darker green so white text on the Copy button passes contrast.
s = s.replace("background: #16A34A; color: #fff", "background: #15803D; color: #fff")

# ---------------------------------------------------------------- item cards (HK_PTS) to match the items
rep("function hkPoints(persona, i, L) {\nconst row = (HK_PTS[persona] || [])[i]; if (!row) return null;",
    "function hkPoints(rows, i, L) {\nconst row = (rows || [])[i]; if (!row) return null;")
rep("const pp = hkPoints(s.persona, i, L);", "const pp = hkPoints(d.pts || HK_PTS[s.persona], i, L);")
old_r = cut("rider: [\n[['Suspension allowance owed'", "['Nothing to do', 'Tiada tindakan diperlukan']]],")
rep(old_r, "rider: [\n"
    "[['Payout 4 days late', 'Bayaran lewat 4 hari'], ['RM640.00 still unpaid after 11 days', 'RM640.00 belum dibayar selepas 11 hari'], ['Must be paid within 7 days when no date was agreed', 'Mesti dibayar dalam 7 hari jika tiada tarikh dipersetujui'], ['Ask KilatGo to pay it and confirm the date', 'Minta KilatGo bayar dan sahkan tarikhnya']],\n"
    "[['Suspension payment: possible, not counted', 'Bayaran penggantungan: mungkin, tidak dikira'], ['Account suspended for 19 days, no decision yet', 'Akaun digantung 19 hari, belum ada keputusan'], ['Inquiry should take 14 days; if no grounds, half your daily pay', 'Siasatan sepatutnya 14 hari; jika tiada alasan, separuh gaji harian'], ['Ask for the decision and its grounds in writing', 'Minta keputusan dan alasannya secara bertulis']],\n"
    "[['PERKESO deduction correct', 'Potongan PERKESO betul'], ['RM34.50 deducted (1.25%)', 'RM34.50 dipotong (1.25%)'], ['Matches the required rate', 'Sama dengan kadar yang ditetapkan'], ['Nothing to do', 'Tiada tindakan diperlukan']]],")
rep("sme: [\n[[\"Budi has no EPF\", 'Budi tiada KWSP'], ['RM0.00 EPF for foreign worker Budi', 'KWSP RM0.00 untuk pekerja asing Budi'], ['2% + 2% required since October 2025', '2% + 2% wajib sejak Oktober 2025'], ['Pay RM36.00 each through KWSP i-Akaun', 'Bayar RM36.00 setiap pihak melalui KWSP i-Akaun']],\n",
    "sme: [\n[[\"Budi has no EPF\", 'Budi tiada KWSP'], ['RM0.00 EPF for foreign worker Budi', 'KWSP RM0.00 untuk pekerja asing Budi'], ['2% + 2% required since October 2025', '2% + 2% wajib sejak Oktober 2025'], ['Pay RM36.00 each through KWSP i-Akaun', 'Bayar RM36.00 setiap pihak melalui KWSP i-Akaun']],\n"
    "[[\"Budi's PERKESO is wrong\", 'PERKESO Budi tidak betul'], ['RM24.40 for you, RM0.00 for Budi', 'RM24.40 untuk anda, RM0.00 untuk Budi'], ['Category 1: RM34.15 you, RM24.40 Budi (incl. LINDUNG)', 'Kategori 1: RM34.15 anda, RM24.40 Budi (termasuk LINDUNG)'], ['Add RM9.75 to yours and RM24.40 to his', 'Tambah RM9.75 pada anda dan RM24.40 pada beliau']],\n")
rep("W.variant = (a) => a[1] === 0 ? null : { amount: 97.68,",
    "W.variant = (a) => a[1] === 0 ? null : { amount: 97.68, pts: HK_PTS.worker.map((r, i) => i !== 2 ? r : [['LINDUNG 24 Jam: check opt-out', 'LINDUNG 24 Jam: semak tarik diri'], ['RM15.40 deducted; opt-out not confirmed', 'RM15.40 dipotong; tarik diri belum disahkan'], ['Correct unless you opted out before 31 Aug 2026', 'Betul kecuali anda tarik diri sebelum 31 Ogos 2026'], ['Ask HR if there is an opt-out on record', 'Tanya HR jika ada rekod tarik diri']]),")
rep("R.variant = (a) => a[0] !== 2 ? null : { amount: 1685,",
    "R.variant = (a) => a[0] !== 2 ? null : { amount: 1685, pts: HK_PTS.rider.map((r, i) => i !== 1 ? r : [['Suspension payment owed', 'Bayaran penggantungan perlu dibayar'], ['Inquiry found no fault after 19 days', 'Siasatan tiada kesalahan selepas 19 hari'], ['Half your average daily pay for the period', 'Separuh purata gaji harian untuk tempoh itu'], ['Ask KilatGo to restore your account and pay RM1,045.00', 'Minta KilatGo pulihkan akaun dan bayar RM1,045.00']]),")
rep("H.variant = (a) => a[1] !== 1 ? null : { amount: 0,",
    "H.variant = (a) => a[1] !== 1 ? null : { amount: 0, pts: [[['Invoice not late yet', 'Invois belum lewat'], ['RM2,800.00 unpaid; payment date agreed in writing', 'RM2,800.00 belum dibayar; tarikh bayaran dipersetujui secara bertulis'], ['7-day rule only applies when no date was agreed', 'Peraturan 7 hari hanya jika tiada tarikh dipersetujui'], ['Ask the client to confirm the payment date', 'Minta klien sahkan tarikh bayaran']], HK_PTS.freelancer[2], HK_PTS.freelancer[3]],")

open(path, "w", encoding="utf-8").write(s)
print("patched")
