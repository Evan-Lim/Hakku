# ILMUcode: Jom Bina — submission checklist

Due **8 Dec 2026, 12pm**. Build week commits must be between **1 and 7 Dec**.

| Item | Status | Notes |
| :--- | :--- | :--- |
| Live link to the working product | ⬜ | Deploy the full app on Vercel with `ILMU_API_KEY` set (docs/DEPLOY_LIVE.md) so ILMU runs live. Netlify static is demo-only. |
| GitHub repo with commits made 1–7 Dec | ⬜ | Commit and push during build week. |
| 2-minute demo video | ⬜ | Suggested flow below. |
| One line on who it's for | ⬜ | Fill in below with the real person. |
| Proof they used it (screenshot, quote or photo) | ⬜ | Only real use counts. Add the file under `docs/proof/` and link it below. |

## Who it's for (one line)

_For [name / relationship, e.g. "my cousin, a Grab rider in Shah Alam"], who [the real problem they had]._

## Proof of use

- _Screenshot / quote / photo: link here_

## Suggested 2-minute demo

1. **0:00–0:15** The real person and their problem, in one sentence (show their face or chat, with permission).
2. **0:15–1:15** Home page: pick a case, answer the questions, show **owed now** vs **possible later**, open "See how we worked it out" on one item.
3. **1:15–1:40** Edit the message, pick WhatsApp or Email, show that the user sends it themselves.
4. **1:40–2:00** `/tanya`: **speak** one message in BM or 中文 (live ILMU ASR), then tap "I've sent it" and show the case tracker with the follow-up date and the result ("they paid me RM___").

## Before you record

- `npm test` passes (56 tests, including `src/tests/qa-28nov.test.ts` and `src/tests/tracker.test.ts`).
- Check the live site in light and dark mode, and on a phone.
