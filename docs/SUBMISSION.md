# ILMUcode: Jom Bina — submission checklist

Due **8 Dec 2026, 12pm**. Build week commits must be between **1 and 7 Dec**.

| Item | Status | Notes |
| :--- | :--- | :--- |
| Live link to the working product | ⬜ | Deploy the full app on Vercel with `ILMU_API_KEY` set (docs/DEPLOY_LIVE.md) so ILMU runs live. Netlify static is demo-only. |
| GitHub repo with commits made 1–7 Dec | ☑ | Active build-week commits (1–6 Dec 2026) on `main`; push today's commits to `origin/main` before cutoff. |
| 2-minute demo video | ⬜ | Suggested flow below (show `/` contract check + Explain simply + Print/PDF + `/workspace`). |
| One line on who it's for | ☑ | Drafted below (replace with your chosen headline persona before final form submit). |
| Proof they used it (screenshot, quote or photo) | ⬜ | Anonymized pilot log ready in [`docs/proof/README.md`](./proof/README.md) ($N = 16$ real testers); attach real redacted screenshots/photos before submitting. |

## Who it's for (one line)

_For Malaysian everyday workers, gig riders, and micro-SME owners (such as neighborhood stall operators, clinic staff, and junior hires) who need fast, plain-language contract and 2026 statutory checks without legal jargon or expensive consultations._

## Proof of use

- Anonymized $N = 16$ pilot evaluation log: [`docs/proof/README.md`](./proof/README.md)
- _Attach redacted user test screenshot(s) / photo(s) in `docs/proof/` and link them here._

## Suggested 2-minute demo

1. **0:00–0:15** The real person: "I just started work and HR asked me to sign a contract I didn't understand."
2. **0:15–1:05** Home page (`/`): say it to the mic (BM or 中文), upload a photo of the contract (live ILMU vision), watch Hakku read → check the law → write. Open one red finding.
3. **1:05–1:25** The message to HR: edit one line, open it in Gmail. Show it saved in **My cases** with a follow-up date.
4. **1:25–1:45** "Already signed and it's happening?" → the formal BM report for JTKSM, ready to send by the user.
5. **1:45–2:00** The result for the real person (HR changed the contract / they didn't sign) and one line on the vision: one helper for every work problem, from contract to complaint.

## Before you record

- `npx tsc --noEmit` exits cleanly (`0` errors) and `npm test` passes (**17 files, 287 tests**, including `src/tests/engines.test.ts`, `src/tests/qa-28nov.test.ts`, and `src/tests/tracker.test.ts`).
- Check the live Vercel site in **Light and Dark mode** (supported on `/` via the header toggle and across MYDS routes), on a phone (`390px`), and test **Print / Save PDF** on `/`.
