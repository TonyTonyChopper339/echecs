-- Fiches joueurs du classement : nombre de problèmes, courbe des points et
-- derniers problèmes joués (lisibles par tous, écrits via submit_score2).

alter table public.scores
  add column if not exists games int not null default 0,
  add column if not exists curve jsonb not null default '[]',
  add column if not exists recent jsonb not null default '[]';

grant select (games, curve, recent) on public.scores to anon, authenticated;

create or replace function public.submit_score2(
  p_id uuid, p_secret text, p_name text, p_avatar text,
  p_rating int, p_peak int, p_solved int, p_best_streak int,
  p_rush_180 int, p_rush_300 int, p_rush_survival int, p_trophies int,
  p_games int, p_curve jsonb, p_recent jsonb
) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if jsonb_typeof(coalesce(p_curve, '[]')) <> 'array' or pg_column_size(p_curve) > 20000 then
    raise exception 'courbe invalide';
  end if;
  if jsonb_typeof(coalesce(p_recent, '[]')) <> 'array' or pg_column_size(p_recent) > 30000 then
    raise exception 'historique invalide';
  end if;
  -- Vérifie la clé et enregistre les scores (échoue si la clé est fausse).
  perform public.submit_score(p_id, p_secret, p_name, p_avatar, p_rating, p_peak, p_solved,
    p_best_streak, p_rush_180, p_rush_300, p_rush_survival, p_trophies);
  update public.scores set
    games = greatest(0, least(coalesce(p_games, 0), 10000000)),
    curve = coalesce(p_curve, '[]'),
    recent = coalesce(p_recent, '[]')
  where id = p_id;
end;
$$;

revoke all on function public.submit_score2(uuid, text, text, text, int, int, int, int, int, int, int, int, int, jsonb, jsonb) from public;
grant execute on function public.submit_score2(uuid, text, text, text, int, int, int, int, int, int, int, int, int, jsonb, jsonb) to anon, authenticated;
