// Trophées : chacun a un objectif chiffré et une fonction qui mesure où en est
// le joueur, pour afficher une barre de progression.

const theme = (p, t) => p.stats.themes[t] || 0;
// Les problèmes réussis en sprint comptent aussi.
const solved = (p) => p.wins + p.stats.sprintSolved;

export const TROPHIES = [
  // Problèmes résolus
  { id: 'wins1', icon: '🌱', name: 'Premier pas', desc: 'Résous ton premier problème', goal: 1, value: solved },
  { id: 'wins10', icon: '🧩', name: 'Apprenti', desc: 'Résous 10 problèmes', goal: 10, value: solved },
  { id: 'wins50', icon: '📚', name: 'Habitué', desc: 'Résous 50 problèmes', goal: 50, value: solved },
  { id: 'wins100', icon: '💯', name: 'Centurion', desc: 'Résous 100 problèmes', goal: 100, value: solved },
  { id: 'wins500', icon: '🏛️', name: 'Acharné', desc: 'Résous 500 problèmes', goal: 500, value: solved },
  { id: 'wins1000', icon: '🌟', name: 'Légende', desc: 'Résous 1000 problèmes', goal: 1000, value: solved },

  // Séries
  { id: 'streak5', icon: '🔥', name: 'En forme', desc: 'Réussis 5 problèmes d’affilée', goal: 5, value: (p) => p.bestStreak },
  { id: 'streak10', icon: '☄️', name: 'Inarrêtable', desc: 'Réussis 10 problèmes d’affilée', goal: 10, value: (p) => p.bestStreak },
  { id: 'streak25', icon: '🤖', name: 'Machine', desc: 'Réussis 25 problèmes d’affilée', goal: 25, value: (p) => p.bestStreak },

  // Rangs
  { id: 'rankN', icon: '♞', name: 'Rang Cavalier', desc: 'Atteins 800 points', goal: 800, value: (p) => p.peakRating },
  { id: 'rankB', icon: '♝', name: 'Rang Fou', desc: 'Atteins 1100 points', goal: 1100, value: (p) => p.peakRating },
  { id: 'rankR', icon: '♜', name: 'Rang Tour', desc: 'Atteins 1400 points', goal: 1400, value: (p) => p.peakRating },
  { id: 'rankQ', icon: '♛', name: 'Rang Dame', desc: 'Atteins 1700 points', goal: 1700, value: (p) => p.peakRating },
  { id: 'rankK', icon: '♚', name: 'Rang Roi', desc: 'Atteins 2000 points', goal: 2000, value: (p) => p.peakRating },

  // Thèmes
  { id: 'mate25', icon: '👑', name: 'Chasseur de rois', desc: 'Trouve 25 mats', goal: 25, value: (p) => theme(p, 'mate') },
  { id: 'fork10', icon: '🍴', name: 'Fourchette d’or', desc: 'Réussis 10 fourchettes', goal: 10, value: (p) => theme(p, 'fork') },
  { id: 'pin10', icon: '📌', name: 'Épingleur', desc: 'Réussis 10 clouages', goal: 10, value: (p) => theme(p, 'pin') },
  { id: 'sac10', icon: '💥', name: 'Kamikaze', desc: 'Réussis 10 sacrifices', goal: 10, value: (p) => theme(p, 'sacrifice') },
  { id: 'end10', icon: '🏁', name: 'Finisseur', desc: 'Réussis 10 finales', goal: 10, value: (p) => theme(p, 'endgame') },
  { id: 'promo', icon: '⬆️', name: 'Promu', desc: 'Réussis un problème avec promotion', goal: 1, value: (p) => theme(p, 'promotion') },
  { id: 'giant', icon: '🗿', name: 'Tueur de géant', desc: 'Réussis un problème classé 300 points au-dessus de toi', goal: 300, value: (p) => Math.max(0, p.stats.bestUpset) },

  // Régularité et défis
  { id: 'days3', icon: '📅', name: 'Régulier', desc: 'Joue 3 jours d’affilée', goal: 3, value: (p) => p.stats.bestDayStreak },
  { id: 'days7', icon: '🗓️', name: 'Une semaine pile', desc: 'Joue 7 jours d’affilée', goal: 7, value: (p) => p.stats.bestDayStreak },
  { id: 'daily1', icon: '🎯', name: 'Défi relevé', desc: 'Réussis un défi du jour', goal: 1, value: (p) => p.stats.dailyDone },
  { id: 'daily25', icon: '🎖️', name: 'Assidu', desc: 'Réussis 25 défis du jour', goal: 25, value: (p) => p.stats.dailyDone },
  { id: 'perfect', icon: '✨', name: 'Journée parfaite', desc: 'Réussis les 3 défis du jour', goal: 1, value: (p) => p.stats.perfectDays },
  { id: 'night', icon: '🦉', name: 'Oiseau de nuit', desc: 'Réussis un problème entre minuit et 5 h', goal: 1, value: (p) => p.stats.night },

  // Sprint
  { id: 'sprint1', icon: '⚡', name: 'Sprinteur', desc: 'Termine ton premier sprint', goal: 1, value: (p) => p.stats.sprintsPlayed },
  { id: 'sprint10', icon: '🏃', name: 'Rapide', desc: 'Marque 10 points en un sprint', goal: 10, value: (p) => bestSprint(p) },
  { id: 'sprint20', icon: '🚀', name: 'Fusée', desc: 'Marque 20 points en un sprint', goal: 20, value: (p) => bestSprint(p) },
  { id: 'sprint30', icon: '🌩️', name: 'Éclair', desc: 'Marque 30 points en un sprint', goal: 30, value: (p) => bestSprint(p) },
  { id: 'combo10', icon: '🔗', name: 'Combo x10', desc: 'Enchaîne 10 réussites dans un sprint', goal: 10, value: (p) => p.stats.bestCombo },
];

function bestSprint(p) {
  return Math.max(0, ...Object.values(p.stats.sprintBest));
}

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
