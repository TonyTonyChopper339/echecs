// Célébrations : un son quand on réussit un problème (et, si on veut, quand on
// rate). Les sons proposés sont de vrais enregistrements libres de droits
// (SFX Kit de Wyzowl, CC0). Chacun peut aussi importer ses propres sons : ils
// restent sur son appareil (IndexedDB) et ne sont jamais publiés.
import { audio, output } from './sound.js';

export const CHEERS = [
  { key: 'off', label: 'Son normal', icon: '🔔' },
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
  { key: 'off', label: 'Son normal', icon: '🔔' },
  { key: 'ballon', label: 'Ballon dégonflé', icon: '🎈' },
  { key: 'womp', label: 'Womp womp', icon: '😬' },
  { key: 'bonk', label: 'Bonk', icon: '🔨' },
  { key: 'buzzer', label: 'Buzzer', icon: '🚫' },
  { key: 'random', label: 'Au hasard', icon: '🎲' },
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

let cheerVolume = 0.35;
export function setCheerVolume(v) {
  cheerVolume = Math.max(0, Math.min(1, v));
}

// ---------------------------------------------------------------- lecture
const cache = {}; // clé -> AudioBuffer (ou promesse)
let playing = null; // une seule célébration à la fois
const MAX_SECONDS = 10;
let maxSeconds = 5; // réglable : durée maximale d'une célébration (10 s au plus)
export function setCheerMax(sec) {
  maxSeconds = Math.max(1, Math.min(MAX_SECONDS, Number(sec) || MAX_SECONDS));
}

function play(buf, from = 0) {
  const ac = audio();
  if (!ac || !buf) return;
  const start = Math.max(0, Math.min(from || 0, buf.duration - 0.05));
  try { playing?.stop(); } catch { /* déjà fini */ }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const g = ac.createGain();
  g.gain.value = cheerVolume;
  src.connect(g).connect(output());
  const t = ac.currentTime;
  src.start(t, start);
  // Durée maximale (10 s au plus) : au-delà, on baisse le son puis on coupe.
  if (buf.duration - start > maxSeconds) {
    const fade = Math.min(0.8, maxSeconds * 0.25);
    g.gain.setValueAtTime(cheerVolume, t + maxSeconds - fade);
    g.gain.linearRampToValueAtTime(0.0001, t + maxSeconds);
    src.stop(t + maxSeconds + 0.05);
  }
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
  if (!kind || ['off', 'random', 'custom', 'bande'].includes(kind)) return;
  if (kind.startsWith('repo:')) {
    const file = kind.slice(5);
    const k = `r:${slot}/${file}`;
    if (!cache[k]) cache[k] = fetch(`${DIRS[slot]}/${encodeURIComponent(file)}`).then((r) => (r.ok ? r.arrayBuffer() : null)).then(decode).then((b) => (cache[k] = b));
    return;
  }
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
      const req = indexedDB.open(DB, 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('sons')) d.createObjectStore('sons', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function tx(mode, fn, store = 'sons') {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const res = fn(t.objectStore(store));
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

async function addRaw(slot, name, bytes, mime = 'audio/mpeg') {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  await tx('readwrite', (st) => st.put({ id, slot, name, data: bytes, mime }));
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
  const id = await addRaw(slot, file.name.replace(/\.[a-z0-9]+$/i, ''), bytes, /^audio\//.test(file.type) ? file.type : 'audio/mpeg');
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

// ---------------------------------------------------------------- sons du dépôt
// Les fichiers audio déposés dans sounds/reussite/ et sounds/rate/ du dépôt
// GitHub apparaissent pour tout le monde. GitHub Pages ne sait pas lister un
// dossier : on demande la liste à l'API de GitHub (gardée une heure).
const AUDIO_EXT = /\.(mp3|ogg|wav|m4a|aac|webm|opus)$/i;
const DIRS = { win: 'sounds/reussite', fail: 'sounds/rate' };
const REPO_KEY = 'echecs.sons-depot.v1';
let repoSounds = null; // { win: [{ file, label }], fail: [...] }
// Réglages facultatifs par fichier, dans sounds/reussite/reglages.json (et rate/) :
// { "mon son.mp3": { "debut": 1.5, "fin": 6, "nom": "Siuuu" } }
let repoTweaks = { win: {}, fail: {} };

function repoInfo() {
  // https://<owner>.github.io/<repo>/  →  owner, repo
  const gh = location.hostname.endsWith('.github.io');
  return {
    owner: gh ? location.hostname.split('.')[0] : 'TonyTonyChopper339',
    repo: gh ? (location.pathname.split('/')[1] || 'echecs') : 'echecs',
  };
}

// Nom affiché : sans extension, parenthèses, crochets ni émojis.
export const labelOf = (file) => file
  .replace(AUDIO_EXT, '')
  .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
  .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
  .replace(/_+/g, ' ')
  .replace(/\s+-\s+/g, ' – ')
  .replace(/\s+/g, ' ')
  .replace(/^[\s–-]+|[\s–-]+$/g, '')
  .trim() || file;

export function repoList() {
  return repoSounds || { win: [], fail: [] };
}

export async function loadRepoSounds(force = false) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(REPO_KEY) || 'null'); } catch { /* rien */ }
  if (!force && saved && Date.now() - saved.at < 3600 * 1000) {
    repoTweaks = saved.tweaks || repoTweaks;
    return (repoSounds = saved.list);
  }
  const { owner, repo } = repoInfo();
  const list = { win: [], fail: [] };
  try {
    for (const slot of ['win', 'fail']) {
      repoTweaks[slot] = await fetch(`${DIRS[slot]}/reglages.json`, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}));
      const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${DIRS[slot]}`, { headers: { Accept: 'application/vnd.github+json' } });
      if (r.status === 404) continue; // dossier pas encore créé
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      const items = await r.json();
      list[slot] = (Array.isArray(items) ? items : [])
        .filter((it) => it.type === 'file' && AUDIO_EXT.test(it.name))
        .map((it) => ({ file: it.name, label: String(repoTweaks[slot]?.[it.name]?.nom || '').slice(0, 40) || labelOf(it.name) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
    }
    repoSounds = list;
    try { localStorage.setItem(REPO_KEY, JSON.stringify({ at: Date.now(), list, tweaks: repoTweaks })); } catch { /* rien */ }
  } catch {
    repoSounds = saved?.list || list; // limite de l'API atteinte, ou hors ligne
  }
  return repoSounds;
}

function playRepo(slot, file) {
  const k = `r:${slot}/${file}`;
  const tw = repoTweaks[slot]?.[file] || {};
  const from = Number(tw.debut) || 0;
  const until = Number(tw.fin) || 0;
  if (cache[k] instanceof AudioBuffer) return playCut(cache[k], from, until);
  if (!cache[k]) {
    cache[k] = fetch(`${DIRS[slot]}/${encodeURIComponent(file)}`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then(decode)
      .then((b) => (cache[k] = b));
  }
  cache[k].then?.((b) => playCut(b, from, until));
}

// Lecture d'un morceau : de « debut » à « fin » (en secondes), 10 s au plus.
function playCut(buf, from, until) {
  if (!buf) return;
  const ac = audio();
  if (ac && until > from) {
    const len = Math.min(until, buf.duration) - from;
    if (len > 0) {
      const a = Math.round(from * buf.sampleRate);
      const part = ac.createBuffer(buf.numberOfChannels, Math.max(1, Math.round(len * buf.sampleRate)), buf.sampleRate);
      for (let c = 0; c < buf.numberOfChannels; c++) part.copyToChannel(buf.getChannelData(c).subarray(a, a + part.length), c);
      return play(part);
    }
  }
  play(buf, from);
}

// ---------------------------------------------------------------- appels
const WIN_KEYS = CHEERS.map((c) => c.key).filter((k) => !['off', 'random', 'custom'].includes(k));

// Sons retirés du hasard par le joueur : « win:repo:fichier.mp3 », « fail:womp »…
let excluded = new Set();
export function setExcluded(list) {
  excluded = new Set(Array.isArray(list) ? list : []);
}
const allowed = (slot, key) => !excluded.has(`${slot}:${key}`);

// Sons pouvant être tirés au hasard pour un emplacement (avant exclusions).
export function randomPool(slot) {
  const builtin = (slot === 'win' ? CHEERS : FAILS).filter((c) => !['off', 'random', 'custom'].includes(c.key))
    .map((c) => ({ key: c.key, label: c.label, icon: c.icon }));
  const repo = (repoSounds?.[slot] || []).map((r) => ({ key: `repo:${r.file}`, label: r.label, icon: '🔥' }));
  return { builtin, repo };
}

function playKind(slot, kind) {
  if (!kind || kind === 'off') return false;
  try {
    if (kind === 'custom') {
      playMineRandom(slot).catch(() => {});
      return true;
    }
    const repo = repoSounds?.[slot] || [];
    if (kind.startsWith('repo:')) {
      playRepo(slot, kind.slice(5));
      return true;
    }
    if (kind === 'bande') {
      const pool = repo.filter((r) => allowed(slot, `repo:${r.file}`));
      if (!pool.length) return false;
      playRepo(slot, pool[Math.floor(Math.random() * pool.length)].file);
      return true;
    }
    const builtin = slot === 'win' ? WIN_KEYS : FAILS.map((f) => f.key).filter((k) => !['off', 'random', 'custom'].includes(k));
    if (kind === 'random') {
      const all = [
        ...builtin.filter((k) => allowed(slot, k)).map((k) => ({ k })),
        ...repo.filter((r) => allowed(slot, `repo:${r.file}`)).map((r) => ({ file: r.file })),
      ];
      if (!all.length) return false;
      const pick = all[Math.floor(Math.random() * all.length)];
      if (pick.file) playRepo(slot, pick.file);
      else playFile(`${slot === 'win' ? 'fete' : 'rate'}-${pick.k}`);
      return true;
    }
    if (!builtin.includes(kind)) return false;
    playFile(`${slot === 'win' ? 'fete' : 'rate'}-${kind}`);
    return true;
  } catch {
    return false;
  }
}

export const cheer = (kind) => playKind('win', kind);
export const fail = (kind) => playKind('fail', kind);
