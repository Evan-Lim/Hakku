# Put Hakku live with real ILMU (not demo)

The Netlify drag-and-drop build (`netlify-static/`) has **no server**, so it can never call ILMU:
it always runs the in-browser demo. For judging, deploy the full Next.js app so `/api/*` runs and
ILMU is used live. Keep the Netlify static site only as a backup.

## 1. Get an ILMU API key

1. Sign in at **https://console.ilmu.ai** with the account you use for the hackathon.
2. Go to **Dashboard → Keys → Create New Key**. Name it `hakku-prod`.
3. Copy the key straight away. It starts with `sk-` and is **shown only once**.
4. Never paste it in the repo, in a `NEXT_PUBLIC_` variable, in Discord or in a screenshot.
   If it leaks, delete it in the console and make a new one.

Check the key and see which models you can call (PowerShell):

```powershell
$env:ILMU_API_KEY="sk-..."
curl.exe https://api.ilmu.ai/v1/models -H "Authorization: Bearer $env:ILMU_API_KEY"
```

If `ilmu-v3.1` or `ilmu-asr-v4.2` is not in the list, set `ILMU_CHAT_MODEL` / `ILMU_ASR_MODEL`
below to a model that is.

## 2. Run it locally with the key

```powershell
copy .env.example .env.local
# open .env.local and paste the key after ILMU_API_KEY=
npm run dev
```

Open http://localhost:3000/tanya, type a case, and check the response says live (no
"Sovereign Demo Mode" notice). `.env.local` is git-ignored: never commit it.

## 3. Deploy on Vercel (free, ~5 minutes)

1. https://vercel.com → **Add New → Project** → import `Evan-Lim/Hakku`.
2. Framework: Next.js (auto). Build command: `npm run build`. Leave output as default.
3. **Environment Variables**, add for *Production* and *Preview*:

   | Name | Value |
   | :--- | :--- |
   | `ILMU_API_KEY` | `sk-...` (your key) |
   | `ILMU_API_BASE_URL` | `https://api.ilmu.ai/v1` |
   | `NEXT_PUBLIC_DEFAULT_ILMU_MODE` | `live` |

4. Deploy. Open `/tanya`, try typing and the mic (BM, English, 中文 use ILMU ASR; தமிழ் uses the
   browser's recogniser).
5. Put the Vercel URL in `README.md` → **Live link**, and in the submission form.

Every push to `main` redeploys automatically, which also shows commit activity during build week.

## 4. Cost and safety

- Money is always calculated by `src/lib/engines/`, never by ILMU. ILMU only reads the user's
  message, polishes the BM letter and transcribes voice.
- If the key is missing or ILMU fails, every route falls back to demo mode instead of crashing.
- Watch usage in the ILMU console during the demo week.
