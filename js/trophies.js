// Trophées : chacun a un objectif chiffré et une fonction qui mesure où en est
// le joueur, pour afficher une barre de progression. Ils sont rangés par
// catégorie dans la fenêtre des trophées.

const theme = (p, t) => p.stats.themes[t] || 0;
// Les problèmes réussis en sprint comptent aussi.
const solved = (p) => p.wins + p.stats.sprintSolved;
const bestSprint = (p) => Math.max(0, ...Object.values(p.stats.sprintBest));
const level = (r) => Math.max(1, Math.floor((r - 400) / 100) + 1);

export const CATEGORIES = [
  { key: 'solve', label: 'Problèmes résolus' },
  { key: 'streak', label: 'Séries' },
  { key: 'rank', label: 'Rangs et niveaux' },
  { key: 'skill', label: 'Exploits' },
  { key: 'theme', label: 'Tactiques' },
  { key: 'sprint', label: 'Sprint' },
  { key: 'habit', label: 'Régularité et défis' },
  { key: 'fun', label: 'Découverte' },
];

const T = (cat, id, icon, name, desc, goal, value) => ({ cat, id, icon, name, desc, goal, value });
const themeT = (id, icon, name, desc, goal, key) => T('theme', id, icon, name, desc, goal, (p) => theme(p, key));

export const TROPHIES = [
  // --- Problèmes résolus ---
  T('solve', 'wins1', '🌱', 'Premier pas', 'Résous ton premier problème', 1, solved),
  T('solve', 'wins10', '🧩', 'Apprenti', 'Résous 10 problèmes', 10, solved),
  T('solve', 'wins25', '🎒', 'Élève appliqué', 'Résous 25 problèmes', 25, solved),
  T('solve', 'wins50', '📚', 'Habitué', 'Résous 50 problèmes', 50, solved),
  T('solve', 'wins100', '💯', 'Centurion', 'Résous 100 problèmes', 100, solved),
  T('solve', 'wins250', '🎓', 'Diplômé', 'Résous 250 problèmes', 250, solved),
  T('solve', 'wins500', '🏛️', 'Acharné', 'Résous 500 problèmes', 500, solved),
  T('solve', 'wins1000', '🌟', 'Légende', 'Résous 1 000 problèmes', 1000, solved),
  T('solve', 'wins2500', '🌌', 'Galactique', 'Résous 2 500 problèmes', 2500, solved),
  T('solve', 'wins5000', '♾️', 'Immortel', 'Résous 5 000 problèmes', 5000, solved),
  T('solve', 'games100', '📈', 'Infatigable', 'Joue 100 problèmes (réussis ou non)', 100, (p) => p.games),
  T('solve', 'games1000', '🏋️', 'Forçat des échecs', 'Joue 1 000 problèmes', 1000, (p) => p.games),

  // --- Séries ---
  T('streak', 'streak3', '✨', 'Ça chauffe', 'Réussis 3 problèmes d’affilée', 3, (p) => p.bestStreak),
  T('streak', 'streak5', '🔥', 'En forme', 'Réussis 5 problèmes d’affilée', 5, (p) => p.bestStreak),
  T('streak', 'streak10', '☄️', 'Inarrêtable', 'Réussis 10 problèmes d’affilée', 10, (p) => p.bestStreak),
  T('streak', 'streak15', '🌋', 'En feu', 'Réussis 15 problèmes d’affilée', 15, (p) => p.bestStreak),
  T('streak', 'streak25', '🤖', 'Machine', 'Réussis 25 problèmes d’affilée', 25, (p) => p.bestStreak),
  T('streak', 'streak50', '🛡️', 'Intouchable', 'Réussis 50 problèmes d’affilée', 50, (p) => p.bestStreak),
  T('streak', 'streak100', '👼', 'Divin', 'Réussis 100 problèmes d’affilée', 100, (p) => p.bestStreak),

  // --- Rangs et niveaux ---
  T('rank', 'rankN', '♞', 'Rang Cavalier', 'Atteins 800 points', 800, (p) => p.peakRating),
  T('rank', 'rankB', '♝', 'Rang Fou', 'Atteins 1 100 points', 1100, (p) => p.peakRating),
  T('rank', 'rankR', '♜', 'Rang Tour', 'Atteins 1 400 points', 1400, (p) => p.peakRating),
  T('rank', 'rankQ', '♛', 'Rang Dame', 'Atteins 1 700 points', 1700, (p) => p.peakRating),
  T('rank', 'rankK', '♚', 'Rang Roi', 'Atteins 2 000 points', 2000, (p) => p.peakRating),
  T('rank', 'rankGM', '🎩', 'Grand maître', 'Atteins 2 300 points', 2300, (p) => p.peakRating),
  T('rank', 'rank2500', '🐐', 'Légende vivante', 'Atteins 2 500 points', 2500, (p) => p.peakRating),
  T('rank', 'lvl10', '🔟', 'Niveau 10', 'Atteins le niveau 10', 10, (p) => level(p.peakRating)),
  T('rank', 'lvl15', '🥉', 'Niveau 15', 'Atteins le niveau 15', 15, (p) => level(p.peakRating)),
  T('rank', 'lvl20', '🥈', 'Niveau 20', 'Atteins le niveau 20', 20, (p) => level(p.peakRating)),
  T('rank', 'lvl25', '🥇', 'Niveau 25', 'Atteins le niveau 25', 25, (p) => level(p.peakRating)),
  T('rank', 'prog200', '📶', 'En progrès', 'Gagne 200 points depuis tes débuts', 200, (p) => p.peakRating - p.startRating),
  T('rank', 'prog500', '🦋', 'Métamorphose', 'Gagne 500 points depuis tes débuts', 500, (p) => p.peakRating - p.startRating),

  // --- Exploits ---
  T('skill', 'giant', '🗿', 'Tueur de géant', 'Réussis un problème classé 300 points au-dessus de toi', 300, (p) => Math.max(0, p.stats.bestUpset)),
  T('skill', 'david', '🪨', 'David contre Goliath', 'Réussis un problème classé 500 points au-dessus de toi', 500, (p) => Math.max(0, p.stats.bestUpset)),
  T('skill', 'hard1800', '🧠', 'Cerveau', 'Réussis un problème classé 1 800 ou plus', 1800, (p) => p.stats.maxSolved),
  T('skill', 'hard2000', '💎', 'Génie', 'Réussis un problème classé 2 000 ou plus', 2000, (p) => p.stats.maxSolved),
  T('skill', 'hard2400', '🚀', 'Surhumain', 'Réussis un problème classé 2 400 ou plus', 2400, (p) => p.stats.maxSolved),
  T('skill', 'fast5', '👁️', 'Coup d’œil', 'Réussis un problème en moins de 5 secondes', 1, (p) => (p.stats.fastest <= 5000 ? 1 : 0)),
  T('skill', 'fast2', '⚡', 'Réflexe', 'Réussis un problème en moins de 2 secondes', 1, (p) => (p.stats.fastest <= 2000 ? 1 : 0)),
  T('skill', 'comeback1', '🩹', 'Jamais abattu', 'Termine un problème malgré une erreur', 1, (p) => p.stats.comebacks),
  T('skill', 'comeback25', '🧗', 'Persévérant', 'Termine 25 problèmes malgré une erreur', 25, (p) => p.stats.comebacks),

  // --- Tactiques ---
  themeT('mate10', '♔', 'Mateur', 'Trouve 10 mats', 10, 'mate'),
  themeT('mate25', '👑', 'Chasseur de rois', 'Trouve 25 mats', 25, 'mate'),
  themeT('mate100', '⚔️', 'Bourreau des rois', 'Trouve 100 mats', 100, 'mate'),
  themeT('mate1', '1️⃣', 'Coup de grâce', 'Réussis 25 mats en 1', 25, 'mateIn1'),
  themeT('mate2', '2️⃣', 'Deux temps', 'Réussis 10 mats en 2', 10, 'mateIn2'),
  themeT('mate3', '3️⃣', 'Calculateur', 'Réussis 5 mats en 3', 5, 'mateIn3'),
  themeT('backrank', '🚪', 'Couloir fatal', 'Réussis 5 mats du couloir', 5, 'backRankMate'),
  themeT('smother', '🐴', 'Étouffé', 'Réussis un mat à l’étouffée', 1, 'smotheredMate'),
  themeT('fork10', '🍴', 'Fourchette d’or', 'Réussis 10 fourchettes', 10, 'fork'),
  themeT('fork50', '🔱', 'Trident', 'Réussis 50 fourchettes', 50, 'fork'),
  themeT('pin10', '📌', 'Épingleur', 'Réussis 10 clouages', 10, 'pin'),
  themeT('pin25', '🧷', 'Collectionneur d’épingles', 'Réussis 25 clouages', 25, 'pin'),
  themeT('skewer', '🍢', 'Brochette', 'Réussis 10 enfilades', 10, 'skewer'),
  themeT('disco', '🔦', 'Découverte', 'Réussis 10 attaques à la découverte', 10, 'discoveredAttack'),
  themeT('double', '✌️', 'Double peine', 'Réussis 3 échecs doubles', 3, 'doubleCheck'),
  themeT('sac10', '💥', 'Kamikaze', 'Réussis 10 sacrifices', 10, 'sacrifice'),
  themeT('sac50', '🧨', 'Artificier', 'Réussis 50 sacrifices', 50, 'sacrifice'),
  themeT('deflect', '↪️', 'Déviation', 'Réussis 10 déviations', 10, 'deflection'),
  themeT('attract', '🧲', 'Aimant', 'Réussis 10 attractions', 10, 'attraction'),
  themeT('hanging', '🎣', 'Ramasseur', 'Prends 25 pièces en prise', 25, 'hangingPiece'),
  themeT('trapped', '🪤', 'Piégeur', 'Réussis 5 pièces piégées', 5, 'trappedPiece'),
  themeT('quiet', '🤫', 'Coup tranquille', 'Réussis 5 coups tranquilles', 5, 'quietMove'),
  themeT('defend', '🛡', 'Défenseur', 'Réussis 10 coups défensifs', 10, 'defensiveMove'),
  themeT('zugzwang', '⏳', 'Zugzwang', 'Réussis un zugzwang', 1, 'zugzwang'),
  themeT('enpassant', '👻', 'En passant', 'Réussis une prise en passant', 1, 'enPassant'),
  themeT('castle', '🏰', 'À l’abri', 'Réussis un problème avec un roque', 1, 'castling'),
  themeT('promo', '⬆️', 'Promu', 'Réussis un problème avec promotion', 1, 'promotion'),
  themeT('promo10', '👸', 'Faiseur de dames', 'Réussis 10 promotions', 10, 'promotion'),
  themeT('end10', '🏁', 'Finisseur', 'Réussis 10 finales', 10, 'endgame'),
  themeT('end50', '🎯', 'Technicien', 'Réussis 50 finales', 50, 'endgame'),
  themeT('opening', '📖', 'Théoricien', 'Réussis 10 problèmes d’ouverture', 10, 'opening'),
  themeT('long', '🧵', 'Endurant', 'Réussis 25 problèmes longs', 25, 'long'),
  themeT('verylong', '🧶', 'Combinaison géante', 'Réussis 5 problèmes très longs', 5, 'veryLong'),

  // --- Sprint ---
  T('sprint', 'sprint1', '⚡', 'Sprinteur', 'Termine ton premier sprint', 1, (p) => p.stats.sprintsPlayed),
  T('sprint', 'sprints10', '👟', 'Coureur', 'Termine 10 sprints', 10, (p) => p.stats.sprintsPlayed),
  T('sprint', 'sprints50', '🏟️', 'Athlète', 'Termine 50 sprints', 50, (p) => p.stats.sprintsPlayed),
  T('sprint', 'sprint10', '🏃', 'Rapide', 'Marque 10 points en un sprint', 10, bestSprint),
  T('sprint', 'sprint20', '🚀', 'Fusée', 'Marque 20 points en un sprint', 20, bestSprint),
  T('sprint', 'sprint30', '🌩️', 'Éclair', 'Marque 30 points en un sprint', 30, bestSprint),
  T('sprint', 'sprint40', '✈️', 'Supersonique', 'Marque 40 points en un sprint', 40, bestSprint),
  T('sprint', 'sprint50', '🛸', 'Hypervitesse', 'Marque 50 points en un sprint', 50, bestSprint),
  T('sprint', 'sprint1min', '⏱️', 'Une minute chrono', 'Marque 12 points en sprint 1 min', 12, (p) => p.stats.sprintBest[60]),
  T('sprint', 'sprint5min', '🫀', 'Endurance', 'Marque 40 points en sprint 5 min', 40, (p) => p.stats.sprintBest[300]),
  T('sprint', 'surv10', '❤️', 'Survivant', 'Marque 10 points en sprint illimité', 10, (p) => p.stats.sprintBest[0]),
  T('sprint', 'surv25', '💪', 'Increvable', 'Marque 25 points en sprint illimité', 25, (p) => p.stats.sprintBest[0]),
  T('sprint', 'surv50', '🧛', 'Immortel du sprint', 'Marque 50 points en sprint illimité', 50, (p) => p.stats.sprintBest[0]),
  T('sprint', 'combo10', '🔗', 'Combo x10', 'Enchaîne 10 réussites dans un sprint', 10, (p) => p.stats.bestCombo),
  T('sprint', 'combo20', '⛓️', 'Combo x20', 'Enchaîne 20 réussites dans un sprint', 20, (p) => p.stats.bestCombo),
  T('sprint', 'combo30', '🌀', 'Combo x30', 'Enchaîne 30 réussites dans un sprint', 30, (p) => p.stats.bestCombo),
  T('sprint', 'sprintsolved100', '🎽', 'Cent mètres', 'Réussis 100 problèmes en sprint', 100, (p) => p.stats.sprintSolved),
  T('sprint', 'sprintsolved500', '🏅', 'Marathonien', 'Réussis 500 problèmes en sprint', 500, (p) => p.stats.sprintSolved),

  // --- Régularité et défis ---
  T('habit', 'days3', '📅', 'Régulier', 'Joue 3 jours d’affilée', 3, (p) => p.stats.bestDayStreak),
  T('habit', 'days7', '🗓️', 'Une semaine pile', 'Joue 7 jours d’affilée', 7, (p) => p.stats.bestDayStreak),
  T('habit', 'days14', '🌗', 'Quinzaine', 'Joue 14 jours d’affilée', 14, (p) => p.stats.bestDayStreak),
  T('habit', 'days30', '🌕', 'Un mois entier', 'Joue 30 jours d’affilée', 30, (p) => p.stats.bestDayStreak),
  T('habit', 'day25', '🍿', 'Grosse séance', 'Joue 25 problèmes dans la journée', 25, (p) => p.stats.bestDayCount),
  T('habit', 'day100', '🏃‍♂️', 'Marathon', 'Joue 100 problèmes dans la journée', 100, (p) => p.stats.bestDayCount),
  T('habit', 'daily1', '🎯', 'Défi relevé', 'Réussis un défi du jour', 1, (p) => p.stats.dailyDone),
  T('habit', 'daily25', '🎖️', 'Assidu', 'Réussis 25 défis du jour', 25, (p) => p.stats.dailyDone),
  T('habit', 'daily100', '🏆', 'Champion des défis', 'Réussis 100 défis du jour', 100, (p) => p.stats.dailyDone),
  T('habit', 'perfect', '✨', 'Journée parfaite', 'Réussis les 3 défis du jour', 1, (p) => p.stats.perfectDays),
  T('habit', 'perfect7', '💫', 'Semaine parfaite', 'Fais 7 journées parfaites', 7, (p) => p.stats.perfectDays),
  T('habit', 'night', '🦉', 'Oiseau de nuit', 'Réussis un problème entre minuit et 5 h', 1, (p) => p.stats.night),
  T('habit', 'morning', '🐓', 'Lève-tôt', 'Réussis un problème entre 5 h et 8 h', 1, (p) => p.stats.morning),

  // --- Découverte ---
  T('fun', 'hint', '💡', 'Coup de pouce', 'Utilise un indice et résous le problème', 1, (p) => p.helped),
  T('fun', 'analyse1', '🔍', 'Curieux', 'Ouvre l’analyse Stockfish', 1, (p) => p.stats.analyses),
  T('fun', 'analyse25', '🔬', 'Analyste', 'Ouvre l’analyse 25 fois', 25, (p) => p.stats.analyses),
  T('fun', 'pieces5', '♟️', 'Collectionneur', 'Essaie 5 jeux de pièces', 5, (p) => p.stats.piecesTried.length),
  T('fun', 'boards5', '🎨', 'Décorateur', 'Essaie 5 échiquiers', 5, (p) => p.stats.boardsTried.length),
  T('fun', 'sounds4', '🎧', 'Mélomane', 'Essaie 4 sons de pièces', 4, (p) => p.stats.soundsTried.length),
];

// Débloque les trophées atteints et renvoie ceux qui viennent de l'être.
export function checkTrophies(p) {
  const fresh = [];
  for (const t of TROPHIES) {
    if (!p.trophies[t.id] && t.value(p) >= t.goal) {
      p.trophies[t.id] = Date.now();
      fresh.push(t);
    }
  }
  return fresh;
}

export function trophyCount(p) {
  return TROPHIES.filter((t) => p.trophies[t.id]).length;
}
