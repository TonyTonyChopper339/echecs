// Petits sons synthétisés (aucun fichier audio à héberger).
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

// « Toc » de pièce en bois : une note grave très courte dont la hauteur
// retombe aussitôt, plus un léger clic d'attaque, sans souffle.
function wood(ac, t, { from, to, dur, gain }) {
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function tick(ac, t, gain) {
  const len = Math.floor(ac.sampleRate * 0.006);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 2500;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t);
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
      const ac = audio();
      if (!ac) return;
      const t = ac.currentTime + 0.01;
      switch (kind) {
        case 'move':
          wood(ac, t, { from: 520, to: 190, dur: 0.07, gain: 0.32 });
          tick(ac, t, 0.12);
          break;
        case 'capture':
          wood(ac, t, { from: 420, to: 140, dur: 0.1, gain: 0.42 });
          wood(ac, t + 0.035, { from: 600, to: 230, dur: 0.06, gain: 0.22 });
          tick(ac, t, 0.18);
          break;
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
