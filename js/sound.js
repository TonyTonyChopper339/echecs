// Sons de l'appli.
// Les pièces utilisent de vrais enregistrements (petit objet en bois posé sur
// une table, licence CC0) ; les autres effets sont de petites notes
// synthétisées.
let ctx = null;
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const SAMPLES = { move: 'sounds/move.mp3', capture: 'sounds/capture.mp3' };
const raw = {}; // fichiers téléchargés, pas encore décodés
const buffers = {}; // sons prêts à jouer

// Téléchargement dès le chargement de la page, décodage au premier son
// (les navigateurs n'autorisent l'audio qu'après une action de l'utilisateur).
for (const [k, url] of Object.entries(SAMPLES)) {
  raw[k] = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
}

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
    src.connect(g).connect(ac.destination);
    src.start();
  };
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
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sfx = {
  enabled: true,
  play(kind) {
    if (!this.enabled) return;
    try {
      if (kind === 'move') return sample('move', 0.9);
      if (kind === 'capture') return sample('capture', 1);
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
