# IELTS Coach: phase 1 setup

A personal IELTS and everyday-English practice app. It runs in the browser on your MacBook and installs on your Android phone (a PWA). Progress syncs between them through Supabase.

At the end of phase 1 you have the app online with the green design, the five tabs, Settings (Indonesian explanations, daily goal), sign-in, and a **Setup check** on Home that turns green as each step below is done.

Plan about one evening. Steps 3–5 are account sign-ups; they are free except the Claude API, which you pay per use.

---

## 1. Tools on your MacBook

| Tool | Check in Terminal | Get it |
| --- | --- | --- |
| Node.js 20 or newer | `node -v` | https://nodejs.org (LTS) |
| Git | `git --version` | macOS asks to install it the first time you run `git` |
| VS Code | — | https://code.visualstudio.com |

## 2. Run the app locally

```bash
cd ~/Projects            # or wherever you keep projects
unzip ~/Downloads/ielts-coach.zip
cd ielts-coach
npm install
npm run dev
```

Open http://localhost:5173. You should see Home with one green tick in Setup check. The other three ticks come from the next steps.

## 3. Put the code on GitHub

1. On github.com, create a **private** repository named `ielts-coach` (no README).
2. In Terminal, inside the project folder:

```bash
git init
git add .
git commit -m "Phase 1: app shell"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/ielts-coach.git
git push -u origin main
```

`.env.local` is in `.gitignore`, so your keys never go to GitHub.

## 4. Supabase (sync between laptop and phone)

1. Sign up at https://supabase.com and create a project. Pick the **Southeast Asia (Singapore)** region; save the database password somewhere safe.
2. **SQL Editor → New query**: paste all of `supabase/schema.sql`, then **Run**. This creates your tables with row-level security and lets signed-in users reach them. It is safe to run again whenever the file changes.
3. Copy the two values Supabase gives you. They now live on different pages:
   - **Settings → Data API** → **Project URL**. Copy only up to `.supabase.co` (like `https://abcdefghijklm.supabase.co`); leave off any `/rest/v1/` after it. Shortcut: it is also the `<ref>` in your dashboard address, as `https://<ref>.supabase.co`.
   - **Settings → API Keys** → the **publishable** key, starting `sb_publishable_` (older projects call it the anon key).
   - Faster still: the **Connect** button at the top of the dashboard shows both, already written as env vars.
4. In the project folder: `cp .env.example .env.local`, then paste the two values into `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. **Authentication → URL Configuration**: set Site URL to your Vercel address (step 5), and add `http://localhost:5173` under Redirect URLs.

Restart `npm run dev`. Settings now shows "Sign in to sync laptop and phone".

## 5. AI key

Two ways to pay for the AI. Pick one; you do not need both.

**Option A — OCTA by Telkomsel (pay in rupiah, no credit card).**

1. Sign in at https://octa.telkomsel.com with your Telkomsel number and the SMS code.
2. Buy a token package in the MyTelkomsel app. Basic is Rp100,000 for 100,000 OCTA Tokens, which is about five months of daily practice.
3. Under **View all models**, attach `claude-sonnet-5-5` to a key. One key can hold five models.
4. Copy the **Base URL**, the **API key** and the **model ID** into `.env.local` as `OCTA_BASE_URL`, `OCTA_API_KEY` and `OCTA_MODEL`.

OCTA speaks the Anthropic API directly, so the app uses the normal Anthropic client with the Base URL pointed at OCTA. Moving to option B later is a change of environment variables, not of code.

**Option B — Anthropic Console (pay in US dollars by card).**

1. Sign in at https://platform.claude.com, add billing, and create an API key.
2. Under **Limits**, set a monthly spend limit (for example USD 10) so a mistake can't run up a bill.
3. Put it in `.env.local` as `ANTHROPIC_API_KEY` and leave the OCTA values empty.

Note: a Claude Pro or Max subscription does **not** include API access. The API is billed separately either way.

The key goes only into `.env.local` and into Vercel (step 6), never into the app code. `.env.local` is in `.gitignore`, so it stays off GitHub.

## 6. Deploy on Vercel

1. Sign up at https://vercel.com with your GitHub account.
2. **Add New → Project**, import `ielts-coach`. Vercel detects Vite; keep the defaults.
3. Before deploying, add **Environment Variables**:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (same as `.env.local`)
   - from step 5, either `OCTA_BASE_URL` + `OCTA_API_KEY` + `OCTA_MODEL`, or `ANTHROPIC_API_KEY`

   Copy them exactly as they are in `.env.local`. Miss these and the app works on your laptop but fails on your phone.
4. **Deploy**. You get an address like `https://ielts-coach-xxxx.vercel.app`. Put it in Supabase as Site URL (step 4.5).

From now on, every `git push` redeploys automatically.

Optional, to run the `/api` functions on your MacBook too: `npm i -g vercel`, then `vercel link` and `vercel dev` (instead of `npm run dev`).

## 7. Install on your Android phone

1. Open the Vercel address in **Chrome** on the phone.
2. Menu (⋮) → **Install app** (or **Add to Home screen**).
3. Open IELTS Coach from the home screen: it runs full screen with the green bar.

## 8. Sign in on both devices

Settings → **Sign in** → enter your email → open the link from the email **on the same device**. Do it once on the laptop and once on the phone with the same email. Home's Setup check should now show four green ticks.

---

## Phase 2: settings shared between devices

One step in Supabase, then deploy:

1. **SQL Editor → New query**: paste all of `supabase/schema.sql` again, then **Run**. Newer Supabase projects don't expose tables to signed-in users on their own; the file now does that (each person still sees only their own rows).
2. `git push`. Vercel redeploys.
3. Open the app. A short welcome asks for your target band, test date and explanation language. On your second device, sign in first: it picks up the same settings and skips the welcome.

Settings → **Account and sync** shows "✓ Saved to your account" when it works. If it shows "The database refused access", step 1 hasn't run yet.

---

## Project map

| Path | What it is |
| --- | --- |
| `src/components/Layout.tsx` | Bottom tabs on phone, sidebar on laptop |
| `src/pages/` | Home, Practice, Settings, Sign-in, Welcome; Talk, Vocabulary, Progress are placeholders |
| `src/lib/settings.tsx` | Settings on the device, synced with your Supabase profile when signed in |
| `src/lib/profile.ts` | Settings fields, and the rule for which copy wins when the laptop and phone differ |
| `src/pages/Welcome.tsx` | First-time setup: target band, test date, explanation language |
| `src/components/SettingFields.tsx` | Band, date and language pickers shared by Welcome and Settings |
| `src/lib/auth.tsx`, `src/lib/supabase.ts` | Email sign-in and the database client |
| `src/index.css` | Design tokens from the green revamp |
| `api/ping.ts` | First server function; makes one tiny real AI request so Setup check proves the key works |
| `api/_lib/ai.ts` | Picks the AI provider (OCTA or Anthropic) from env vars; every AI call goes through it |
| `supabase/schema.sql` | Tables: profiles, attempts, saved_words, all private per user |

## Next phases

| Phase | What |
| --- | --- |
| 2 ✓ | Save Settings to Supabase so both devices share them; first-time setup (target band, test date) |
| 3 | IELTS Writing Task 2 with AI grading through `/api/grade`, Grading and Feedback screens |
| 4 | Reading sets |
| 5 | Vocabulary flashcards and Progress charts |
| 6 | Listening with text-to-speech |
| 7 | Speaking, Talk role-play, shadowing and pronunciation |
| 8 | Full mock test |
