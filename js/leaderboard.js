// Classement en ligne (Supabase).
// La clé « publishable » est faite pour être publique : la base n'autorise que
// la lecture des scores, et l'écriture passe par la fonction submit_score qui
// vérifie la clé secrète propre à chaque profil (voir supabase/classement.sql).

export const URL = 'https://llsyhtxwoeixzorscoxk.supabase.co';
export const KEY = 'sb_publishable_KKg5oVZeg8F_yaEzX1HrxA_5_wP1PxA';
const HEADERS = { apikey: KEY, 'Content-Type': 'application/json' };
const COLS = 'id,name,avatar,rating,peak,solved,best_streak,rush_180,rush_300,rush_survival,trophies,updated_at';

export const BOARDS = [
  { key: 'rating', label: 'Classement', unit: 'pts', icon: '⭐' },
  { key: 'solved', label: 'Résolus', unit: '', icon: '✅' },
  { key: 'best_streak', label: 'Série', unit: '', icon: '🔥' },
  { key: 'rush_180', label: 'Sprint 3 min', unit: '', icon: '⚡' },
  { key: 'rush_300', label: 'Sprint 5 min', unit: '', icon: '⏱️' },
  { key: 'rush_survival', label: 'Survie', unit: '', icon: '❤️' },
  { key: 'trophies', label: 'Trophées', unit: '', icon: '🏆' },
];

export function newOnline() {
  const rnd = () => (crypto.randomUUID ? crypto.randomUUID() : fallbackUuid());
  return { id: rnd(), secret: rnd() + rnd().slice(0, 8), on: true, last: '' };
}

function fallbackUuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function payload(p, trophies) {
  const s = p.stats;
  return {
    p_id: p.online.id,
    p_secret: p.online.secret,
    p_name: p.name,
    p_avatar: p.avatar,
    p_rating: Math.round(p.rating),
    p_peak: Math.round(p.peakRating),
    p_solved: p.wins | 0,
    p_best_streak: p.bestStreak | 0,
    p_rush_180: s.sprintBest[180] | 0,
    p_rush_300: s.sprintBest[300] | 0,
    p_rush_survival: s.sprintBest[0] | 0,
    p_trophies: trophies | 0,
    // Fiche publique : courbe des points et derniers problèmes.
    p_games: p.games | 0,
    p_curve: p.ratingHistory.slice(-300).map((r) => Math.round(r)),
    p_recent: p.history.slice(0, 40).map((h) => ({ id: h.id, r: h.r, res: h.res, d: h.d, t: h.t, th: (h.th || []).slice(0, 3) })),
  };
}

async function rpc(fn, body) {
  const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: HEADERS, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${fn}: ${r.status}`);
}

// Un profil n'apparaît qu'après avoir joué au moins un problème ou un sprint.
export function eligible(p) {
  return !!(p.online?.on && (p.games > 0 || p.stats.sprintsPlayed > 0));
}

let timer = null;
let inflight = Promise.resolve();

// Envoie le score (regroupé : au plus un envoi toutes les ~2 s, et seulement
// si quelque chose a changé). `onSaved` est appelé quand la date d'envoi a été
// mémorisée dans le profil, pour qu'il soit sauvegardé.
export function submitSoon(p, trophies, onSaved, delay = 2000) {
  if (!eligible(p)) return;
  clearTimeout(timer);
  timer = setTimeout(() => submitNow(p, trophies, onSaved).catch(() => {}), delay);
}

export function submitNow(p, trophies, onSaved) {
  clearTimeout(timer);
  if (!eligible(p)) return Promise.resolve(false);
  const body = payload(p, trophies);
  const sig = JSON.stringify(body);
  if (sig === p.online.last) return Promise.resolve(false);
  inflight = inflight.catch(() => {}).then(async () => {
    if (!eligible(p)) return false;
    await rpc('submit_score2', body);
    p.online.last = sig;
    onSaved?.();
    return true;
  });
  return inflight;
}

export function remove(p) {
  clearTimeout(timer);
  inflight = inflight.catch(() => {}).then(async () => {
    await rpc('remove_score', { p_id: p.online.id, p_secret: p.online.secret });
    p.online.last = '';
  });
  return inflight;
}

async function get(path, extra = {}) {
  const r = await fetch(`${URL}/rest/v1/${path}`, { headers: { ...HEADERS, ...extra } });
  if (!r.ok) throw new Error(`lecture : ${r.status}`);
  return r;
}

// Les meilleurs joueurs d'un tableau.
export async function top(board, limit = 50) {
  const r = await get(`scores?select=${COLS}&${board}=gt.0&order=${board}.desc,updated_at.asc&limit=${limit}`);
  return r.json();
}

// Fiche complète d'un joueur.
export async function player(id) {
  const r = await get(`scores?select=${COLS},games,curve,recent&id=eq.${encodeURIComponent(id)}`);
  return (await r.json())[0] || null;
}

// Rang d'une valeur dans un tableau (nombre de joueurs strictement devant + 1)
// et nombre total de joueurs classés.
export async function rankOf(board, value) {
  const count = async (q) => {
    const r = await get(`scores?select=id&${q}`, { Prefer: 'count=exact', Range: '0-0' });
    const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
    return m ? +m[1] : 0;
  };
  const [ahead, total] = await Promise.all([count(`${board}=gt.${value}`), count(`${board}=gt.0`)]);
  return { rank: ahead + 1, total };
}
