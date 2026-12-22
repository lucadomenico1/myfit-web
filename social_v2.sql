-- MyFit · funzioni con gli amici: profilo, schede condivise, sfide, reazioni
-- Si può eseguire più volte.

-- ---------------------------------------------------------------------
-- Reazioni: il "mi piace" ha un'emoji (❤️ per quelli già esistenti)
-- ---------------------------------------------------------------------
alter table public.likes add column if not exists emoji text not null default '❤️';
alter table public.likes drop constraint if exists likes_emoji_check;
alter table public.likes add constraint likes_emoji_check check (emoji in ('❤️', '💪', '🔥', '👏', '😮'));
drop policy if exists "cambia reazione" on public.likes;
create policy "cambia reazione" on public.likes for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_see_post(post_id));

-- ---------------------------------------------------------------------
-- Statistiche del profilo (una riga per persona): visibili a me e ai miei amici
-- data = { total, weeks: [8 numeri], streak, records: [{name, kg, reps, e1rm}] }
-- ---------------------------------------------------------------------
create table if not exists public.profile_stats (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.profile_stats enable row level security;
drop policy if exists "statistiche visibili" on public.profile_stats;
create policy "statistiche visibili" on public.profile_stats for select to authenticated
  using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id));
drop policy if exists "statistiche proprie" on public.profile_stats;
create policy "statistiche proprie" on public.profile_stats for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Schede condivise con gli amici (per copiarle)
-- items = [{name, primary, secondary, type, sets, reps, repsMax, rest}]
-- ---------------------------------------------------------------------
create table if not exists public.shared_templates (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id text not null,
  name text not null check (char_length(name) between 1 and 80),
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.shared_templates enable row level security;
drop policy if exists "schede visibili" on public.shared_templates;
create policy "schede visibili" on public.shared_templates for select to authenticated
  using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id));
drop policy if exists "schede proprie" on public.shared_templates;
create policy "schede proprie" on public.shared_templates for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Sfide tra amici
-- ---------------------------------------------------------------------
create table if not exists public.challenges (
  id bigint generated always as identity primary key,
  creator uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  metric text not null check (metric in ('workouts', 'volume', 'sets', 'minutes')),
  goal numeric check (goal is null or goal > 0),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 92)
);
create table if not exists public.challenge_members (
  challenge_id bigint not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'joined')),
  primary key (challenge_id, user_id)
);

-- Vero se l'utente partecipa (o è invitato) alla sfida
create or replace function public.in_challenge(cid bigint, uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.challenge_members m where m.challenge_id = cid and m.user_id = uid)
      or exists (select 1 from public.challenges c where c.id = cid and c.creator = uid)
$$;
-- Vero se a e b sono nella stessa sfida (per vedere i rispettivi progressi)
create or replace function public.share_challenge(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.challenge_members m1
    join public.challenge_members m2 on m1.challenge_id = m2.challenge_id
    where m1.user_id = a and m2.user_id = b
  )
$$;
-- Vero se chi chiama ha creato la sfida
create or replace function public.created_challenge(cid bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.challenges c where c.id = cid and c.creator = auth.uid())
$$;

alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;

drop policy if exists "sfide visibili" on public.challenges;
create policy "sfide visibili" on public.challenges for select to authenticated
  using (public.in_challenge(id, auth.uid()));
drop policy if exists "crea sfida" on public.challenges;
create policy "crea sfida" on public.challenges for insert to authenticated with check (creator = auth.uid());
drop policy if exists "modifica sfida" on public.challenges;
create policy "modifica sfida" on public.challenges for update to authenticated
  using (creator = auth.uid()) with check (creator = auth.uid());
drop policy if exists "elimina sfida" on public.challenges;
create policy "elimina sfida" on public.challenges for delete to authenticated using (creator = auth.uid());

drop policy if exists "partecipanti visibili" on public.challenge_members;
create policy "partecipanti visibili" on public.challenge_members for select to authenticated
  using (public.in_challenge(challenge_id, auth.uid()));
-- Chi crea la sfida si iscrive e invita solo i propri amici
drop policy if exists "invita" on public.challenge_members;
create policy "invita" on public.challenge_members for insert to authenticated
  with check (public.created_challenge(challenge_id)
    and (user_id = auth.uid() or (public.are_friends(auth.uid(), user_id) and status = 'invited')));
-- L'invitato accetta
drop policy if exists "accetta sfida" on public.challenge_members;
create policy "accetta sfida" on public.challenge_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Si esce da soli, oppure chi ha creato la sfida toglie qualcuno
drop policy if exists "esci dalla sfida" on public.challenge_members;
create policy "esci dalla sfida" on public.challenge_members for delete to authenticated
  using (user_id = auth.uid() or public.created_challenge(challenge_id));

-- ---------------------------------------------------------------------
-- Riepilogo di ogni allenamento (solo numeri, niente esercizi): per profilo e sfide
-- Visibile a me, ai miei amici e a chi è nella stessa sfida
-- ---------------------------------------------------------------------
create table if not exists public.workout_stats (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  workout_id text not null,
  finished_at timestamptz not null,
  minutes int not null default 0,
  sets int not null default 0,
  volume numeric not null default 0,
  primary key (user_id, workout_id)
);
create index if not exists workout_stats_user_time on public.workout_stats (user_id, finished_at);
alter table public.workout_stats enable row level security;
drop policy if exists "riepiloghi visibili" on public.workout_stats;
create policy "riepiloghi visibili" on public.workout_stats for select to authenticated
  using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id) or public.share_challenge(auth.uid(), user_id));
drop policy if exists "riepiloghi propri" on public.workout_stats;
create policy "riepiloghi propri" on public.workout_stats for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

notify pgrst, 'reload schema';
