-- Notifiche push a fine recupero (web app su iPhone)
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "iscrizioni proprie" on public.push_subscriptions;
create policy "iscrizioni proprie" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.rest_alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fire_at timestamptz not null,
  title text not null default 'Recupero finito' check (length(title) <= 80),
  body text not null default '' check (length(body) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists rest_alarms_fire_at on public.rest_alarms (fire_at);
alter table public.rest_alarms enable row level security;
drop policy if exists "sveglie proprie" on public.rest_alarms;
create policy "sveglie proprie" on public.rest_alarms for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and fire_at < now() + interval '15 minutes');

-- Chiavi VAPID: le crea la funzione al primo avvio; nessuno le può leggere tranne il server
create table if not exists public.vapid_keys (
  id int primary key,
  public_key text not null,
  private_key text not null
);
alter table public.vapid_keys enable row level security;
revoke all on public.vapid_keys from anon, authenticated;

-- Ogni minuto la funzione controlla le sveglie del minuto successivo
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('rest-push') where exists (select 1 from cron.job where jobname = 'rest-push');
select cron.schedule('rest-push', '* * * * *', $$
  select net.http_post(
    url := 'https://jwezwufbzvidtdaldwdg.supabase.co/functions/v1/rest-push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  )
$$);
