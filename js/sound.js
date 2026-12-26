// Sons de l'appli.
// Les pièces utilisent de vrais enregistrements (petit objet en bois posé sur
// une table, licence CC0) ; les autres effets sont de petites notes
// synthétisées.
let ctx = null;
let master = null;
let volume = 0.8;
export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// Sortie commune à tous les sons (réglée par le volume général).
export function output() {
  audio();
  return master;
}
export function setVolume(v) {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume;
}

// Jeux de sons pour les pièces (enregistrements CC0, voir sounds/LICENSE-CC0.txt).
export const SOUND_SETS = [
  { key: 'bois', label: 'Bois' },
  { key: 'toc', label: 'Toc' },
  { key: 'feutre', label: 'Feutre' },
  { key: 'pierre', label: 'Pierre' },
  { key: 'clic', label: 'Clic' },
  { key: 'clavier', label: 'Clavier' },
  { key: 'pop', label: 'Pop' },
];
const urlFor = (set, kind) => (set === 'bois' ? `sounds/${kind}.mp3` : `sounds/${set}-${kind}.mp3`);
let currentSet = 'bois';
const raw = {}; // url -> fichier téléchargé, pas encore décodé
const buffers = {}; // url -> son prêt à jouer (ou promesse)

// Téléchargement à l'avance, décodage au premier son
// (les navigateurs n'autorisent l'audio qu'après une action de l'utilisateur).
function preload(set) {
  for (const kind of ['move', 'capture']) {
    const url = urlFor(set, kind);
    if (!raw[url]) raw[url] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }
}
preload(currentSet);

async function decode(k) {
  const ac = audio();
  const data = await raw[k];
  if (!ac || !data) return null;
  try {
    // copie : decodeAudioData « consomme » le tampon qu'on lui donne
    return await ac.decodeAudioData(data.slice(0));
  } catch {
    return null;
  }
}

function sample(k, gain = 1) {
  const ac = audio();
  if (!ac) return;
  const play = (buf) => {
    if (!buf) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const g = ac.createGain();
    g.gain.value = gain;
    src.connect(g).connect(master);
    src.start();
  };
  if (!raw[k]) raw[k] = fetch(k).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  if (buffers[k] instanceof AudioBuffer) return play(buffers[k]);
  if (!buffers[k]) buffers[k] = decode(k).then((b) => (buffers[k] = b));
  buffers[k].then?.(play);
}

function tone(ac, t, freq, dur, type = 'sine', gain = 0.15) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sfx = {
  enabled: true,
  setSet(set) {
    currentSet = SOUND_SETS.some((s) => s.key === set) ? set : 'bois';
    preload(currentSet);
  },
  // Fait écouter un jeu de sons : un déplacement puis une prise.
  preview(set) {
    try {
      sample(urlFor(set, 'move'), 0.9);
      setTimeout(() => sample(urlFor(set, 'capture'), 1), 380);
    } catch { /* rien */ }
  },
  play(kind) {
    if (!this.enabled) return;
    try {
      if (kind === 'move') return sample(urlFor(currentSet, 'move'), 0.9);
      if (kind === 'capture') return sample(urlFor(currentSet, 'capture'), 1);
      const ac = audio();
      if (!ac) return;
      const t = ac.currentTime + 0.01;
      switch (kind) {
        case 'good': tone(ac, t, 660, 0.18); tone(ac, t + 0.1, 990, 0.3); break;
        case 'bad': tone(ac, t, 220, 0.25, 'triangle', 0.2); tone(ac, t + 0.12, 165, 0.3, 'triangle', 0.2); break;
        case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(ac, t + i * 0.08, f, 0.35, 'sine', 0.12)); break;
        case 'level': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(ac, t + i * 0.09, f, 0.5, 'triangle', 0.12)); break;
      }
    } catch {
      /* pas de son, tant pis */
    }
  },
};
