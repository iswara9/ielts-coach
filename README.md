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
2. Buy a token package in the MyTelkomsel app. Basic is Rp100,000 for 100,000 OCTA Tokens. Grading one essay costs about Rp700–1,500, so that is roughly 70–140 graded essays.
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
   - optional: `AI_FAST_MODEL` (see *AI cost and cheaper models* below)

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

## Phase 3: Writing Task 2 with AI feedback

Grading costs money on every essay, so the server only grades for the emails you allow.

1. In `.env.local`, set `ALLOWED_EMAILS` to the email you sign in with (several: separate with commas).
2. **Vercel → Settings → Environment Variables**: add the same `ALLOWED_EMAILS`, then redeploy.
3. Optional but sensible: **Supabase → Authentication → Sign In / Providers → Email**, turn off **Allow new users to sign up** once your laptop and phone are signed in. Nobody else can then create an account on your app.

Then: **Practice → Task 2: essay**, pick a question, write, and tap **Get feedback**. Grading takes about a minute. The result is saved to your account, so it appears on both devices under **Your essays**, even if you leave the screen while it grades.

Limits: 50–900 words per essay, and 10 graded essays per 24 hours as a safety net against bugs.

How grading works: OCTA passes tools through to Claude but removes the `output_config` and `thinking` settings, so Claude records the grade by calling a `record_grade` tool, and the server checks every field (bands 0–9, list lengths) before saving. The overall band is the average of the four criteria rounded the IELTS way (.25 up to .5, .75 up to the next band).

## Phase 4: Reading sets

Nothing to set up: it uses the same AI key and `ALLOWED_EMAILS` as Writing.

**Practice → Reading**: choose the question types (mixed, matching headings, True/False/Not Given, or fill the gaps), optionally a topic, and tap **Make a new set**. The AI writes an original academic passage of about 850 words with 13–14 questions; this takes about a minute, sometimes two. Then you have 20 minutes, a third of the real test. On a laptop the passage and questions sit side by side; on the phone switch between them with the tabs. Answers in progress are kept on the device.

**Check answers** marks them in the app (no AI call, so no cost) and shows your score, a rough band, and for every question the right answer, an explanation (in Bahasa Indonesia if chosen in Settings) and the sentence in the passage that decides it. Sets stay under **Your reading sets** on both devices; you can retake any of them for free.

Cost and limits: a new set costs roughly Rp2,000–2,500 of OCTA tokens (more than grading an essay, because the AI writes a lot). 10 new sets per 24 hours.

How the answer key is kept honest: before a set is saved, the server checks it against the passage. Every TRUE/FALSE answer must quote its evidence word for word, every gap answer must be copied from the passage within the word limit, and every paragraph needs exactly one heading. If anything fails, Claude is told what to fix and tries again. Gap answers are marked like the real test: capitals and a leading "the/a" are ignored, but going over the word limit is wrong. The answer key is stored with the set in your account, so it is visible in the database: fine for a personal practice app.

## Phase 5: Vocabulary and Progress

One step: **run `supabase/schema.sql` again** (Supabase → SQL Editor → paste → Run). It lets the database store word quizzes; everything else is unchanged and your data stays. Flashcards and Progress make no AI calls, so they cost nothing; the word quiz does (below).

**Saving words.** Tap **Save** next to a word in your Writing feedback, or type a word under **Save a word from this passage** after a Reading set (the sentence it appears in is kept as the example). You can also add words yourself on the **Vocabulary** tab. The same word is never saved twice.

**Flashcards.** Vocabulary → **Start review** shows each due word; say the meaning, tap **Show meaning**, then grade yourself. The buttons show when the word comes back: *Again* (10 minutes), *Hard*, *Good* (1 day, then 3, 8, 20 days…) or *Easy* (longer). Words fall due at midnight, so "tomorrow" means any time tomorrow. Home shows how many words are waiting.

**Advanced word quiz.** Vocabulary → **Advanced word quiz**: choose C1, C2 or a mix. The AI picks 10 words useful for IELTS that you have not met before (not in earlier quizzes or your saved words, including other forms of them) and writes four meanings for each. After each guess you see the right meaning, an Indonesian equivalent, an example, common collocations and a usage tip, with a **Save** button for your flashcards. Then **Now use them**: write your own sentence with any of the words and tap **Check my sentences**; the AI rates each one (Good / Almost / Try again), explains why and suggests a better version. Only new or changed sentences are sent, up to 3 checks per quiz. A quiz costs about Rp1,000–1,500 and takes about a minute; a sentence check is cheaper. 15 quizzes per 24 hours. CEFR levels are the AI's judgement, a good guide rather than an official list.

**Progress tab.** Your estimated band for Writing and Reading (the average of your last three results, to the nearest half band), a chart of bands over time with your target as a dashed line, and *Where to focus*: your reading accuracy per question type and your average Writing criteria over the last five essays, with the weakest of each named. Per-type reading accuracy counts sets finished from phase 5 on.

## Phase 6: Listening

Nothing to set up: it uses the same AI key, and the audio comes from the voices built into your phone and laptop (no extra key, no cost). Tap **▶ Test voices** on the Listening page to hear them. On Android, more natural voices can be downloaded in **Settings → Text-to-speech → Speech services by Google → Install voice data** (choose English UK, Australia, US).

**Practice → Listening**: choose a part (1: form filling, 2: everyday talk, 3: academic discussion, 4: lecture) and optionally a topic, then **Make a new part**. The AI writes a script with typical IELTS traps (spelled names, changed details, options discussed and rejected) and 10 questions; this takes about 2–3 minutes. Each speaker gets their own voice, with British and Australian accents where the device has them.

Before starting, choose **Test** (the audio plays once, as in the exam) or **Practice** (pause, go back a line, slow down to 0.8×). Read the questions first, then press play. **Check answers** marks them in the app and shows your score, a rough band, an explanation for each question, and the transcript with each answer's line marked: tap any line to hear it again. You can retake a part for free.

Cost and limits: a new part costs roughly Rp3,000–4,000 of OCTA tokens, the most of any feature, because the AI plans the script, traps and question order carefully. 10 new parts per 24 hours.

How the answer key is kept honest: every gap answer must be said in the script exactly as written and fit the word limit, every answer must quote the line it comes from, and the questions must follow the order of the audio. If anything fails, Claude is told what to fix and tries again. Device voices are clear but less natural than real IELTS recordings, so also practise with official materials.

## Phase 7: Speaking, Talk, shadowing and sounds

Nothing new to set up if you ran `supabase/schema.sql` again in phase 5 (it already allows the `speaking` and `talk` sections). Speech recognition needs **Chrome** (Android or Mac) or **Safari**, and an internet connection: the browser sends your voice to Google or Apple to turn it into text. Allow the microphone the first time you're asked.

**Practice → Speaking**: choose Part 1, Part 2, Part 3 or the full test. The examiner reads each question aloud with a device voice, then your microphone switches on; tap the red button when you have finished (answers also stop by themselves after 45 s in Part 1, 2 minutes in Part 2 and 75 s in Part 3). In Part 2 you see the cue card, get one minute to prepare with a notes box, then speak. After each answer you see what the app heard and can answer again. At the end the AI grades **Fluency and Coherence, Lexical Resource, and Grammatical Range and Accuracy** from the transcript, with words per minute and long pauses for each answer, and gives better versions of your answers and useful phrases to save; the band also appears on the Progress tab. The AI cannot hear you, so **Pronunciation is not scored**: the band is the IELTS-rounded average of the other three, and odd words the recogniser may have misheard are listed as hints. An unfinished test is kept on the device, so you can continue later.

**Talk tab**: everyday role-plays (coffee shop, supermarket, pharmacy, train station, hotel, restaurant, doctor, renting a flat, sports shop, small talk with a classmate). The other person speaks with a device voice; you answer by voice or by typing. After each of your turns you get a short tip and a more natural way to say it, and at the end a summary with phrases to save.

**Shadowing** (in Talk): listen to a sentence, say it straight after, and see which words were heard correctly. Sets cover speaking-test phrases, word endings, *th*, *v/f/w*, word stress and linking. **Sounds**: minimal pairs (ship/sheep, think/sink, very/ferry, right/light...). *Hear it* plays one word and you choose which; *Say it* checks whether the recogniser heard the word you meant. Best scores stay on the device.

Cost and limits: a Talk turn costs about Rp50 (20 conversations a day, 20 turns each); grading a speaking test costs roughly Rp1,000–2,000 and takes about a minute (10 a day). Shadowing and Sounds use no AI and cost nothing. Speech recognition is a guide, not an examiner: it can fix your grammar or mishear accents, so treat word-by-word results as hints.

## Phase 8: Full mock test

Run `supabase/schema.sql` again once (it allows the `mock` section; safe to rerun).

**Practice → Full mock test**: all four sections in exam order, about two and a half hours, with breaks allowed between sections.

1. **Getting ready.** The AI writes 4 Listening parts and 3 Reading passages at the same time, usually in 2–4 minutes. Listening can start as soon as its parts are ready; Reading keeps being written meanwhile. A part that fails shows **Try again**.
2. **Listening**: the 4 parts in a row, test mode only (each recording plays once).
3. **Reading**: 3 passages on one 60-minute clock. When time runs out, the answers you have go in, even if the app was closed (they are saved on the device as you type).
4. **Writing**: a Task 2 essay, 40 minutes. It is graded in the background while you go on.
5. **Speaking**: the full test (Parts 1–3). Also graded in the background.

The result shows a band for each section and the overall band (the average, rounded the IELTS way: .25 up to .5, .75 up to the next band). Listening and Reading use the 40-question conversion tables; tap a part to review its answers and explanations. If a grade fails or never arrives, **Send again** resends the essay or answers saved on the device, or **Finish without it** closes the mock without an overall band.

Not included: Writing Task 1. In the real test Writing is 60 minutes for both tasks and Task 2 counts double, so here the Writing band is your Task 2 band. Speaking has no Pronunciation score (see phase 7). Treat the overall band as a practice estimate.

The mock's parts do not appear in the Reading, Listening, Writing and Speaking lists; open them from the mock. Mock results get their own tile on Progress. Cost: about Rp4,000–5,000 per mock with `AI_FAST_MODEL=claude-haiku-5-5` (measured: a Listening part ≈ Rp200, a Reading set ≈ Rp140, both passing every check on the first try), or about Rp20,000–25,000 if everything uses Sonnet.

**Vocabulary: meanings by AI.** Save a word without a meaning (from a Reading passage, or with **Add a word**) and the AI adds a short definition, the Indonesian word when explanations are in Indonesian, and an example, choosing the sense from the sentence you saved it from. Older words without a meaning get a **Fill in with AI** button on the Vocabulary page (20 words per request, about Rp1 per word with Haiku). It only fills empty fields, never what you wrote.

---

## AI cost and cheaper models

**Seeing what you spend.** Run `supabase/schema.sql` again in the Supabase SQL Editor once (it adds the `ai_usage` table; safe to rerun). From then on every AI action is recorded: each Reading or Listening set, each graded essay or speaking test, each quiz and sentence check, each Talk turn, failed attempts included. **Progress → AI cost this month → Details** shows totals for today, this month, the last 30 days or all time, the cost per practice type, and every action with its model and tokens. Each Reading, Listening, Writing and Speaking result also shows its own cost under the score. Costs use the OCTA price list (1 OCTA token ≈ Rp1) before promotions, so the OCTA dashboard can show slightly less. Practice done before the table existed is not included. When OCTA changes its prices, update `PRICES` in `api/_lib/usage.ts`.

**Using a cheaper model.** Claude Haiku 5.5 costs about 20× less than Sonnet 5.5 on OCTA (Rp1,575 / Rp7,875 per million input / output tokens, against Rp31,500 / Rp157,500).

1. In the OCTA dashboard, attach `claude-haiku-5-5` to your key, next to `claude-sonnet-5-5`.
2. In Vercel → Settings → Environment Variables, add `AI_FAST_MODEL` = `claude-haiku-5-5`, then redeploy (Deployments → ⋯ → Redeploy). Add it to `.env.local` too for local runs.

Reading and Listening sets, word quizzes, sentence checks, word meanings and Talk then use Haiku. The app checks those answer keys itself and asks for fixes, so mistakes are caught (Haiku may need a fix-up retry more often; the Costs page shows when it does). Grading Writing and Speaking stays on `OCTA_MODEL`, because a band score depends most on the model's judgement. To move one feature on its own, set `AI_MODEL_<FEATURE>`, for example `AI_MODEL_GRADE=claude-haiku-5-5` to try Haiku for essay grading, or `AI_MODEL_LISTENING=claude-sonnet-5-5` to keep Sonnet for Listening. Remove the variable to go back.

---

## Project map

| Path | What it is |
| --- | --- |
| `src/components/Layout.tsx` | Bottom tabs on phone, sidebar on laptop |
| `src/pages/` | Home, Practice, Settings, Sign-in, Welcome, Vocabulary, Progress, Talk |
| `src/lib/settings.tsx` | Settings on the device, synced with your Supabase profile when signed in |
| `src/lib/profile.ts` | Settings fields, and the rule for which copy wins when the laptop and phone differ |
| `src/pages/Welcome.tsx` | First-time setup: target band, test date, explanation language |
| `src/components/SettingFields.tsx` | Band, date and language pickers shared by Welcome and Settings |
| `src/lib/auth.tsx`, `src/lib/supabase.ts` | Email sign-in and the database client |
| `src/index.css` | Design tokens from the green revamp |
| `api/ping.ts` | First server function; makes one tiny real AI request so Setup check proves the key works |
| `api/_lib/ai.ts` | Picks the AI provider (OCTA or Anthropic) from env vars; every AI call goes through it |
| `api/grade.ts` | POST /api/grade: checks the sign-in and allowlist, grades the essay, saves it to `attempts` |
| `api/_lib/grading.ts` | The examiner instructions and the `record_grade` tool call, with one retry |
| `api/_lib/feedback.ts` | The feedback shape (zod), used to check Claude's answer; the app imports only its types |
| `api/_lib/supabase.ts` | Identifies the signed-in user and talks to the database as them, so row-level security applies |
| `src/lib/writing.ts` | The 12 Task 2 questions, drafts saved on the device, and calls to /api/grade |
| `src/pages/Writing*.tsx` | Choose a question, write with a timer and word count, read the feedback |
| `api/reading.ts` | POST /api/reading: checks the sign-in and allowlist, has the AI write a set, saves it to `attempts` |
| `api/_lib/reading.ts` | The reading-set shape (zod), the writer instructions, and the checks on the answer key |
| `src/lib/reading.ts` | Topics, marking, the score-to-band table, answers in progress saved on the device |
| `src/pages/Reading*.tsx` | Choose question types, take the set with a timer, see answers with explanations |
| `src/lib/attempts.ts` | Helpers shared by Writing and Reading |
| `src/lib/vocab.ts`, `src/lib/schedule.ts` | Saved words, and the spaced-repetition rule for when each comes back |
| `src/pages/Vocabulary.tsx`, `src/components/SaveWord.tsx` | Flashcard review, the word list, and the Save buttons on Writing and Reading |
| `src/lib/progress.ts`, `src/pages/Progress.tsx` | Band estimates and weakest areas from your finished attempts |
| `api/vocab.ts`, `api/_lib/vocabquiz.ts` | POST /api/vocab: writes a C1–C2 quiz (checked: unseen words, four distinct options, the word in its example; options shuffled on the server) and checks your sentences |
| `src/lib/quiz.ts`, `src/pages/VocabQuiz.tsx` | Taking the quiz, the results, and writing your own sentences |
| `api/listening.ts`, `api/_lib/listening.ts` | POST /api/listening: has the AI write a listening part and checks its answer key against the script |
| `api/_lib/toolcall.ts` | Shared by quiz and listening: one AI request answered through a tool, checked, with fix-up retries |
| `src/lib/speech.ts`, `src/lib/useVoices.ts` | Picks a device voice per speaker and plays the script line by line (pause, replay, speed) |
| `src/lib/listening.ts`, `src/pages/Listening*.tsx` | Topics, marking, the Listening band table; choose a part, listen and answer, see the transcript |
| `api/speaking.ts`, `api/_lib/speaking.ts` | POST /api/speaking: grades a speaking test from its transcript (3 criteria, no Pronunciation band) |
| `api/talk.ts`, `api/_lib/talk.ts`, `api/_lib/scenarios.ts` | POST /api/talk: the next line of a role-play, with a tip on your last turn |
| `src/lib/recognition.ts`, `src/lib/useListener.ts`, `src/components/Mic.tsx` | Speech-to-text: keeps listening through short pauses, counts long pauses, compares words for shadowing |
| `src/lib/speakingBank.ts`, `src/lib/speaking.ts`, `src/pages/Speaking*.tsx` | Questions and cue cards, the test with the examiner's voice, and the feedback |
| `src/lib/talk.ts`, `src/pages/Talk*.tsx` | Choose a role-play and hold the conversation |
| `src/lib/drills.ts`, `src/pages/Shadowing.tsx`, `src/pages/Sounds.tsx` | Shadowing sentences and minimal pairs, with best scores on the device |
| `src/components/Charts.tsx` | The band-over-time line chart and the bar lists, drawn in SVG without a chart library |
| `src/lib/mock.ts`, `src/pages/Mock*.tsx` | The mock test: its plan, which stage you are at, scoring, and the screens around the reused section tests |
| `api/_lib/usage.ts`, `src/lib/usage.ts`, `src/pages/Costs.tsx` | Token counts and the OCTA price list; the AI costs page and the cost line on results |
| `supabase/schema.sql` | Tables: profiles, attempts, saved_words, ai_usage, all private per user |

## Next phases

| Phase | What |
| --- | --- |
| 2 ✓ | Save Settings to Supabase so both devices share them; first-time setup (target band, test date) |
| 3 ✓ | IELTS Writing Task 2 with AI grading through `/api/grade`, Grading and Feedback screens |
| 4 ✓ | Reading practice sets written by AI, with checked answer keys, marking and explanations |
| 5 ✓ | Vocabulary flashcards with spaced repetition, C1–C2 word quizzes with sentence feedback, Progress charts and weakest areas |
| 6 ✓ | Listening parts 1–4 written by AI, read aloud by the device's voices, with test and practice modes |
| 7 ✓ | Speaking test with AI feedback, Talk role-plays, shadowing and minimal-pair pronunciation drills |
| 8 ✓ | Full mock test: all four sections in exam order with an overall band; AI-written meanings for saved words |
