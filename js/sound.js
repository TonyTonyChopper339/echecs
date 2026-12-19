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

function knock(ac, t, freq, gain) {
  const len = 0.05;
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.2;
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
        case 'move': knock(ac, t, 1600, 1.4); break;
        case 'capture': knock(ac, t, 900, 2.2); knock(ac, t + 0.03, 1400, 1); break;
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
