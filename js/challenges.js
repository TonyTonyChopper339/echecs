// Défis du jour : 3 défis tirés au sort chaque jour, propres à chaque joueur.

const THEME_CHOICES = [
  { key: 'fork', label: 'fourchettes', one: 'fourchette' },
  { key: 'endgame', label: 'finales', one: 'finale' },
  { key: 'sacrifice', label: 'sacrifices', one: 'sacrifice' },
  { key: 'pin', label: 'clouages', one: 'clouage' },
];

// Chaque modèle fabrique un défi (avec un générateur aléatoire déterministe)
// et sait faire progresser ce défi à partir d'un événement.
const TEMPLATES = {
  solve: {
    make: (rnd) => {
      const n = [3, 5, 8][Math.floor(rnd() * 3)];
      return { icon: '🧩', label: `Résous ${n} problèmes`, goal: n };
    },
    apply: (c, ev) => (ev.type === 'puzzle' && ev.res === 'win' ? c.progress + 1 : c.progress),
  },
  streak: {
    make: (rnd) => {
      const n = [3, 4, 5][Math.floor(rnd() * 3)];
      return { icon: '🔥', label: `Réussis ${n} problèmes d’affilée`, goal: n };
    },
    apply: (c, ev, p) => (ev.type === 'puzzle' && ev.mode === 'train' ? Math.max(c.progress, p.streak) : c.progress),
  },
  mate: {
    make: (rnd) => {
      const n = 2 + Math.floor(rnd() * 2);
      return { icon: '👑', label: `Trouve ${n} mats`, goal: n };
    },
    apply: (c, ev) => (ev.type === 'puzzle' && ev.res === 'win' && ev.puzzle.themes.includes('mate') ? c.progress + 1 : c.progress),
  },
  theme: {
    make: (rnd) => {
      const t = THEME_CHOICES[Math.floor(rnd() * THEME_CHOICES.length)];
      return { icon: '🎯', label: `Réussis 2 ${t.label}`, goal: 2, theme: t.key };
    },
    apply: (c, ev) => (ev.type === 'puzzle' && ev.res === 'win' && ev.puzzle.themes.includes(c.theme) ? c.progress + 1 : c.progress),
  },
  hard: {
    make: () => ({ icon: '💪', label: 'Réussis un problème plus fort que toi (+100)', goal: 1 }),
    apply: (c, ev) => (ev.type === 'puzzle' && ev.res === 'win' && ev.puzzle.rating >= ev.ratingBefore + 100 ? c.progress + 1 : c.progress),
  },
  sprintScore: {
    make: (rnd) => {
      const n = [8, 10, 12][Math.floor(rnd() * 3)];
      return { icon: '⚡', label: `Marque ${n} points en un sprint`, goal: n };
    },
    apply: (c, ev) => (ev.type === 'sprint' ? Math.max(c.progress, ev.score) : c.progress),
  },
  sprintPlay: {
    make: () => ({ icon: '⏱️', label: 'Termine 2 sprints', goal: 2 }),
    apply: (c, ev) => (ev.type === 'sprint' ? c.progress + 1 : c.progress),
  },
};

export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function seeded(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// Crée les défis du jour s'ils n'existent pas encore pour aujourd'hui.
export function ensureDaily(p) {
  const date = today();
  if (p.daily?.date === date) return p.daily;
  const rnd = seeded(date + p.id);
  const ids = Object.keys(TEMPLATES);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  // Au plus un défi de sprint par jour.
  const chosen = [];
  for (const id of ids) {
    if (chosen.length === 3) break;
    if (id.startsWith('sprint') && chosen.some((c) => c.startsWith('sprint'))) continue;
    chosen.push(id);
  }
  p.daily = {
    date,
    items: chosen.map((tid) => ({ tid, progress: 0, done: false, ...TEMPLATES[tid].make(rnd) })),
  };
  return p.daily;
}

// Fait avancer les défis ; renvoie ceux qui viennent d'être réussis.
export function applyChallenges(p, ev) {
  const daily = ensureDaily(p);
  const fresh = [];
  for (const c of daily.items) {
    if (c.done) continue;
    c.progress = Math.min(c.goal, TEMPLATES[c.tid].apply(c, ev, p));
    if (c.progress >= c.goal) {
      c.done = true;
      fresh.push(c);
    }
  }
  return fresh;
}
