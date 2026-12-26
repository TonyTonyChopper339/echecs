// Célébrations : sons de stade quand on réussit un problème (et, si on veut,
// quand on rate). Tout est fabriqué ici : bruitages synthétisés (foule, corne,
// sifflet, boum…) et cris prononcés par la voix de synthèse du navigateur.
// On peut aussi importer ses propres sons.

export const CHEERS = [
  { key: 'off', label: 'Aucune', icon: '🔇' },
  { key: 'goal', label: 'Goooal !', icon: '⚽' },
  { key: 'haaland', label: 'Haaland Haaland', icon: '🤖' },
  { key: 'siuu', label: 'Siuuu', icon: '🐐' },
  { key: 'bang', label: 'Bang bang', icon: '💥' },
  { key: 'horn', label: 'Corne de stade', icon: '📯' },
  { key: 'random', label: 'Au hasard', icon: '🎲' },
  { key: 'custom', label: 'Mon son', icon: '🎵' },
];

export const FAILS = [
  { key: 'off', label: 'Aucun', icon: '🔇' },
  { key: 'trombone', label: 'Trombone triste', icon: '🎺' },
  { key: 'nooo', label: 'Nooon !', icon: '😱' },
  { key: 'boo', label: 'Sifflets', icon: '👎' },
  { key: 'custom', label: 'Mon son', icon: '🎵' },
];

export const WHEN = [
  { key: 'all', label: 'À chaque réussite' },
  { key: 'streak', label: 'Les séries (3, 5, 10…)' },
  { key: 'hard', label: 'Les problèmes durs' },
];

// Faut-il fêter cette réussite ?
export function shouldCheer(when, { streak = 0, gap = 0 } = {}) {
  if (when === 'streak') return streak === 3 || (streak >= 5 && streak % 5 === 0);
  if (when === 'hard') return gap >= 50;
  return true;
}

// ---------------------------------------------------------------- audio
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

let noiseBuf = null;
function noise(ac) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  return src;
}

function env(g, t, attack, hold, release, peak) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
}

// Foule qui explose : deux couches de bruit filtré, avec des vagues.
function crowd(ac, t, dur = 2.6, peak = 0.35) {
  const out = ac.createGain();
  env(out, t, 0.25, dur * 0.45, dur * 0.55, peak);
  out.connect(ac.destination);
  for (const [freq, q, gain] of [[350, 0.7, 0.9], [1100, 0.6, 0.7], [2600, 1.2, 0.25]]) {
    const n = noise(ac);
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ac.createGain();
    g.gain.value = gain;
    // vagues de clameur
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    lfo.frequency.value = 2 + Math.random() * 3;
    lg.gain.value = gain * 0.35;
    lfo.connect(lg).connect(g.gain);
    n.connect(f).connect(g).connect(out);
    n.start(t, Math.random());
    n.stop(t + dur + 0.1);
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }
}

// Corne de stade : accord de dents de scie, « tuut tuut tuuuut ».
function horn(ac, t, pattern = [0.22, 0.22, 0.9]) {
  let at = t;
  for (const len of pattern) {
    const out = ac.createGain();
    env(out, at, 0.03, len - 0.08, 0.12, 0.16);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    lp.connect(out).connect(ac.destination);
    for (const f of [233, 466.6, 349.2, 588]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.97, at);
      o.frequency.linearRampToValueAtTime(f, at + 0.06);
      o.connect(lp);
      o.start(at);
      o.stop(at + len + 0.2);
    }
    at += len + 0.08;
  }
  return at;
}

// Coup de sifflet d'arbitre (trille).
function whistle(ac, t, len = 0.55) {
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.value = 2900;
  const trill = ac.createOscillator();
  const tg = ac.createGain();
  trill.frequency.value = 28;
  tg.gain.value = 180;
  trill.connect(tg).connect(o.frequency);
  const g = ac.createGain();
  env(g, t, 0.01, len, 0.08, 0.12);
  o.connect(g).connect(ac.destination);
  o.start(t);
  trill.start(t);
  o.stop(t + len + 0.15);
  trill.stop(t + len + 0.15);
}

// Gros boum (pétard, grosse caisse) : sinus qui plonge + souffle.
function boom(ac, t, size = 1) {
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(140 * size, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.45);
  const g = ac.createGain();
  env(g, t, 0.005, 0.05, 0.5, 0.7);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + 0.7);
  const n = noise(ac);
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(3000, t);
  f.frequency.exponentialRampToValueAtTime(200, t + 0.4);
  const ng = ac.createGain();
  env(ng, t, 0.003, 0.02, 0.35, 0.5);
  n.connect(f).connect(ng).connect(ac.destination);
  n.start(t);
  n.stop(t + 0.6);
}

// Tapement de pieds + clap (rythme de chant de tribune).
function stomp(ac, t) {
  boom(ac, t, 0.55);
  const n = noise(ac);
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1500;
  f.Q.value = 0.8;
  const g = ac.createGain();
  env(g, t + 0.18, 0.002, 0.01, 0.12, 0.45);
  n.connect(f).connect(g).connect(ac.destination);
  n.start(t + 0.18);
  n.stop(t + 0.4);
}

// Trombone triste : quatre notes qui descendent, la dernière qui tremble.
function trombone(ac, t) {
  const notes = [[233, 0.38], [220, 0.38], [207.6, 0.38], [196, 1.1]];
  let at = t;
  notes.forEach(([f, len], i) => {
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    if (i === 3) {
      const vib = ac.createOscillator();
      const vg = ac.createGain();
      vib.frequency.value = 6;
      vg.gain.value = 5;
      vib.connect(vg).connect(o.frequency);
      vib.start(at);
      vib.stop(at + len + 0.1);
    }
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const g = ac.createGain();
    env(g, at, 0.04, len - 0.12, 0.1, 0.18);
    o.connect(lp).connect(g).connect(ac.destination);
    o.start(at);
    o.stop(at + len + 0.1);
    at += len;
  });
}

// Sifflets de la foule (huées).
function boo(ac, t, dur = 1.8) {
  for (let i = 0; i < 7; i++) {
    const o = ac.createOscillator();
    o.type = 'sine';
    const f0 = 1700 + Math.random() * 1200;
    const st = t + Math.random() * 0.4;
    o.frequency.setValueAtTime(f0, st);
    o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.2), st + dur * 0.8);
    const g = ac.createGain();
    env(g, st, 0.08, dur * 0.5, dur * 0.3, 0.03);
    o.connect(g).connect(ac.destination);
    o.start(st);
    o.stop(st + dur + 0.1);
  }
  crowd(ac, t, dur, 0.12);
}

// ---------------------------------------------------------------- voix
function say(text, { lang = 'en-US', rate = 1, pitch = 1, volume = 1, delay = 0 } = {}) {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
  setTimeout(() => {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = rate;
      u.pitch = pitch;
      u.volume = volume;
      const voices = synth.getVoices();
      const pref = lang.slice(0, 2);
      u.voice = voices.find((v) => v.lang?.startsWith(lang) && /google|natural|premium/i.test(v.name))
        || voices.find((v) => v.lang?.startsWith(lang))
        || voices.find((v) => v.lang?.startsWith(pref))
        || null;
      synth.speak(u);
    } catch { /* pas de voix sur cet appareil */ }
  }, delay);
}
// Certains navigateurs chargent la liste des voix en retard.
try { window.speechSynthesis?.getVoices(); } catch { /* rien */ }

// ---------------------------------------------------------------- sons importés
const CUSTOM_KEY = (slot) => `echecs.son.${slot}`;
const customBuf = {};

export function customName(slot) {
  try { return JSON.parse(localStorage.getItem(CUSTOM_KEY(slot)) || 'null')?.name || null; } catch { return null; }
}

export async function setCustom(slot, file) {
  if (!file) return;
  if (file.size > 900 * 1024) throw new Error('Fichier trop lourd (900 Ko maximum).');
  const data = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    r.readAsDataURL(file);
  });
  // On vérifie que le navigateur sait le lire.
  const ac = audio();
  if (ac) {
    const bytes = await (await fetch(data)).arrayBuffer();
    try { customBuf[slot] = await ac.decodeAudioData(bytes); } catch { throw new Error('Ce fichier n’est pas un son lisible.'); }
  }
  try {
    localStorage.setItem(CUSTOM_KEY(slot), JSON.stringify({ name: file.name, data }));
  } catch {
    throw new Error('Plus de place pour enregistrer ce son sur cet appareil.');
  }
}

async function playCustom(slot) {
  const ac = audio();
  if (!ac) return;
  if (!customBuf[slot]) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CUSTOM_KEY(slot)) || 'null'); } catch { /* rien */ }
    if (!saved?.data) return;
    try { customBuf[slot] = await ac.decodeAudioData(await (await fetch(saved.data)).arrayBuffer()); } catch { return; }
  }
  const src = ac.createBufferSource();
  src.buffer = customBuf[slot];
  src.connect(ac.destination);
  src.start();
}

// ---------------------------------------------------------------- lecture
const PRESETS = {
  goal(ac, t) {
    whistle(ac, t, 0.45);
    crowd(ac, t + 0.35, 3, 0.4);
    say('Goooooal! Goal! Goal!', { lang: 'en-US', rate: 0.75, pitch: 1.35, delay: 380 });
  },
  haaland(ac, t) {
    // « Haa-land ! » ×3 sur le rythme des tribunes
    for (let i = 0; i < 3; i++) stomp(ac, t + i * 0.62);
    crowd(ac, t, 2.4, 0.22);
    say('Haaland! Haaland! Haaland!', { lang: 'en-GB', rate: 0.95, pitch: 1.05 });
  },
  siuu(ac, t) {
    crowd(ac, t + 0.75, 2.2, 0.38);
    boom(ac, t + 0.8, 1);
    say('Siiiuuuu!', { lang: 'es-ES', rate: 0.6, pitch: 1.4 });
  },
  bang(ac, t) {
    boom(ac, t + 0.05, 1.2);
    boom(ac, t + 0.42, 1);
    crowd(ac, t + 0.5, 1.8, 0.25);
    say('Bang bang!', { lang: 'en-US', rate: 1.05, pitch: 0.8, delay: 120 });
  },
  horn(ac, t) {
    const end = horn(ac, t);
    crowd(ac, t + 0.3, Math.max(1.6, end - t), 0.25);
  },
};
const FAIL_PRESETS = {
  trombone: (ac, t) => trombone(ac, t),
  nooo: (ac, t) => {
    crowd(ac, t, 1.2, 0.1);
    say('Nooooon !', { lang: 'fr-FR', rate: 0.7, pitch: 0.8 });
  },
  boo: (ac, t) => boo(ac, t),
};

export function cheer(kind) {
  if (!kind || kind === 'off') return false;
  try {
    if (kind === 'custom') { playCustom('win'); return true; }
    const ac = audio();
    if (!ac) return false;
    const keys = Object.keys(PRESETS);
    const k = kind === 'random' ? keys[Math.floor(Math.random() * keys.length)] : kind;
    PRESETS[k]?.(ac, ac.currentTime + 0.02);
    return !!PRESETS[k];
  } catch {
    return false;
  }
}

export function fail(kind) {
  if (!kind || kind === 'off') return false;
  try {
    if (kind === 'custom') { playCustom('fail'); return true; }
    const ac = audio();
    if (!ac) return false;
    FAIL_PRESETS[kind]?.(ac, ac.currentTime + 0.02);
    return !!FAIL_PRESETS[kind];
  } catch {
    return false;
  }
}
