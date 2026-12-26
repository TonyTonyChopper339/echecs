// Célébrations : un son quand on réussit un problème (et, si on veut, quand on
// rate). Les sons proposés sont de vrais enregistrements libres de droits
// (SFX Kit de Wyzowl, CC0). Chacun peut aussi importer ses propres sons : ils
// restent sur son appareil (IndexedDB) et ne sont jamais publiés.
import { audio, output } from './sound.js';

export const CHEERS = [
  { key: 'off', label: 'Aucune', icon: '🔇' },
  { key: 'applaudissements', label: 'Ovation', icon: '👏' },
  { key: 'feu-artifice', label: 'Feu d’artifice', icon: '🎆' },
  { key: 'petard', label: 'Pétard de fête', icon: '🎉' },
  { key: 'tambour', label: 'Tambour géant', icon: '🥁' },
  { key: 'boum', label: 'Gros boum', icon: '💥' },
  { key: 'tonnerre', label: 'Tonnerre', icon: '⚡' },
  { key: 'tada', label: 'Ta-da', icon: '✨' },
  { key: 'random', label: 'Au hasard', icon: '🎲' },
  { key: 'custom', label: 'Mes sons', icon: '🎵' },
];

export const FAILS = [
  { key: 'off', label: 'Aucun', icon: '🔇' },
  { key: 'ballon', label: 'Ballon dégonflé', icon: '🎈' },
  { key: 'womp', label: 'Womp womp', icon: '😬' },
  { key: 'bonk', label: 'Bonk', icon: '🔨' },
  { key: 'buzzer', label: 'Buzzer', icon: '🚫' },
  { key: 'custom', label: 'Mes sons', icon: '🎵' },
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

let cheerVolume = 0.8;
export function setCheerVolume(v) {
  cheerVolume = Math.max(0, Math.min(1, v));
}

// ---------------------------------------------------------------- lecture
const cache = {}; // clé -> AudioBuffer (ou promesse)
let playing = null; // une seule célébration à la fois

function play(buf) {
  const ac = audio();
  if (!ac || !buf) return;
  try { playing?.stop(); } catch { /* déjà fini */ }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const g = ac.createGain();
  g.gain.value = cheerVolume;
  src.connect(g).connect(output());
  src.start();
  playing = src;
  src.onended = () => { if (playing === src) playing = null; };
}

async function decode(bytes) {
  const ac = audio();
  if (!ac || !bytes) return null;
  try { return await ac.decodeAudioData(bytes.slice(0)); } catch { return null; }
}

function playFile(name) {
  const k = `f:${name}`;
  if (cache[k] instanceof AudioBuffer) return play(cache[k]);
  if (!cache[k]) {
    cache[k] = fetch(`sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then(decode)
      .then((b) => (cache[k] = b));
  }
  cache[k].then?.(play);
}

// Télécharge à l'avance le son choisi, pour qu'il parte sans délai.
export function preload(kind, slot = 'win') {
  if (!kind || ['off', 'random', 'custom'].includes(kind)) return;
  const name = `${slot === 'win' ? 'fete' : 'rate'}-${kind}`;
  const k = `f:${name}`;
  if (!cache[k]) cache[k] = fetch(`sounds/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then(decode).then((b) => (cache[k] = b));
}

// ---------------------------------------------------------------- mes sons
// Base locale (IndexedDB) : { id, slot: 'win' | 'fail', name, data }
const DB = 'echecs-sons';
let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('sons', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction('sons', mode);
    const res = fn(t.objectStore('sons'));
    t.oncomplete = () => resolve(res?.result ?? res);
    t.onerror = () => reject(t.error);
  });
}

let mine = null; // liste en mémoire : [{ id, slot, name }]
export async function listMine() {
  if (!mine) {
    try {
      const all = await tx('readonly', (st) => st.getAll());
      mine = (all || []).map(({ id, slot, name }) => ({ id, slot, name }));
    } catch {
      mine = [];
    }
    await migrateOld();
  }
  return mine;
}

// Ancienne version : un seul son par emplacement, gardé dans localStorage.
async function migrateOld() {
  for (const slot of ['win', 'fail']) {
    const key = `echecs.son.${slot}`;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* rien */ }
    if (!saved?.data) continue;
    try {
      const bytes = await (await fetch(saved.data)).arrayBuffer();
      await addRaw(slot, saved.name || 'Mon son', bytes);
      localStorage.removeItem(key);
    } catch { /* on réessaiera */ }
  }
}

async function addRaw(slot, name, bytes) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await tx('readwrite', (st) => st.put({ id, slot, name, data: bytes }));
  mine = mine || [];
  mine.push({ id, slot, name });
  return id;
}

export async function addMine(slot, file) {
  if (!file) return null;
  if (file.size > 3 * 1024 * 1024) throw new Error(`${file.name} : fichier trop lourd (3 Mo maximum).`);
  const bytes = await file.arrayBuffer();
  const buf = await decode(bytes);
  if (!buf) throw new Error(`${file.name} : ce n’est pas un son lisible.`);
  await listMine();
  const id = await addRaw(slot, file.name.replace(/\.[a-z0-9]+$/i, ''), bytes);
  cache[`m:${id}`] = buf;
  return id;
}

export async function removeMine(id) {
  await tx('readwrite', (st) => st.delete(id));
  mine = (mine || []).filter((m) => m.id !== id);
  delete cache[`m:${id}`];
}

export async function playMine(id) {
  const k = `m:${id}`;
  if (!(cache[k] instanceof AudioBuffer)) {
    const rec = await tx('readonly', (st) => st.get(id));
    cache[k] = await decode(rec?.data);
  }
  play(cache[k]);
}

async function playMineRandom(slot) {
  const list = (await listMine()).filter((m) => m.slot === slot);
  if (!list.length) return false;
  await playMine(list[Math.floor(Math.random() * list.length)].id);
  return true;
}

// ---------------------------------------------------------------- appels
const WIN_KEYS = CHEERS.map((c) => c.key).filter((k) => !['off', 'random', 'custom'].includes(k));

export function cheer(kind) {
  if (!kind || kind === 'off') return false;
  try {
    if (kind === 'custom') {
      playMineRandom('win').catch(() => {});
      return true;
    }
    const k = kind === 'random' ? WIN_KEYS[Math.floor(Math.random() * WIN_KEYS.length)] : kind;
    if (!WIN_KEYS.includes(k)) return false;
    playFile(`fete-${k}`);
    return true;
  } catch {
    return false;
  }
}

export function fail(kind) {
  if (!kind || kind === 'off') return false;
  try {
    if (kind === 'custom') {
      playMineRandom('fail').catch(() => {});
      return true;
    }
    if (!FAILS.some((f) => f.key === kind)) return false;
    playFile(`rate-${kind}`);
    return true;
  } catch {
    return false;
  }
}
