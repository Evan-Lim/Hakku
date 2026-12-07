# Send reports for real: link Gmail → JTKSM

Hakku can now send the HR letter or the JTKSM report **from the user's own Gmail**, after they tick
"I have checked" in the confirm box. The report goes to **jtksm@mohr.gov.my** by default (JTKSM's
official complaint e-mail, listed on jtksm.mohr.gov.my → Services → Labour complaint). Uploaded
payslips / contracts are attached as evidence. The user can change the address to their state JTK office.

- Code: `src/components/desk/gmail.ts` (link, build e-mail, send) + the send box in `HakkuDesk.tsx`.
- Runs only in the browser. Scope is `gmail.send` + `userinfo.email`: Hakku can send, never read the inbox.
- Reports that still contain `[nama penuh]`-style blanks cannot be sent to a government address.
- Without `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, the link button is hidden and the old Gmail-draft / mailto buttons still work.

## One-time setup (about 10 minutes)

1. Go to https://console.cloud.google.com → create a project (e.g. "Hakku").
2. **APIs & Services → Library** → enable **Gmail API**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform):
   - User type: **External**. App name "Hakku", your support e-mail.
   - Data access / Scopes: add `.../auth/gmail.send` and `.../auth/userinfo.email`.
   - Audience → **Test users**: add the Gmail address of every person who will try it
     (yourselves, your real user, the judges if you know their address). Up to 100 while in Testing.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Type: **Web application**
   - Authorised JavaScript origins: `https://hakku-pickmyright.netlify.app` and `http://localhost:3000`
     (add any other live URL, e.g. the Vercel one).
   - No redirect URI needed. Copy the **Client ID** (ends in `.apps.googleusercontent.com`).
5. Put it in the environment:
   - Local: `.env.local` → `NEXT_PUBLIC_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com`
   - Netlify: Site configuration → Environment variables → add the same key → **Trigger deploy**
     (it is read at build time, so a redeploy is required).

The Client ID is public by design (it is not a secret). Never put a Client *Secret* in the app.

## What users see

1. "Link my Gmail to send automatically" → Google popup → "Sending from you@gmail.com".
   While the app is in Testing, Google shows "Google hasn't verified this app" → **Continue**.
2. "Send to JTKSM now" → confirm box (must tick the check) → sent. A copy appears in their Gmail Sent folder,
   and JTKSM replies go straight to their own inbox.
3. The link lasts 1 hour (Google's limit) and only in that tab. "Unlink" revokes it.

To let anyone (not only test users) link Gmail, the app must pass Google's verification for the
restricted `gmail.send` scope. That takes weeks, so for the competition keep it in Testing and add users.
