# Hakku

**Hakku** is a Malaysian Sovereign AI work, freelance, and SME compliance hub built on the **Malaysia Government Design System (MYDS)** (`@govtechmy/myds-react` & `@govtechmy/myds-style`). It unifies deterministic 2026 Malaysian statutory checks, **YTL ILMU** multimodal AI (`Demo` & `Live API` toggleable), and interactive **MyDigital ID + Official Government Portal Mirrors** ready for both full-stack Node hosting and drag-and-drop **Netlify static hosting** (`netlify-static/`).

> Deep dive on statutory math, YTL ILMU architecture, and the MyDigital ID pitch: see [EXPLAINER.md](./EXPLAINER.md).

## ILMUcode: Jom Bina submission

- **Who it's for:** Malaysian workers, part-timers, gig riders and freelancers who think they've been underpaid, and small business owners checking worker contracts, statutory contributions, and stamp duty before payday. Submission checklist and pilot log: see [docs/SUBMISSION.md](./docs/SUBMISSION.md) and [docs/proof/](./docs/proof/README.md).
- **Live link:** _add your Vercel URL here after setting `ILMU_API_KEY` in Vercel_ (see [docs/DEPLOY_LIVE.md](./docs/DEPLOY_LIVE.md)). The Netlify static build (`netlify-static/`) is demo-only because it has no server.
- **What to try first:** the home page (`/`) is the Hakku desk. Ask anything about your job by voice or text (or toggle **Light / Dark mode** in the header). Tap **"HR wants me to sign a contract. Is it OK?"** → **Try a sample contract** (or upload a photo / PDF / `.docx` / paste your own) to see each term checked against the Employment Act, flip any finding card inline (`EN` / `BM`), tap **Explain simply** for a plain-language breakdown, export via **Print / Save PDF**, edit the HR draft, or open the formal BM report for JTKSM if already signed. Tap the overtime example to see a pay claim worked out by the engines. Use the sidebar or footer links on `/` to jump directly to the **SME & Stamp Hub (`/workspace`)**, **Portal Mirrors (`/portals`)**, **One-Prompt Form (`/tanya`)**, or **MyDigital ID Vision (`/vision`)** (with the legacy step wizard at `/v5`).

### How Hakku handles money (QA review, 28 Nov & 6 Dec 2026 Statutory Sync)
- **Owed now** (confirmed or likely) and **possible later** (depends on an outcome, e.g. a suspension inquiry or a Lindung opt-out) are always shown separately. Possible amounts are never added to the total.
- The Act 872 7-day payment rule is only used when no payment date was agreed (e.g. Net 30 is respected), and **KWSP *i-Saraan Plus*** applies the **RM600/year** cap for platform gig riders vs. **RM500/year** standard *i-Saraan*.
- Negative amounts or hours are rejected and asked again.
- Payroll auditing supports day-by-day `s.60(3)` rest-day and `s.60D(3)` public-holiday formulas, Third Schedule **Part C** EPF for Permanent Residents aged 60+, and the First Schedule `RM4,000` OT threshold with manual-worker/driver overrides (`isManualWorker`).
- Drafts keep the IDs, branch, pay period and company/platform name the user typed, never claim files are attached, and can be edited or printed to PDF before sending.
- Every calculation is done by the rule engines in `src/lib/engines/` (not by AI). Regression coverage spans **17 Vitest suites (287 tests)** including `src/tests/engines.test.ts` and `src/tests/qa-28nov.test.ts`.

---

## Target Personas & Core Capabilities

| Persona | Core Capabilities |
| :--- | :--- |
| **Freelance Business Owners & Gig Workers** | Gig Workers Act 2025 (Act 872) written SOW checklist, invoice/payout tracking (agreed payment period, or 7 days if none was agreed), 14-day suspension inquiry & conditional 50% back-pay (only if no grounds are found), Small Claims routing for direct clients (≤RM5,000), 1.25% PERKESO *Lindung Kendiri* (SKSPS), KWSP *i-Saraan* 20% match tracking, and studio/workspace `e-Duti Setem`. |
| **Full-Time Business Owners (SME Employers)** | Pre-payday shield across local & foreign workers: RM1,700 basic wage floor, EA 1955 overtime (`1.5x/2.0x/3.0x`), EPF Third Schedule + Oct 2025 mandatory 2% foreign-worker EPF, PERKESO + *Lindung 24 Jam* (`0.75%`), Item 4 employment contract stamping, and Item 49(a) shop-lot/staff-quarters leases, PKPS 2026 for instruments executed 2023–2025 (by 31 Dec 2026) and the s.47A late penalty for later ones. Foreign workers: PERKESO Category 1 + mandatory Lindung 24 Jam. |
| **Full-Time & Contract Workers** | Plain-language payslip verification (`ORP`/`HRP` math, allowance vs basic check, *Lindung 24 Jam* opt-out validation), polite EN/BM HR clarification notes, and JTKSM *Working for Workers (WFW)* submission preparation. |

---

## Official Portal Mirrors & Production Vision

- **Interactive Prototype Mirrors (`/portals/*`):**
  - **MyDigital ID SSO Modal** (simulated OIDC/PKCE claims persisted across navigation via `sessionStorage`)
  - **PERKESO ASSIST & Lindung** (`/portals/perkeso`)
  - **KWSP i-Akaun & i-Saraan** (`/portals/kwsp`)
  - **JTKSM Working for Workers (WFW) & Act 872 Gig Tribunal** (`/portals/kesuma`)
  - **LHDN MyTax `e-Duti Setem` & SSM BizTrust** (`/portals/mytax`)
- **Production Vision (`/vision`):** Architecture & business-model roadmap connecting live **MyDigital ID** and **MyGDX** rails directly to official Malaysian government apps.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript) + React 19
- **UI & Design System:** `@govtechmy/myds-react`, `@govtechmy/myds-style`, Tailwind CSS 3.4, `lucide-react`
- **AI Integration:** OpenAI-compatible YTL ILMU client (`ilmu-v3.1`, `ilmu-vision-v1.3`, `ilmu-asr-v4.2`, `ilmu-tts-v2.1`, `bge-m3`) + `zod` schema validation + Sovereign Sandbox browser/server fallback
- **Testing:** Vitest (`src/tests/*.test.ts` — 17 files, 287 passing tests across statutory engines, agent NLU, contracts, handoff, and 28 Nov QA regressions)

---

## Quick Start

### 1. Local Full-Stack Development (Next.js Server + Optional Live ILMU Key)
```bash
npm install
cp .env.example .env.local   # Optional: set ILMU_API_KEY to enable Live YTL ILMU endpoints
npm run dev
```
Open `http://localhost:3000`. Use the **ILMU: Demo / Live API** toggle in the navbar to switch modes anytime; if `ILMU_API_KEY` is blank, Live requests fall back gracefully to Sovereign Demo Mode.

### 2. Verification & Production Build
```bash
npx tsc --noEmit
npm test
npm run build   # works in PowerShell, cmd and bash (scripts/next-build.mjs)
npm run start
```

### 3. Static Site Export for Netlify Drop (`netlify-static/`)
To generate or refresh the self-contained static folder (`netlify-static/`) that retains all interactive calculators, demo cases, multimodal sandbox flows, bilingual EN/BM switching, Light/Dark themes, MyDigital ID modal, and all 4 official portal mirrors:

```bash
npm run build:netlify
```

**Deploying to Netlify:**
1. Open [app.netlify.com/drop](https://app.netlify.com/drop) (or your Netlify Sites dashboard).
2. Drag and drop the **`netlify-static`** folder directly onto the page.
3. All routes (`/`, `/tanya/`, `/lapor/`, `/classic/`, `/workspace/`, `/portals/`, `/portals/perkeso/`, `/portals/kwsp/`, `/portals/kesuma/`, `/portals/mytax/`, `/vision/`) and `_redirects` rules are pre-bundled and ready to serve as a static site.
4. To update an existing site, drop the new folder on that site's **Deploys** page so the URL stays the same.

---

## Project Structure

```text
Hakku/
├── EXPLAINER.md                 # Detailed system, 2026 statutory math & architecture guide
├── README.md                    # Project overview, setup & deployment guide
├── netlify-static/              # Ready-to-drag-and-drop static Netlify site bundle
├── scripts/
│   └── build-netlify-static.mjs # Builds static export safely into netlify-static/
├── public/                      # Hakku & MyDigital ID SVG assets
└── src/
    ├── app/                     # Next.js routes (/, /workspace, /portals/*, /vision, /api/*)
    ├── components/              # MYDS AppShell, MyDigitalIdModal, Workspace & PortalMirrorShell
    ├── data/                    # 2026 statutory corpus & 4 one-click demo scenarios
    ├── lib/
    │   ├── engines/             # Pure TS engines: payrollEngine, gigEngine, stampDutyEngine
    │   ├── ilmu/                # Server ILMU client, shared demoEngine & static-safe browserBridge
    │   ├── i18n/                # Bilingual EN / BM dictionary
    │   └── store/               # HakkuContext with sessionStorage persistence
    └── tests/                   # Vitest statutory math verification suite
```
