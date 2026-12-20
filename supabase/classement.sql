-- Classement en ligne de l'appli « Problèmes d'échecs » (Supabase / Postgres).
-- Lecture publique ; écriture uniquement via submit_score(), qui vérifie la
-- clé secrète propre à chaque profil (stockée hachée).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.scores (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 24),
  avatar text not null default '♟' check (char_length(avatar) <= 16),
  rating int not null default 0,
  peak int not null default 0,
  solved int not null default 0,
  best_streak int not null default 0,
  rush_180 int not null default 0,
  rush_300 int not null default 0,
  rush_survival int not null default 0,
  trophies int not null default 0,
  secret_hash text not null,
  updated_at timestamptz not null default now()
);

alter table public.scores enable row level security;

-- Tout le monde peut lire le classement… sauf la colonne secrète.
revoke all on public.scores from anon, authenticated;
grant select (id, name, avatar, rating, peak, solved, best_streak, rush_180, rush_300, rush_survival, trophies, updated_at)
  on public.scores to anon, authenticated;
drop policy if exists "lecture publique" on public.scores;
create policy "lecture publique" on public.scores for select using (true);

create index if not exists scores_rating_idx on public.scores (rating desc);
create index if not exists scores_solved_idx on public.scores (solved desc);

-- Enregistre ou met à jour le score d'un profil.
create or replace function public.submit_score(
  p_id uuid,
  p_secret text,
  p_name text,
  p_avatar text,
  p_rating int,
  p_peak int,
  p_solved int,
  p_best_streak int,
  p_rush_180 int,
  p_rush_300 int,
  p_rush_survival int,
  p_trophies int
) returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  h text;
  v_name text := left(coalesce(nullif(trim(p_name), ''), 'Joueur'), 24);
  v_avatar text := left(coalesce(p_avatar, '♟'), 16);
begin
  if p_secret is null or char_length(p_secret) < 16 then
    raise exception 'clé invalide';
  end if;
  select secret_hash into h from scores where id = p_id;
  if h is null then
    insert into scores (id, secret_hash, name, avatar, rating, peak, solved, best_streak, rush_180, rush_300, rush_survival, trophies)
    values (
      p_id, crypt(p_secret, gen_salt('bf')), v_name, v_avatar,
      greatest(0, least(p_rating, 4000)), greatest(0, least(p_peak, 4000)),
      greatest(0, least(p_solved, 1000000)), greatest(0, least(p_best_streak, 100000)),
      greatest(0, least(p_rush_180, 300)), greatest(0, least(p_rush_300, 300)),
      greatest(0, least(p_rush_survival, 1000)), greatest(0, least(p_trophies, 1000))
    );
  elsif h = crypt(p_secret, h) then
    update scores set
      name = v_name,
      avatar = v_avatar,
      rating = greatest(0, least(p_rating, 4000)),
      peak = greatest(0, least(p_peak, 4000)),
      solved = greatest(0, least(p_solved, 1000000)),
      best_streak = greatest(0, least(p_best_streak, 100000)),
      rush_180 = greatest(0, least(p_rush_180, 300)),
      rush_300 = greatest(0, least(p_rush_300, 300)),
      rush_survival = greatest(0, least(p_rush_survival, 1000)),
      trophies = greatest(0, least(p_trophies, 1000)),
      updated_at = now()
    where id = p_id;
  else
    raise exception 'clé invalide';
  end if;
end;
$$;

-- Retire un profil du classement.
create or replace function public.remove_score(p_id uuid, p_secret text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  delete from scores where id = p_id and secret_hash = crypt(p_secret, secret_hash);
end;
$$;

revoke all on function public.submit_score(uuid, text, text, text, int, int, int, int, int, int, int, int) from public;
revoke all on function public.remove_score(uuid, text) from public;
grant execute on function public.submit_score(uuid, text, text, text, int, int, int, int, int, int, int, int) to anon, authenticated;
grant execute on function public.remove_score(uuid, text) to anon, authenticated;
