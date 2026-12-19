// Classement (façon Elo) et niveaux.

export const START_LEVELS = [
  { rating: 600, label: 'Je débute', sub: 'Je connais les règles, sans plus' },
  { rating: 1000, label: 'Je me débrouille', sub: 'Je joue de temps en temps' },
  { rating: 1400, label: 'Bon joueur', sub: 'Je connais les tactiques de base' },
  { rating: 1800, label: 'Expert', sub: 'Je joue en club ou en ligne' },
];

const TITLES = [
  { min: 0, name: 'Pion', icon: 'P' },
  { min: 800, name: 'Cavalier', icon: 'N' },
  { min: 1100, name: 'Fou', icon: 'B' },
  { min: 1400, name: 'Tour', icon: 'R' },
  { min: 1700, name: 'Dame', icon: 'Q' },
  { min: 2000, name: 'Roi', icon: 'K' },
  { min: 2300, name: 'Grand maître', icon: 'K' },
];

export const MIN_RATING = 300;

// Un niveau tous les 100 points : 400 → niveau 1, 1000 → niveau 7, etc.
export function level(rating) {
  return Math.max(1, Math.floor((rating - 400) / 100) + 1);
}

export function levelProgress(rating) {
  const lv = level(rating);
  const base = 400 + (lv - 1) * 100;
  return Math.min(1, Math.max(0, (rating - base) / 100));
}

export function title(rating) {
  let t = TITLES[0];
  for (const x of TITLES) if (rating >= x.min) t = x;
  return t;
}

export function expected(rating, puzzleRating) {
  return 1 / (1 + Math.pow(10, (puzzleRating - rating) / 400));
}

// score : 1 = réussi, 0 = raté. Renvoie la variation de points.
export function delta(rating, puzzleRating, score, games) {
  // Les premiers problèmes font bouger le classement plus vite, pour trouver
  // rapidement le bon niveau.
  const K = games < 10 ? 48 : games < 40 ? 32 : 20;
  let d = Math.round(K * (score - expected(rating, puzzleRating)));
  if (score === 1 && d < 1) d = 1;
  if (score === 0 && d > -1) d = -1;
  if (rating + d < MIN_RATING) d = MIN_RATING - rating;
  return d;
}
