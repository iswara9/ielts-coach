-- Run in Supabase: Dashboard > SQL Editor > New query > paste > Run. Safe to run again.
-- Every table has row-level security, so each signed-in person sees only their own rows.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  exam text not null default 'IELTS',
  explain_lang text not null default 'en' check (explain_lang in ('en', 'id')),
  daily_minutes int not null default 20,
  target_band numeric(2, 1),
  test_date date,
  updated_at timestamptz not null default now()
);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exam text not null default 'IELTS',
  section text not null,
  task_type text not null,
  prompt jsonb,          -- the question or task the AI generated
  answer jsonb,          -- your answer, essay text or transcript
  feedback jsonb,        -- scores and comments from the AI
  band numeric(2, 1),
  status text not null default 'draft' check (status in ('draft', 'grading', 'done', 'failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.saved_words (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  word text not null,
  meaning text,
  example text,
  source text,           -- e.g. 'Reading · Cities and Heat'
  due_at timestamptz not null default now(),
  interval_days int not null default 0,
  created_at timestamptz not null default now()
);

-- What each AI action used: one row per action (writing a set, grading, one Talk turn...),
-- failed ones included, with the cost from the OCTA price list at the time (added after phase 7).
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  attempt_id uuid references public.attempts (id) on delete set null,
  feature text not null,      -- grade, speaking, reading, listening, quiz, check, define, talk
  model text not null,
  requests int not null default 1,   -- more than 1 when the AI had to fix its answer
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_idr numeric(12, 2),    -- null for a model missing from the price list
  ok boolean not null default true,
  created_at timestamptz not null default now()
);

-- Which practice areas a row can belong to ('mock' is a full mock test, phase 8). Redefined here so new areas
-- reach databases created before them.
-- Parts of a mock test are normal rows whose prompt has a mock_id.
alter table public.attempts drop constraint if exists attempts_section_check;
alter table public.attempts add constraint attempts_section_check
  check (section in ('reading', 'listening', 'writing', 'speaking', 'talk', 'vocab', 'mock'));

alter table public.profiles enable row level security;
alter table public.attempts enable row level security;
alter table public.saved_words enable row level security;
alter table public.ai_usage enable row level security;

-- Newer Supabase projects no longer expose new tables to the API automatically.
-- Signed-in users get table access here; the policies below still limit them to their own rows.
-- Signed-out visitors (the anon role) get nothing. Safe to run again.
grant select, insert, update, delete on public.profiles, public.attempts, public.saved_words to authenticated;
grant select, insert, delete on public.ai_usage to authenticated;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own attempts" on public.attempts;
create policy "own attempts" on public.attempts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own words" on public.saved_words;
create policy "own words" on public.saved_words
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own usage" on public.ai_usage;
create policy "own usage" on public.ai_usage
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create index if not exists attempts_user_created on public.attempts (user_id, created_at desc);
create index if not exists words_user_due on public.saved_words (user_id, due_at);
create index if not exists usage_user_created on public.ai_usage (user_id, created_at desc);
create index if not exists usage_attempt on public.ai_usage (attempt_id);
