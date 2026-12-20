-- Parties en ligne et duels de problèmes (Supabase / Postgres).
-- Lecture publique de l'état des parties (diffusé en temps réel) ; toutes les
-- écritures passent par les fonctions ci-dessous, qui vérifient la clé secrète
-- du joueur (stockée hachée dans une table illisible).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.games (
  id text primary key,
  kind text not null check (kind in ('game', 'battle')),
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  p1_name text not null,
  p1_avatar text not null,
  p2_name text,
  p2_avatar text,
  p1_color text not null default 'w' check (p1_color in ('w', 'b')),
  -- partie
  base_ms int,
  inc_ms int not null default 0,
  moves text[] not null default '{}',
  w_ms int,
  b_ms int,
  turn_started timestamptz,
  result text,
  reason text,
  draw_offer text,
  rematch_req int,
  rematch_id text,
  -- duel de problèmes
  duration int,
  start_at timestamptz,
  p1_score int not null default 0,
  p1_errors int not null default 0,
  p1_done boolean not null default false,
  p2_score int not null default 0,
  p2_errors int not null default 0,
  p2_done boolean not null default false,
  winner int
);

create table if not exists public.game_keys (
  game_id text primary key references public.games(id) on delete cascade,
  p1_hash text not null,
  p2_hash text
);

create table if not exists public.battle_sets (
  game_id text primary key references public.games(id) on delete cascade,
  puzzles jsonb not null
);

alter table public.games enable row level security;
alter table public.game_keys enable row level security;
alter table public.battle_sets enable row level security;

revoke all on public.games, public.game_keys, public.battle_sets from anon, authenticated;
grant select on public.games, public.battle_sets to anon, authenticated;

drop policy if exists "lecture publique" on public.games;
create policy "lecture publique" on public.games for select using (true);
drop policy if exists "lecture publique" on public.battle_sets;
create policy "lecture publique" on public.battle_sets for select using (true);

-- Diffusion en temps réel des changements de parties.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'games') then
    alter publication supabase_realtime add table public.games;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Outils internes
-- ---------------------------------------------------------------------------

-- 1 = joueur 1, 2 = joueur 2, 0 = inconnu.
create or replace function public._seat(p_id text, p_secret text) returns int
language sql stable security definer set search_path = public, extensions as $$
  select coalesce((
    select case
      when k.p1_hash = crypt(p_secret, k.p1_hash) then 1
      when k.p2_hash is not null and k.p2_hash = crypt(p_secret, k.p2_hash) then 2
      else 0 end
    from game_keys k where k.game_id = p_id), 0);
$$;

create or replace function public._state(g public.games, p_seat int default 0) returns jsonb
language sql stable as $$
  select to_jsonb(g) || jsonb_build_object('now', floor(extract(epoch from clock_timestamp()) * 1000), 'seat', p_seat);
$$;

create or replace function public._new_id() returns text
language plpgsql volatile as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v text;
begin
  loop
    v := '';
    for i in 1..6 loop
      v := v || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from games where id = v);
  end loop;
  return v;
end;
$$;

-- Fin d'une partie : couleur du gagnant ('w', 'b') ou null pour nulle.
create or replace function public._finish(g inout public.games, p_winner text, p_reason text)
language plpgsql as $$
begin
  g.status := 'over';
  g.result := case p_winner when 'w' then '1-0' when 'b' then '0-1' else '1/2-1/2' end;
  g.reason := p_reason;
  g.draw_offer := null;
  g.updated_at := now();
end;
$$;

-- Le joueur au trait a-t-il dépassé son temps ? (met à jour la partie)
create or replace function public._check_flag(g inout public.games)
language plpgsql as $$
declare
  ply int := coalesce(array_length(g.moves, 1), 0);
  turn text := case when ply % 2 = 0 then 'w' else 'b' end;
  elapsed int;
begin
  if g.kind <> 'game' or g.status <> 'playing' or g.base_ms is null or ply < 2 then return; end if;
  elapsed := floor(extract(epoch from (now() - g.turn_started)) * 1000);
  if turn = 'w' and g.w_ms - elapsed <= 0 then
    g.w_ms := 0;
    g := public._finish(g, 'b', 'temps');
  elsif turn = 'b' and g.b_ms - elapsed <= 0 then
    g.b_ms := 0;
    g := public._finish(g, 'w', 'temps');
  end if;
end;
$$;

-- Fin d'un duel : temps écoulé, les deux ont fini, ou celui qui reste a dépassé l'autre.
create or replace function public._check_battle(g inout public.games)
language plpgsql as $$
begin
  if g.kind <> 'battle' or g.status <> 'playing' or g.start_at is null then return; end if;
  if now() >= g.start_at + make_interval(secs => g.duration + 3)
     or (g.p1_done and g.p2_done)
     or (g.p1_done and g.p2_score > g.p1_score)
     or (g.p2_done and g.p1_score > g.p2_score) then
    g.status := 'over';
    g.winner := case when g.p1_score > g.p2_score then 1 when g.p2_score > g.p1_score then 2 else 0 end;
    g.updated_at := now();
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fonctions publiques
-- ---------------------------------------------------------------------------

create or replace function public.create_game(
  p_kind text, p_secret text, p_name text, p_avatar text,
  p_color text default 'r', p_base_ms int default null, p_inc_ms int default 0,
  p_duration int default 180, p_puzzles jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g games;
begin
  if p_secret is null or char_length(p_secret) < 16 then raise exception 'clé invalide'; end if;
  if p_kind not in ('game', 'battle') then raise exception 'type inconnu'; end if;
  delete from games where updated_at < now() - interval '3 days';
  g.id := _new_id();
  g.kind := p_kind;
  g.p1_name := left(coalesce(nullif(trim(p_name), ''), 'Joueur'), 24);
  g.p1_avatar := left(coalesce(p_avatar, '♟'), 16);
  g.p1_color := case when p_color in ('w', 'b') then p_color when random() < 0.5 then 'w' else 'b' end;
  if p_kind = 'game' then
    g.base_ms := case when coalesce(p_base_ms, 0) > 0 then least(p_base_ms, 3 * 3600 * 1000) end;
    g.inc_ms := greatest(0, least(coalesce(p_inc_ms, 0), 180000));
    g.w_ms := g.base_ms;
    g.b_ms := g.base_ms;
  else
    if p_puzzles is null or jsonb_typeof(p_puzzles) <> 'array' or jsonb_array_length(p_puzzles) < 10
       or pg_column_size(p_puzzles) > 400000 then
      raise exception 'problèmes invalides';
    end if;
    g.duration := greatest(30, least(coalesce(p_duration, 180), 600));
  end if;
  insert into games (id, kind, p1_name, p1_avatar, p1_color, base_ms, inc_ms, w_ms, b_ms, duration)
  values (g.id, g.kind, g.p1_name, g.p1_avatar, g.p1_color, g.base_ms, coalesce(g.inc_ms, 0), g.w_ms, g.b_ms, g.duration)
  returning * into g;
  insert into game_keys (game_id, p1_hash) values (g.id, crypt(p_secret, gen_salt('bf')));
  if p_kind = 'battle' then
    insert into battle_sets (game_id, puzzles) values (g.id, p_puzzles);
  end if;
  return _state(g, 1);
end;
$$;

create or replace function public.get_game(p_id text, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g games;
begin
  select * into g from games where id = upper(p_id) for update;
  if not found then raise exception 'partie introuvable'; end if;
  if g.status = 'playing' then
    g := _check_flag(g);
    g := _check_battle(g);
    if g.status = 'over' then
      update games set status = g.status, result = g.result, reason = g.reason, draw_offer = g.draw_offer,
        w_ms = g.w_ms, b_ms = g.b_ms, winner = g.winner, updated_at = g.updated_at where id = g.id;
    end if;
  end if;
  return _state(g, case when p_secret is null then 0 else _seat(g.id, p_secret) end);
end;
$$;

create or replace function public.join_game(p_id text, p_secret text, p_name text, p_avatar text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g games;
  s int;
begin
  if p_secret is null or char_length(p_secret) < 16 then raise exception 'clé invalide'; end if;
  select * into g from games where id = upper(p_id) for update;
  if not found then raise exception 'partie introuvable'; end if;
  s := _seat(g.id, p_secret);
  if s > 0 or g.status <> 'waiting' then
    return _state(g, s); -- déjà dans la partie, ou spectateur
  end if;
  update games set
    p2_name = left(coalesce(nullif(trim(p_name), ''), 'Joueur'), 24),
    p2_avatar = left(coalesce(p_avatar, '♟'), 16),
    status = 'playing',
    turn_started = case when kind = 'game' then now() end,
    start_at = case when kind = 'battle' then now() + interval '4 seconds' end,
    updated_at = now()
  where id = g.id returning * into g;
  update game_keys set p2_hash = crypt(p_secret, gen_salt('bf')) where game_id = g.id;
  return _state(g, 2);
end;
$$;

create or replace function public.play_move(p_id text, p_secret text, p_ply int, p_uci text,
  p_result text default null, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g games;
  s int;
  color text;
  ply int;
  elapsed int;
  left_ms int;
begin
  select * into g from games where id = upper(p_id) for update;
  if not found then raise exception 'partie introuvable'; end if;
  s := _seat(g.id, p_secret);
  if s = 0 then raise exception 'tu ne joues pas dans cette partie'; end if;
  if g.kind <> 'game' or g.status <> 'playing' then return _state(g, s) || '{"ok":false}'; end if;
  color := case when (s = 1) = (g.p1_color = 'w') then 'w' else 'b' end;
  ply := coalesce(array_length(g.moves, 1), 0);
  if p_ply <> ply or color <> (case when ply % 2 = 0 then 'w' else 'b' end)
     or p_uci !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then
    return _state(g, s) || '{"ok":false}';
  end if;
  if g.base_ms is not null and ply >= 2 then
    elapsed := floor(extract(epoch from (now() - g.turn_started)) * 1000);
    left_ms := (case color when 'w' then g.w_ms else g.b_ms end) - elapsed;
    if left_ms <= 0 then
      if color = 'w' then g.w_ms := 0; else g.b_ms := 0; end if;
      g := _finish(g, case color when 'w' then 'b' else 'w' end, 'temps');
      update games set status = g.status, result = g.result, reason = g.reason, draw_offer = null,
        w_ms = g.w_ms, b_ms = g.b_ms, updated_at = g.updated_at where id = g.id;
      return _state(g, s) || '{"ok":false}';
    end if;
    left_ms := left_ms + g.inc_ms;
    if color = 'w' then g.w_ms := left_ms; else g.b_ms := left_ms; end if;
  end if;
  g.moves := g.moves || p_uci;
  g.turn_started := now();
  g.updated_at := now();
  if g.draw_offer is distinct from color then g.draw_offer := null; end if;
  if p_result in ('1-0', '0-1', '1/2-1/2') then
    g := _finish(g, case p_result when '1-0' then 'w' when '0-1' then 'b' end,
                 coalesce(left(p_reason, 20), 'mat'));
  end if;
  update games set moves = g.moves, turn_started = g.turn_started, w_ms = g.w_ms, b_ms = g.b_ms,
    draw_offer = g.draw_offer, status = g.status, result = g.result, reason = g.reason, updated_at = g.updated_at
  where id = g.id;
  return _state(g, s) || '{"ok":true}';
end;
$$;

create or replace function public.game_action(p_id text, p_secret text, p_action text, p_puzzles jsonb default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g games;
  n games;
  s int;
  color text;
  other text;
  ply int;
  k game_keys;
begin
  select * into g from games where id = upper(p_id) for update;
  if not found then raise exception 'partie introuvable'; end if;
  s := _seat(g.id, p_secret);
  if s = 0 then raise exception 'tu ne joues pas dans cette partie'; end if;
  color := case when (s = 1) = (g.p1_color = 'w') then 'w' else 'b' end;
  other := case color when 'w' then 'b' else 'w' end;
  ply := coalesce(array_length(g.moves, 1), 0);
  g := _check_flag(g);

  if p_action = 'abort' then
    if g.status = 'waiting' or (g.status = 'playing' and g.kind = 'game' and ply < 2) then
      g.status := 'over'; g.reason := 'annulée'; g.updated_at := now();
    end if;
  elsif p_action = 'resign' and g.status = 'playing' then
    if g.kind = 'game' then
      g := _finish(g, other, 'abandon');
    else
      if s = 1 then g.p1_done := true; else g.p2_done := true; end if;
      g.status := 'over'; g.reason := 'abandon'; g.winner := 3 - s; g.updated_at := now();
    end if;
  elsif p_action = 'draw' and g.status = 'playing' and g.kind = 'game' then
    if g.draw_offer = other then
      g := _finish(g, null, 'accord');
    elsif ply >= 2 then
      g.draw_offer := color; g.updated_at := now();
    end if;
  elsif p_action = 'decline' and g.draw_offer = other then
    g.draw_offer := null; g.updated_at := now();
  elsif p_action = 'rematch' and g.status = 'over' and g.p2_name is not null and g.rematch_id is null then
    if g.rematch_req = 3 - s and (g.kind = 'game' or p_puzzles is not null) then
      -- Les deux veulent la revanche : nouvelle partie, couleurs inversées.
      select * into k from game_keys where game_id = g.id;
      n.id := _new_id();
      insert into games (id, kind, status, p1_name, p1_avatar, p2_name, p2_avatar, p1_color,
        base_ms, inc_ms, w_ms, b_ms, turn_started, duration, start_at)
      values (n.id, g.kind, 'playing', g.p1_name, g.p1_avatar, g.p2_name, g.p2_avatar,
        case g.p1_color when 'w' then 'b' else 'w' end,
        g.base_ms, g.inc_ms, g.base_ms, g.base_ms,
        case when g.kind = 'game' then now() end, g.duration,
        case when g.kind = 'battle' then now() + interval '4 seconds' end);
      insert into game_keys (game_id, p1_hash, p2_hash) values (n.id, k.p1_hash, k.p2_hash);
      if g.kind = 'battle' then
        if jsonb_typeof(p_puzzles) <> 'array' or jsonb_array_length(p_puzzles) < 10 or pg_column_size(p_puzzles) > 400000 then
          raise exception 'problèmes invalides';
        end if;
        insert into battle_sets (game_id, puzzles) values (n.id, p_puzzles);
      end if;
      g.rematch_id := n.id; g.updated_at := now();
    elsif g.rematch_req is null then
      g.rematch_req := s; g.updated_at := now();
    end if;
  end if;

  update games set status = g.status, result = g.result, reason = g.reason, draw_offer = g.draw_offer,
    w_ms = g.w_ms, b_ms = g.b_ms, rematch_req = g.rematch_req, rematch_id = g.rematch_id,
    p1_done = g.p1_done, p2_done = g.p2_done, winner = g.winner, updated_at = g.updated_at
  where id = g.id;
  return _state(g, s);
end;
$$;

create or replace function public.battle_progress(p_id text, p_secret text, p_score int, p_errors int, p_done boolean)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  g games;
  s int;
begin
  select * into g from games where id = upper(p_id) for update;
  if not found then raise exception 'partie introuvable'; end if;
  s := _seat(g.id, p_secret);
  if s = 0 then raise exception 'tu ne joues pas dans cette partie'; end if;
  if g.kind = 'battle' and g.status = 'playing' and now() >= g.start_at then
    if s = 1 then
      g.p1_score := greatest(g.p1_score, least(coalesce(p_score, 0), 500));
      g.p1_errors := greatest(g.p1_errors, least(coalesce(p_errors, 0), 3));
      g.p1_done := g.p1_done or coalesce(p_done, false) or g.p1_errors >= 3;
    else
      g.p2_score := greatest(g.p2_score, least(coalesce(p_score, 0), 500));
      g.p2_errors := greatest(g.p2_errors, least(coalesce(p_errors, 0), 3));
      g.p2_done := g.p2_done or coalesce(p_done, false) or g.p2_errors >= 3;
    end if;
    g.updated_at := now();
    g := _check_battle(g);
    update games set p1_score = g.p1_score, p1_errors = g.p1_errors, p1_done = g.p1_done,
      p2_score = g.p2_score, p2_errors = g.p2_errors, p2_done = g.p2_done,
      status = g.status, winner = g.winner, updated_at = g.updated_at
    where id = g.id;
  end if;
  return _state(g, s);
end;
$$;

revoke all on function public._seat(text, text) from public, anon, authenticated;
revoke all on function public._state(public.games, int) from public, anon, authenticated;
revoke all on function public._new_id() from public, anon, authenticated;
revoke all on function public._finish(public.games, text, text) from public, anon, authenticated;
revoke all on function public._check_flag(public.games) from public, anon, authenticated;
revoke all on function public._check_battle(public.games) from public, anon, authenticated;

revoke all on function public.create_game(text, text, text, text, text, int, int, int, jsonb) from public;
revoke all on function public.get_game(text, text) from public;
revoke all on function public.join_game(text, text, text, text) from public;
revoke all on function public.play_move(text, text, int, text, text, text) from public;
revoke all on function public.game_action(text, text, text, jsonb) from public;
revoke all on function public.battle_progress(text, text, int, int, boolean) from public;
grant execute on function public.create_game(text, text, text, text, text, int, int, int, jsonb) to anon, authenticated;
grant execute on function public.get_game(text, text) to anon, authenticated;
grant execute on function public.join_game(text, text, text, text) to anon, authenticated;
grant execute on function public.play_move(text, text, int, text, text, text) to anon, authenticated;
grant execute on function public.game_action(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.battle_progress(text, text, int, int, boolean) to anon, authenticated;
