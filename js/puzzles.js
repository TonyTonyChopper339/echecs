// Récupération des problèmes depuis l'API publique de Lichess.
// La base de problèmes de Lichess est dans le domaine public (plus de 5
// millions de problèmes) : on la charge par lots, depuis le navigateur.
import * as store from './storage.js';

const API = 'https://lichess.org/api/puzzle';
const BATCH = 50;

// Pour un visiteur non connecté, Lichess choisit les problèmes autour de 1500
// et décale selon la difficulté demandée (−600 … +600). Chaque palier couvre
// environ 300 points de classement de problème.
// Médianes mesurées en décembre 2026 (affinées ensuite par l'appli).
const DIFFICULTIES = [
  { key: 'easiest', center: 980 },
  { key: 'easier', center: 1160 },
  { key: 'normal', center: 1500 },
  { key: 'harder', center: 1780 },
  { key: 'hardest', center: 1950 },
];

// Thèmes de secours, utilisés si tous les problèmes du thème principal ont
// déjà été vus.
const FALLBACK_ANGLES = ['short', 'middlegame', 'endgame', 'long', 'fork', 'mateIn2', 'pin', 'advantage'];

export class LichessError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Classement réel des problèmes que Lichess envoie pour chaque palier, appris
// au fil des lots reçus (les valeurs ci-dessus ne sont qu'un point de départ).
const CENTERS_KEY = 'echecs.centres.v1';
let centers = {};
try { centers = JSON.parse(localStorage.getItem(CENTERS_KEY) || '{}') || {}; } catch { centers = {}; }
const centerOf = (key) => centers[key] ?? DIFFICULTIES.find((d) => d.key === key).center;

function learn(difficulty, list) {
  if (list.length < 5) return;
  const rs = list.map((p) => p.rating).sort((a, b) => a - b);
  const median = rs[rs.length >> 1];
  centers[difficulty] = centers[difficulty] ? Math.round(centers[difficulty] * 0.6 + median * 0.4) : median;
  try { localStorage.setItem(CENTERS_KEY, JSON.stringify(centers)); } catch { /* stockage plein */ }
}

function difficultyFor(rating) {
  let best = DIFFICULTIES[0];
  for (const d of DIFFICULTIES) {
    if (Math.abs(centerOf(d.key) - rating) < Math.abs(centerOf(best.key) - rating)) best = d;
  }
  return best.key;
}

// Palier voisin, du côté du classement du joueur (plus dur s'il est au-dessus).
function neighbourFor(difficulty, rating) {
  const i = DIFFICULTIES.findIndex((d) => d.key === difficulty);
  const j = rating > centerOf(difficulty) ? i + 1 : i - 1;
  return DIFFICULTIES[j]?.key || null;
}

// Choisit le type de problème selon le classement du joueur.
export function planFor(rating, rnd = Math.random) {
  const difficulty = difficultyFor(rating);
  let angle = 'mix';
  if (rating < 750) angle = 'mateIn1';
  else if (rating < 950) angle = rnd() < 0.35 ? 'mateIn1' : 'mix';
  else if (rating >= 2150) angle = rnd() < 0.5 ? 'mix' : rnd() < 0.5 ? 'long' : 'veryLong';
  return { angle, difficulty };
}

function slim(item) {
  const { puzzle, game } = item || {};
  if (!puzzle?.id || !Array.isArray(puzzle.solution) || !game?.pgn) return null;
  return {
    id: puzzle.id,
    rating: puzzle.rating,
    solution: puzzle.solution,
    themes: puzzle.themes || [],
    pgn: game.pgn,
    gameId: game.id,
  };
}

async function getJson(url, timeout = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new LichessError(`Lichess a répondu ${res.status}`, res.status);
    return await res.json();
  } catch (e) {
    if (e instanceof LichessError) throw e;
    throw new LichessError('Lichess est injoignable', 0);
  } finally {
    clearTimeout(timer);
  }
}

// --- Base complète de Lichess (copie officielle sur Hugging Face) ---
// Sans compte, l'API de Lichess renvoie les mêmes 50 problèmes pendant une
// minute et ne propose rien au-delà de ~2000. La base complète (même contenu,
// domaine public) permet de demander une tranche de classement précise, avec
// des problèmes neufs à chaque fois : on l'utilise dès 1000 points.
const HF = 'https://datasets-server.huggingface.co/filter';
// L'API anonyme de Lichess renvoie toujours les mêmes 50 problèmes, dans le
// même ordre, pour un palier donné : la base complète (tirée au hasard) sert
// donc à tous les niveaux, l'API ne vient qu'en secours.
export const HF_FROM = 400;
let hfDownUntil = 0; // en cas de panne, on la laisse de côté quelques minutes
const HF_TOTALS_KEY = 'echecs.hf.v1';
// Nombre de problèmes par tranche (mesuré en décembre 2026, mis à jour à
// chaque réponse) : il sert à tirer un endroit au hasard dans la tranche dès
// la première demande, pour que chaque appareil ait des problèmes différents.
const HF_DEFAULT_TOTALS = {
  400: 1740, 500: 7265, 600: 19132, 700: 32288, 800: 64825, 900: 125922,
  1000: 174829, 1100: 224828, 1200: 259393, 1300: 238384, 1400: 251465, 1500: 244821, 1600: 248273,
  1700: 209913, 1800: 180077, 1900: 165955, 2000: 151245, 2100: 129070, 2200: 100972, 2300: 68400,
  2400: 39623, 2500: 24341, 2600: 13633, 2700: 66686, 2800: 34117, 2900: 9424, 3000: 2952,
};
let hfTotals = {};
try { hfTotals = JSON.parse(localStorage.getItem(HF_TOTALS_KEY) || '{}') || {}; } catch { hfTotals = {}; }
// Tranches fixes de 100 points (centrées sur les centaines) : peu de requêtes
// différentes, donc la plupart sont déjà prêtes côté serveur.
const hfBand = (rating) => Math.round(rating / 100) * 100;
const hfPlan = (rating) => ({ angle: 'hf', difficulty: String(hfBand(rating)) });

function slimHF(r) {
  const mv = String(r?.Moves || '').trim().split(/\s+/);
  if (!r?.PuzzleId || !r.FEN || mv.length < 2) return null;
  return {
    id: r.PuzzleId,
    rating: r.Rating,
    fen: r.FEN,
    setup: mv[0],
    solution: mv.slice(1),
    themes: r.Themes || [],
    gameId: String(r.GameId || '').split(/[/#]/)[0],
  };
}

async function fetchHF(center) {
  // Au-dessus de 2700 il y a peu de problèmes très joués : on assouplit le tri.
  const strict = center < 2700;
  const where = `"Rating">=${center - 50} AND "Rating"<=${center + 50} AND `
    + (strict ? '"RatingDeviation"<=90 AND "NbPlays">=300 AND "Popularity">=70'
      : '"RatingDeviation"<=120 AND "NbPlays">=50 AND "Popularity">=50');
  const total = hfTotals[center] ?? HF_DEFAULT_TOTALS[center] ?? 2000;
  const offset = total > 50 ? Math.floor(Math.random() * (total - 50)) : 0;
  const q = new URLSearchParams({ dataset: 'Lichess/chess-puzzles', config: 'default', split: 'train', where, offset: String(offset), length: '50' });
  if (Date.now() < hfDownUntil) throw new LichessError('Base complète indisponible', 0);
  let data;
  try {
    // La toute première demande d'une tranche peut prendre plusieurs secondes
    // (le serveur la prépare) ; ensuite c'est quasi instantané.
    data = await getJson(`${HF}?${q}`, 40000);
  } catch (e) {
    if (e.status !== 0 || !String(e.message).includes('injoignable')) hfDownUntil = Date.now() + 2 * 60 * 1000;
    throw e;
  }
  if (typeof data.num_rows_total === 'number') {
    hfTotals[center] = data.num_rows_total;
    try { localStorage.setItem(HF_TOTALS_KEY, JSON.stringify(hfTotals)); } catch { /* stockage plein */ }
  }
  return (data.rows || []).map((x) => slimHF(x.row)).filter(Boolean);
}

// La copie de la base date de quelques mois : le classement d'un problème a pu
// bouger depuis sur Lichess. Pour le problème choisi, on demande sa valeur
// actuelle (c'est elle qui compte pour les points, comme sur Lichess).
const LIVE_KEY = 'echecs.live.v1';
let liveRatings = {};
try { liveRatings = JSON.parse(localStorage.getItem(LIVE_KEY) || '{}') || {}; } catch { liveRatings = {}; }

function refreshRating(p) {
  if (!p?.fen) return;
  if (liveRatings[p.id]) {
    p.rating = liveRatings[p.id];
    return;
  }
  getJson(`${API}/${encodeURIComponent(p.id)}`, 6000)
    .then((data) => {
      const r = data?.puzzle?.rating;
      if (typeof r !== 'number') return;
      p.rating = r;
      liveRatings[p.id] = r;
      const keys = Object.keys(liveRatings);
      if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete liveRatings[k];
      try { localStorage.setItem(LIVE_KEY, JSON.stringify(liveRatings)); } catch { /* stockage plein */ }
    })
    .catch(() => { /* on garde la valeur de la copie */ });
}

async function fetchBatch({ angle, difficulty }) {
  if (angle === 'hf') return fetchHF(+difficulty);
  const q = new URLSearchParams({ nb: String(BATCH), difficulty });
  try {
    const data = await getJson(`${API}/batch/${encodeURIComponent(angle)}?${q}`);
    return (data.puzzles || []).map(slim).filter(Boolean);
  } catch (e) {
    if (e.status === 429) throw e;
    // Repli : un seul problème à la fois.
    const q1 = new URLSearchParams({ difficulty });
    if (angle !== 'mix') q1.set('angle', angle);
    const one = slim(await getJson(`${API}/next?${q1}`));
    return one ? [one] : [];
  }
}

export class PuzzleSource {
  constructor() {
    this.cache = store.loadCache();
    this.inflight = new Map();
    // Décembre 2026 : les lots téléchargés avant le tirage au hasard étaient
    // les mêmes sur tous les appareils. On les jette une fois pour toutes.
    try {
      if (!localStorage.getItem('echecs.cache.tirage')) {
        this.cache = {};
        store.saveCache(this.cache);
        localStorage.setItem('echecs.cache.tirage', '1');
      }
    } catch { /* stockage indisponible */ }
  }

  _key(plan) {
    return `${plan.angle}|${plan.difficulty}`;
  }

  _unseen(key, seen) {
    const list = (this.cache[key] || []).filter((p) => !seen.has(p.id));
    this.cache[key] = list;
    return list;
  }

  refill(plan) {
    const key = this._key(plan);
    if (this.inflight.has(key)) return this.inflight.get(key);
    const job = fetchBatch(plan)
      .then((list) => {
        if (plan.angle === 'mix') learn(plan.difficulty, list);
        // Ordre aléatoire : deux appareils ne joueront pas la même suite.
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
        const cur = this.cache[key] || [];
        const ids = new Set(cur.map((p) => p.id));
        for (const p of list) if (!ids.has(p.id)) cur.push(p);
        this.cache[key] = cur;
        store.saveCache(this.cache);
        return list.length;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, job);
    return job;
  }

  // Précharge en arrière-plan la catégorie du joueur (ou le classement visé).
  prefetch(profile, target = profile.rating) {
    const plan = planFor(target);
    const seen = new Set(profile.seen);
    if (this._unseen(this._key(plan), seen).length < 10) this.refill(plan).catch(() => {});
    if (target >= HF_FROM) {
      const hp = hfPlan(target);
      if (this._unseen(this._key(hp), seen).length < 10) this.refill(hp).catch(() => {});
    }
  }

  // Prépare une suite de problèmes de plus en plus difficiles pour le sprint,
  // la même progression pour tout le monde (comme le Puzzle Rush de Chess.com) :
  // on rassemble les cinq paliers de difficulté, on part des plus faciles et on
  // monte d'environ 30 points de classement à chaque problème.
  async sprintSequence(profile, count = 90) {
    // Base complète tirée au hasard, de 600 à 2800 (une tranche tous les 200
    // points) ; les paliers de l'API (toujours les mêmes problèmes) en secours.
    const hfPlans = [];
    for (let r = 600; r <= 2800; r += 200) hfPlans.push(hfPlan(r));
    const plans = [...hfPlans, ...DIFFICULTIES.map((d) => ({ angle: 'mix', difficulty: d.key }))];
    const seen = new Set(profile.seen);
    const need = (p) => this._unseen(this._key(p), seen).length < 25;
    const apiJobs = plans.filter((p) => p.angle !== 'hf' && need(p)).map((p) => this.refill(p));
    const hfJobs = plans.filter((p) => p.angle === 'hf' && need(p)).map((p) => this.refill(p));
    // On attend l'API, et la base complète au plus 4 secondes (ce qui arrive
    // après servira au prochain sprint).
    await Promise.allSettled([
      ...apiJobs,
      Promise.race([Promise.allSettled(hfJobs), new Promise((r) => setTimeout(r, 4000))]),
    ]);
    const pool = [];
    const ids = new Set();
    for (const p of plans) {
      for (const pz of this.cache[this._key(p)] || []) {
        if (!ids.has(pz.id)) { ids.add(pz.id); pool.push(pz); }
      }
    }
    if (pool.length < 10) throw new LichessError('Pas assez de problèmes pour un sprint', 0);
    const start = 600; // identique pour tous les joueurs : les scores se comparent
    const used = new Set();
    const seq = [];
    for (let i = 0; i < count && used.size < pool.length; i++) {
      const target = start + i * 30;
      let best = null;
      let bestScore = Infinity;
      for (const pz of pool) {
        if (used.has(pz.id)) continue;
        // Un problème déjà vu ou venant de l'API n'est pris que faute de mieux ;
        // et un peu de hasard.
        const score = Math.abs(pz.rating - target) + (seen.has(pz.id) ? 400 : 0) + (pz.fen ? 0 : 80) + Math.random() * 40;
        if (score < bestScore) { bestScore = score; best = pz; }
      }
      used.add(best.id);
      seq.push(best);
    }
    return seq;
  }

  // opts.target : classement visé (mode libre) ; opts.defensive : un problème
  // sur trois environ est pris parmi les problèmes défensifs proches du niveau.
  async next(profile, opts = {}) {
    const seen = new Set(profile.seen);
    const target = Number.isFinite(opts.target) ? opts.target : profile.rating;
    const main = planFor(target);
    const plans = [main, ...FALLBACK_ANGLES.map((angle) => ({ angle, difficulty: main.difficulty }))];

    let lastError = null;
    for (const plan of plans) {
      const key = this._key(plan);
      let list = this._unseen(key, seen);
      if (list.length === 0) {
        try {
          await this.refill(plan);
        } catch (e) {
          lastError = e;
          if (e.status === 429 || e.status === 0) break; // inutile d'insister
          continue;
        }
        list = this._unseen(key, seen);
      }
      if (list.length === 0) continue;

      // On regarde aussi le palier voisin (du côté du joueur) : quand le joueur
      // est entre deux paliers, ou que les problèmes proches de son niveau ont
      // déjà été joués, ça évite de lui servir des problèmes trop faciles ou
      // trop durs.
      const candidates = list.map((p) => ({ p, key }));
      const nbDiff = plan === main ? neighbourFor(plan.difficulty, target) : null;
      if (nbDiff) {
        const nbPlan = { angle: plan.angle, difficulty: nbDiff };
        const nbKey = this._key(nbPlan);
        const nbList = this._unseen(nbKey, seen);
        for (const p of nbList) candidates.push({ p, key: nbKey });
        if (nbList.length < 10) this.refill(nbPlan).catch(() => {});
      }
      if (plan === main && target >= HF_FROM) {
        const hp = hfPlan(target);
        const hKey = this._key(hp);
        let hList = this._unseen(hKey, seen);
        // On attend un peu la base complète (c'est elle qui colle le mieux au
        // niveau) ; si elle tarde, on joue tout de suite avec l'API et elle
        // continue de se charger pour les problèmes suivants.
        if (hList.length === 0 && Date.now() >= hfDownUntil) {
          const job = this.refill(hp).catch(() => {});
          await Promise.race([job, new Promise((r) => setTimeout(r, 1500))]);
          hList = this._unseen(hKey, seen);
        } else if (hList.length < 10) this.refill(hp).catch(() => {});
        for (const p of hList) candidates.push({ p, key: hKey });
      }

      // Réglage « plus de problèmes défensifs » : une réserve de problèmes du
      // thème défensif (API Lichess) en plus, au même palier de difficulté.
      // Un quart de « dette » par problème ; quand elle atteint 1, ce problème-ci
      // sera défensif s'il y en a un assez proche du niveau. Avec ceux qui
      // tombent naturellement (~13 %), ça fait environ un sur trois.
      let defTurn = false;
      if (plan === main && opts.defensive) {
        this.defDebt = Math.min(2, (this.defDebt || 0) + 0.25);
        defTurn = this.defDebt >= 0.99;
      }
      if (plan === main && opts.defensive) {
        const dp = { angle: DEF_ANGLES[(this.defAngle = ((this.defAngle || 0) + 1) % DEF_ANGLES.length)], difficulty: main.difficulty };
        if (defTurn) for (const angle of DEF_ANGLES) {
          const dKey = this._key({ angle, difficulty: main.difficulty });
          for (const p of this._unseen(dKey, seen)) candidates.push({ p, key: dKey });
        }
        if (this._unseen(this._key(dp), seen).length < 5) this.refill(dp).catch(() => {});
      }

      // Parmi les problèmes disponibles, on prend l'un des plus proches du
      // niveau du joueur : la difficulté suit sa progression.
      // On préfère nettement la base complète, tirée au hasard pour chaque
      // appareil, à la sélection de l'API (toujours la même) : un problème de
      // l'API n'est pris que s'il est 80 points plus proche du niveau.
      const dist = (c) => Math.abs(c.p.rating - target) + (c.p.fen ? 0 : 80);
      candidates.sort((a, b) => dist(a) - dist(b));
      let pool = candidates;
      if (defTurn) {
        // Défensifs pas plus éloignés du niveau que le meilleur problème + 150.
        const limit = dist(candidates[0]) + 150;
        const def = candidates.filter((c) => dist(c) <= limit && isDefensive(c.p));
        if (def.length) { pool = def; this.defDebt -= 1; }
      }
      const { p: pick, key: from } = pool[Math.floor(Math.random() * Math.min(3, pool.length))];
      this.cache[from] = this.cache[from].filter((p) => p.id !== pick.id);
      store.saveCache(this.cache);
      refreshRating(pick);
      if ((this.cache[key]?.length ?? 0) < 10) this.refill(plan).catch(() => {});
      return pick;
    }
    throw lastError || new LichessError('Aucun problème disponible', -1);
  }
}

const DEF_ANGLES = ['defensiveMove', 'quietMove', 'equality'];
// Problèmes où il faut d'abord se défendre ou trouver un coup calme.
const DEFENSIVE = new Set(['defensiveMove', 'equality', 'quietMove', 'zugzwang']);
export const isDefensive = (p) => (p.themes || []).some((t) => DEFENSIVE.has(t));

// Noms des thèmes Lichess en français.
const THEMES = {
  mate: 'Mat', mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5+',
  fork: 'Fourchette', pin: 'Clouage', skewer: 'Enfilade', discoveredAttack: 'Attaque à la découverte',
  doubleCheck: 'Échec double', hangingPiece: 'Pièce en prise', trappedPiece: 'Pièce piégée',
  sacrifice: 'Sacrifice', deflection: 'Déviation', attraction: 'Attraction', clearance: 'Dégagement',
  interference: 'Interférence', intermezzo: 'Coup intermédiaire', xRayAttack: 'Rayons X',
  capturingDefender: 'Élimination du défenseur', exposedKing: 'Roi exposé', kingsideAttack: 'Attaque à l’aile roi',
  queensideAttack: 'Attaque à l’aile dame', defensiveMove: 'Coup défensif', quietMove: 'Coup tranquille',
  zugzwang: 'Zugzwang', promotion: 'Promotion', underPromotion: 'Sous-promotion', advancedPawn: 'Pion avancé',
  backRankMate: 'Mat du couloir', smotheredMate: 'Mat à l’étouffée', anastasiaMate: 'Mat d’Anastasia',
  arabianMate: 'Mat arabe', bodenMate: 'Mat de Boden', doubleBishopMate: 'Mat des deux fous',
  dovetailMate: 'Mat en queue d’aronde', hookMate: 'Mat du crochet', killBoxMate: 'Mat en boîte',
  vukovicMate: 'Mat de Vukovic', balestraMate: 'Mat de Balestra', blindSwineMate: 'Mat des cochons aveugles',
  cornerMate: 'Mat dans le coin', triangleMate: 'Mat du triangle', castling: 'Roque', enPassant: 'Prise en passant',
  opening: 'Ouverture', middlegame: 'Milieu de partie', endgame: 'Finale', rookEndgame: 'Finale de tours',
  bishopEndgame: 'Finale de fous', pawnEndgame: 'Finale de pions', knightEndgame: 'Finale de cavaliers',
  queenEndgame: 'Finale de dames', queenRookEndgame: 'Finale dame et tour',
  advantage: 'Avantage', crushing: 'Écrasant', equality: 'Égalisation',
  oneMove: 'Un seul coup', short: 'Court', long: 'Long', veryLong: 'Très long',
  master: 'Partie de maître', masterVsMaster: 'Maître contre maître', superGM: 'Super grand maître',
};
const HIDDEN = new Set(['short', 'long', 'veryLong', 'oneMove', 'advantage', 'crushing', 'equality', 'master', 'masterVsMaster', 'superGM']);

export function themeNames(themes) {
  return themes.filter((t) => !HIDDEN.has(t)).map((t) => THEMES[t] || t);
}

export function mateIn(themes) {
  for (const t of themes) {
    const m = /^mateIn(\d)$/.exec(t);
    if (m) return Number(m[1]);
  }
  return 0;
}
