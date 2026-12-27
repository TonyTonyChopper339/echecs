import { newOnline } from './leaderboard.js';
// Stockage des profils dans le navigateur (localStorage).
// Tout l'accès aux données passe par ce fichier : pour passer plus tard à de
// vrais comptes en ligne (Firebase, Supabase…), il suffira de réécrire ces
// fonctions sans toucher au reste de l'appli.

const KEY = 'echecs.profils.v1';
const CACHE_KEY = 'echecs.cache.v1';
const MAX_SEEN = 4000;
const MAX_HISTORY = 300;
const MAX_RATING_POINTS = 400;

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

function emptyData() {
  return { version: 1, currentId: null, profiles: [] };
}

export function load() {
  const raw = safeGet(KEY);
  if (!raw) return emptyData();
  try {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.profiles)) return emptyData();
    data.profiles = data.profiles.map(normalizeProfile).filter(Boolean);
    return data;
  } catch {
    return emptyData();
  }
}

export function save(data) {
  for (const p of data.profiles) trimProfile(p);
  return safeSet(KEY, JSON.stringify(data));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function newProfile({ name, avatar, rating }) {
  return normalizeProfile({
    id: uid(),
    name,
    avatar,
    createdAt: Date.now(),
    rating,
    startRating: rating,
    peakRating: rating,
  });
}

// Complète un profil avec les valeurs par défaut (utile après un import ou une
// mise à jour de l'appli qui ajoute des champs).
export function normalizeProfile(p) {
  if (!p || typeof p !== 'object' || !p.id || !p.name) return null;
  const rating = Number.isFinite(p.rating) ? p.rating : 1000;
  return {
    id: String(p.id),
    name: String(p.name).slice(0, 24),
    avatar: typeof p.avatar === 'string' ? p.avatar : '🦊',
    createdAt: p.createdAt || Date.now(),
    rating,
    startRating: Number.isFinite(p.startRating) ? p.startRating : rating,
    peakRating: Math.max(Number.isFinite(p.peakRating) ? p.peakRating : rating, rating),
    games: p.games | 0,
    wins: p.wins | 0,
    losses: p.losses | 0,
    helped: p.helped | 0,
    streak: p.streak | 0,
    bestStreak: p.bestStreak | 0,
    history: Array.isArray(p.history) ? p.history : [],
    ratingHistory: Array.isArray(p.ratingHistory) && p.ratingHistory.length ? p.ratingHistory : [rating],
    seen: Array.isArray(p.seen) ? p.seen : [],
    // Problème en cours (repris si la page est rechargée avant la fin).
    pending: p.pending && typeof p.pending === 'object' && p.pending.id && Array.isArray(p.pending.solution) && (p.pending.pgn || p.pending.fen) ? p.pending : null,
    settings: {
      sound: p.settings?.sound !== false,
      // Passage automatique au problème suivant : activé par défaut depuis la v2 des réglages.
      autoNext: p.settings?.v >= 2 ? !!p.settings.autoNext : true,
      v: 2,
      soundSet: typeof p.settings?.soundSet === 'string' ? p.settings.soundSet : 'bois',
      boardTheme: p.settings?.boardTheme || 'bois',
      pieceSet: typeof p.settings?.pieceSet === 'string' ? p.settings.pieceSet : 'cburnett',
      sprintDuration: [180, 300, 0].includes(p.settings?.sprintDuration) ? p.settings.sprintDuration : 180,
      anExpand: !!p.settings?.anExpand,
      cheer: normCheer(p.settings?.cheer),
      cheerStreak: p.settings?.cheerStreak === undefined ? 'bande' : normCheer(p.settings.cheerStreak),
      cheerHard: p.settings?.cheerHard === undefined ? 'bande' : normCheer(p.settings.cheerHard),
      cheerWhen: ['all', 'streak', 'hard'].includes(p.settings?.cheerWhen) ? p.settings.cheerWhen : 'all',
      failSound: normFail(p.settings?.failSound),
      volume: vol(p.settings?.volume),
      // Célébrations à 35 % par défaut. Les profils qui avaient l'ancien défaut (25 %)
      // ou aucun réglage y passent une fois ; un volume choisi à la main est gardé.
      cheerVolume: p.settings?.cvolV === 3 ? vol(p.settings.cheerVolume, 35)
        : p.settings?.cvolV === 2 && vol(p.settings.cheerVolume, 25) !== 25 ? vol(p.settings.cheerVolume, 35)
        : 35,
      cvolV: 3,
      // Durée des célébrations : 5 s par défaut. Les profils restés sur l'ancien
      // défaut (10 s) y passent une fois ; une autre durée choisie est gardée.
      cheerMax: !([2, 3, 5, 7, 10].includes(p.settings?.cheerMax)) ? 5
        : p.settings?.cmaxV === 1 || p.settings.cheerMax !== 10 ? p.settings.cheerMax : 5,
      cmaxV: 1,
      cheerExcluded: Array.isArray(p.settings?.cheerExcluded) ? p.settings.cheerExcluded.filter((x) => typeof x === 'string').slice(0, 200) : [],
      // Plus de problèmes défensifs (coup de défense, coup calme…) : désactivé par défaut.
      defensive: p.settings?.defensive === true,
      onlineTc: ['1+0', '2+1', '3+0', '3+2', '5+0', '10+0', '15+10', 'none'].includes(p.settings?.onlineTc) ? p.settings.onlineTc : '5+0',
      onlineColor: ['w', 'b', 'r'].includes(p.settings?.onlineColor) ? p.settings.onlineColor : 'r',
    },
    // Mode libre : problèmes au classement choisi, sans effet sur le classement.
    free: normalizeFree(p.free),
    trophies: p.trophies && typeof p.trophies === 'object' ? p.trophies : {},
    daily: p.daily && typeof p.daily === 'object' ? p.daily : null,
    stats: normalizeStats(p.stats),
    online: normalizeOnline(p.online),
  };
}

function normalizeFree(f) {
  const n = (v, def) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : def);
  const elo = Number.isFinite(f?.elo) ? Math.max(FREE_MIN, Math.min(FREE_MAX, Math.round(f.elo / 50) * 50)) : 1500;
  return { on: f?.on === true, elo, ok: n(f?.ok, 0), ko: n(f?.ko, 0), touched: f?.touched === true };
}
export const FREE_MIN = 600;
export const FREE_MAX = 3000;

// Célébrations (les anciens sons synthétisés sont remplacés par des enregistrements).
function normCheer(v) {
  const old = { goal: 'applaudissements', haaland: 'tambour', siuu: 'feu-artifice', bang: 'boum', horn: 'petard' };
  const ok = ['off', 'applaudissements', 'feu-artifice', 'petard', 'tambour', 'boum', 'tonnerre', 'tada', 'random', 'custom'];
  if (typeof v === 'string' && (v === 'bande' || /^repo:.{1,120}$/.test(v))) return v;
  return ok.includes(v) ? v : old[v] || 'off';
}
function normFail(v) {
  const old = { trombone: 'womp', nooo: 'ballon', boo: 'buzzer' };
  if (typeof v === 'string' && (v === 'bande' || /^repo:.{1,120}$/.test(v))) return v;
  return ['off', 'ballon', 'womp', 'bonk', 'buzzer', 'random', 'custom'].includes(v) ? v : old[v] || 'off';
}
const vol = (v, def = 80) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : def);

// Identité pour le classement en ligne (id public + clé secrète locale).
function normalizeOnline(o) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!o || typeof o !== 'object' || !uuid.test(o.id) || typeof o.secret !== 'string' || o.secret.length < 16) return newOnline();
  return { id: o.id, secret: o.secret, on: o.on !== false, last: typeof o.last === 'string' ? o.last : '' };
}

function normalizeStats(s = {}) {
  const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
  return {
    themes: s.themes && typeof s.themes === 'object' ? s.themes : {},
    bestUpset: num(s.bestUpset, -9999),
    sprintsPlayed: num(s.sprintsPlayed),
    sprintSolved: num(s.sprintSolved),
    // 0 = sprint illimité (3 erreurs et c'est fini)
    sprintBest: { 60: num(s.sprintBest?.[60]), 180: num(s.sprintBest?.[180]), 300: num(s.sprintBest?.[300]), 0: num(s.sprintBest?.[0]) },
    bestCombo: num(s.bestCombo),
    dailyDone: num(s.dailyDone),
    perfectDays: num(s.perfectDays),
    lastDay: s.lastDay || null,
    dayStreak: num(s.dayStreak),
    bestDayStreak: num(s.bestDayStreak),
    night: num(s.night),
    morning: num(s.morning),
    maxSolved: num(s.maxSolved),
    fastest: num(s.fastest, 1e9),
    comebacks: num(s.comebacks),
    countDay: s.countDay || null,
    dayCount: num(s.dayCount),
    bestDayCount: num(s.bestDayCount),
    analyses: num(s.analyses),
    piecesTried: Array.isArray(s.piecesTried) ? s.piecesTried : [],
    boardsTried: Array.isArray(s.boardsTried) ? s.boardsTried : [],
    soundsTried: Array.isArray(s.soundsTried) ? s.soundsTried : [],
  };
}

function trimProfile(p) {
  if (p.seen.length > MAX_SEEN) p.seen = p.seen.slice(-MAX_SEEN);
  if (p.history.length > MAX_HISTORY) p.history = p.history.slice(0, MAX_HISTORY);
  if (p.ratingHistory.length > MAX_RATING_POINTS) p.ratingHistory = p.ratingHistory.slice(-MAX_RATING_POINTS);
}

// --- Export / import d'un profil (pour le changer d'appareil) ---

export function exportProfile(profile) {
  const payload = { type: 'echecs-profil', version: 1, exportedAt: new Date().toISOString(), profile };
  return JSON.stringify(payload, null, 2);
}

export function parseImport(text) {
  const obj = JSON.parse(text);
  const raw = obj?.type === 'echecs-profil' ? obj.profile : obj;
  const profile = normalizeProfile(raw);
  if (!profile) throw new Error('Fichier de profil invalide');
  return profile;
}

// --- Cache des problèmes téléchargés (partagé entre profils) ---

export function loadCache() {
  try { return JSON.parse(safeGet(CACHE_KEY)) || {}; } catch { return {}; }
}

export function saveCache(cache) {
  // On évite de remplir le stockage : 150 problèmes max par catégorie.
  for (const k of Object.keys(cache)) {
    if (!Array.isArray(cache[k]) || cache[k].length === 0) delete cache[k];
    else if (cache[k].length > 150) cache[k] = cache[k].slice(-150);
  }
  safeSet(CACHE_KEY, JSON.stringify(cache));
}
