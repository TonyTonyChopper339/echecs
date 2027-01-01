import { Chess } from './vendor/chess.js';
import { Board } from './board.js';
import * as store from './storage.js';
import * as R from './rating.js';
import { PuzzleSource, themeNames } from './puzzles.js';
import { sfx, SOUND_SETS, setVolume } from './sound.js';
import * as Cheer from './celebrate.js';
import { TROPHIES, CATEGORIES, checkTrophies, trophyCount } from './trophies.js';
import { ensureDaily, applyChallenges, today } from './challenges.js';
import { Engine, formatEval, whiteShare, pvTokens } from './engine.js';
import * as LB from './leaderboard.js';
import { createOnline } from './online.js';

const engine = new Engine();

const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🐙', '🦉', '🐯', '🐨', '🐧', '🦄', '🐲', '🐻', '🐰', '🚀', '⭐', '👑'];
const BOARD_THEMES = [
  { key: 'bois', label: 'Bois', light: '#f0d9b5', dark: '#b58863' },
  { key: 'vert', label: 'Tournoi', light: '#ebecd0', dark: '#739552' },
  { key: 'bleu', label: 'Bleu', light: '#dee3e6', dark: '#8ca2ad' },
  { key: 'ocean', label: 'Océan', light: '#d6e8f0', dark: '#4f87a8' },
  { key: 'gris', label: 'Gris', light: '#e0e0e0', dark: '#9a9a9a' },
  { key: 'nuit', label: 'Nuit', light: '#a9b3c1', dark: '#56627a' },
  { key: 'noyer', label: 'Noyer', light: '#e3c8a0', dark: '#8a5a3c' },
  { key: 'sable', label: 'Sable', light: '#f4e7c5', dark: '#c9a66b' },
  { key: 'cerise', label: 'Cerise', light: '#f5dede', dark: '#c26d6d' },
  { key: 'violet', label: 'Violet', light: '#e8e1f2', dark: '#9a84b8' },
  { key: 'menthe', label: 'Menthe', light: '#e4f3e8', dark: '#6fae8c' },
  { key: 'corail', label: 'Corail', light: '#fbe3d3', dark: '#e0876a' },
];
const PIECE_SETS = [
  { key: 'maestro', label: 'Maestro' },
  { key: 'cburnett', label: 'Classique' },
  { key: 'cardinal', label: 'Cardinal' },
  { key: 'merida', label: 'Merida' },
];
const pieceSrc = (set, code) => (set === 'cburnett' ? `img/pieces/${code}.svg` : `img/sets/${set}-${code}.svg`);

const ICON = {
  download: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" class="ico"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="ico"><path d="M5 12l5 5 9-10"/></svg>',
  cross: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" class="ico"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"/></svg>',
  ext: '<svg viewBox="0 0 24 24" class="ico small"><path d="M14 4h6v6m0-6L10 14M18 14v6H4V6h6"/></svg>',
};

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
const uciMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), ...(u[4] ? { promotion: u[4] } : {}) });

// Position de départ d'un problème et coup adverse qui le lance. Deux formats :
// l'API Lichess donne la partie (pgn, dernier coup = coup adverse) ; la base
// complète donne la position (fen) et le coup adverse (setup).
function puzzleStart(p) {
  if (p.fen) return { chess: new Chess(p.fen), last: uciMove(p.setup) };
  const chess = new Chess();
  const moves = p.pgn.trim().split(/\s+/);
  for (let i = 0; i < moves.length - 1; i++) chess.move(moves[i]);
  return { chess, last: moves[moves.length - 1] };
}

let data = store.load();
let me = null;
const source = new PuzzleSource();

function save() {
  store.save(data);
}

function avatarHtml(avatar, cls = '') {
  return `<span class="avatar ${cls}" style="--hue:${hue(avatar)}">${esc(avatar)}</span>`;
}

function show(screen) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 'screen-' + screen;
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Fenêtres et notifications
// ---------------------------------------------------------------------------

function modal(html, { wide = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  $('#modal-root').appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    document.removeEventListener('keydown', onKey);
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 180);
  }
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', onKey);
  return { el: wrap, close };
}

function confirmBox(title, text, okLabel = 'Confirmer', danger = false) {
  return new Promise((resolve) => {
    let answered = false;
    const m = modal(`
      <h2>${title}</h2>
      <p class="modal-text">${text}</p>
      <div class="modal-actions">
        <button class="btn ghost" data-close>Annuler</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${okLabel}</button>
      </div>`);
    $('[data-ok]', m.el).addEventListener('click', () => { answered = true; resolve(true); m.close(); });
    const obs = new MutationObserver(() => {
      if (!m.el.isConnected) { obs.disconnect(); if (!answered) resolve(false); }
    });
    obs.observe($('#modal-root'), { childList: true });
  });
}

function toast(html, kind = '') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = html;
  $('#toast-root').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, 3200);
}

function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#f6c344', '#7fb24a', '#4fa3e0', '#e0614f', '#b27fe0'];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + '%';
    c.style.background = pick(colors);
    c.style.animationDelay = Math.random() * 0.4 + 's';
    c.style.animationDuration = 1.4 + Math.random() * 1.2 + 's';
    c.style.setProperty('--x', (Math.random() * 2 - 1) * 120 + 'px');
    c.style.setProperty('--r', Math.random() * 720 + 'deg');
    box.appendChild(c);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3000);
}

// ---------------------------------------------------------------------------
// Écran des profils
// ---------------------------------------------------------------------------

function renderProfiles() {
  const list = $('#profile-list');
  list.innerHTML =
    data.profiles
      .map((p) => {
        const t = R.title(p.rating);
        return `
        <div class="profile-card" data-id="${esc(p.id)}">
          <button class="profile-main" data-act="open">
            ${avatarHtml(p.avatar, 'big')}
            <span class="pname">${esc(p.name)}</span>
            <span class="plevel"><img src="img/pieces/w${t.icon}.svg" alt="">${t.name} · niveau ${R.level(p.rating)}</span>
            <span class="prating">${p.rating} points · ${p.games} problème${p.games > 1 ? 's' : ''}</span>
          </button>
          <div class="profile-tools">
            <button class="icon-btn" data-act="export" title="Exporter ce profil (pour l'utiliser sur un autre appareil)" aria-label="Exporter">${ICON.download}</button>
            <button class="icon-btn" data-act="delete" title="Supprimer ce profil" aria-label="Supprimer">${ICON.trash}</button>
          </div>
        </div>`;
      })
      .join('') +
    `<button class="profile-card add" data-act="new">
       <span class="plus">+</span>
       <span class="pname">Nouveau joueur</span>
     </button>`;
}

$('#profile-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'new') return openNewProfile();
  const id = btn.closest('.profile-card')?.dataset.id;
  const p = data.profiles.find((x) => x.id === id);
  if (!p) return;
  if (act === 'open') openProfile(p.id);
  if (act === 'export') exportProfile(p);
  if (act === 'delete') {
    const ok = await confirmBox('Supprimer ce profil ?', `Toute la progression de <b>${esc(p.name)}</b> sera effacée de cet appareil. Pense à l'exporter d'abord si tu veux la garder.`, 'Supprimer', true);
    if (!ok) return;
    data.profiles = data.profiles.filter((x) => x.id !== id);
    if (data.currentId === id) data.currentId = null;
    if (p.online?.last) LB.remove(p).catch(() => {});
    save();
    renderProfiles();
  }
});

function openNewProfile() {
  let avatar = AVATARS.find((a) => !data.profiles.some((p) => p.avatar === a)) || AVATARS[0];
  let startIdx = -1;
  const m = modal(`
    <h2>Nouveau joueur</h2>
    <label class="field">
      <span>Prénom ou pseudo</span>
      <input id="np-name" maxlength="20" autocomplete="off" placeholder="Ex. : Léa">
    </label>
    <div class="field">
      <span>Avatar</span>
      <div class="avatar-grid">${AVATARS.map((a) => `<button type="button" class="avatar-pick ${a === avatar ? 'on' : ''}" data-a="${a}">${avatarHtml(a)}</button>`).join('')}</div>
    </div>
    <div class="field">
      <span>Ton niveau aux échecs</span>
      <div class="level-grid">${R.START_LEVELS.map((l, i) => `<button type="button" class="level-pick" data-i="${i}"><b>${l.label}</b><small>${l.sub}</small></button>`).join('')}</div>
    </div>
    <p class="hint-text">Pas d'inquiétude : la difficulté s'ajuste toute seule après quelques problèmes.</p>
    <p class="form-error" id="np-error"></p>
    <div class="modal-actions">
      <button class="btn ghost" data-close>Annuler</button>
      <button class="btn primary" id="np-ok">C'est parti !</button>
    </div>`);
  const el = m.el;
  setTimeout(() => $('#np-name', el).focus(), 50);
  $('.avatar-grid', el).addEventListener('click', (e) => {
    const b = e.target.closest('.avatar-pick');
    if (!b) return;
    avatar = b.dataset.a;
    el.querySelectorAll('.avatar-pick').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('.level-grid', el).addEventListener('click', (e) => {
    const b = e.target.closest('.level-pick');
    if (!b) return;
    startIdx = +b.dataset.i;
    el.querySelectorAll('.level-pick').forEach((x) => x.classList.toggle('on', x === b));
  });
  const submit = () => {
    const name = $('#np-name', el).value.trim();
    const err = $('#np-error', el);
    if (!name) { err.textContent = 'Choisis un prénom ou un pseudo.'; return; }
    if (startIdx < 0) { err.textContent = 'Indique ton niveau (tu pourras progresser ensuite).'; return; }
    const p = store.newProfile({ name, avatar, rating: R.START_LEVELS[startIdx].rating });
    data.profiles.push(p);
    save();
    m.close();
    openProfile(p.id);
  };
  $('#np-ok', el).addEventListener('click', submit);
  $('#np-name', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
}

function exportProfile(p) {
  const blob = new Blob([store.exportProfile(p)], { type: 'application/json' });
  const a = document.createElement('a');
  const slug = p.name.normalize('NFD').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').toLowerCase();
  a.href = URL.createObjectURL(blob);
  a.download = `profil-echecs-${slug || 'joueur'}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(`Profil de <b>${esc(p.name)}</b> exporté. Ouvre ce fichier avec « Importer un profil » sur l'autre appareil.`);
}

$('#btn-import').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let p;
  try {
    p = store.parseImport(await file.text());
  } catch {
    toast("Ce fichier n'est pas un profil valide.", 'bad');
    return;
  }
  const i = data.profiles.findIndex((x) => x.id === p.id);
  if (i >= 0) {
    const ok = await confirmBox('Remplacer le profil ?', `Le profil <b>${esc(data.profiles[i].name)}</b> existe déjà sur cet appareil. Le remplacer par la version importée (${p.rating} points, ${p.games} problèmes) ?`, 'Remplacer');
    if (!ok) return;
    data.profiles[i] = p;
  } else data.profiles.push(p);
  save();
  renderProfiles();
  toast(`Profil <b>${esc(p.name)}</b> importé !`, 'good');
});

function openProfile(id) {
  me = data.profiles.find((p) => p.id === id);
  if (!me) return;
  data.currentId = id;
  save();
  applySettings();
  show('train');
  ensureDaily(me);
  renderHeader();
  renderRecent();
  renderDaily();
  renderFree();
  const code = pendingCode || codeFromHash();
  pendingCode = null;
  if (code) {
    setMode('online', true);
    online.open(code);
  } else setMode('train', true);
  // Trophées déjà mérités (par exemple après une mise à jour de l'appli).
  const fresh = checkTrophies(me);
  if (fresh.length) {
    save();
    for (const t of fresh) pending.push({ kind: 'trophy', t });
    flushNotes();
  }
  renderTrophyCount();
  LB.submitSoon(me, trophyCount(me), save, 800);
}

function goProfiles() {
  if (mode === 'online') online.hide();
  online.close();
  online.view = 'lobby';
  game.stop();
  sprint.stop();
  pending = [];
  me = null;
  renderProfiles();
  show('profiles');
}

// ---------------------------------------------------------------------------
// En-tête, réglages, statistiques
// ---------------------------------------------------------------------------

function applySettings() {
  sfx.enabled = me.settings.sound;
  const t = BOARD_THEMES.find((x) => x.key === me.settings.boardTheme) || BOARD_THEMES[0];
  document.documentElement.style.setProperty('--sq-light', t.light);
  document.documentElement.style.setProperty('--sq-dark', t.dark);
  sfx.setSet(me.settings.soundSet);
  setVolume(me.settings.volume / 100);
  Cheer.setCheerVolume(me.settings.cheerVolume / 100);
  Cheer.setCheerMax(me.settings.cheerMax);
  Cheer.setExcluded(me.settings.cheerExcluded);
  Cheer.loadRepoSounds().catch(() => {});
  Cheer.preload(me.settings.cheer, 'win');
  Cheer.preload(me.settings.cheerStreak, 'win');
  Cheer.preload(me.settings.cheerHard, 'win');
  Cheer.preload(me.settings.failSound, 'fail');
  if (!PIECE_SETS.some((x) => x.key === me.settings.pieceSet)) me.settings.pieceSet = 'cburnett';
  board.setPieceSet(me.settings.pieceSet);
}

let deltaTimer = 0;
function renderHeader(delta) {
  $('#me-avatar').outerHTML = avatarHtml(me.avatar).replace('class="avatar ', 'id="me-avatar" class="avatar ');
  $('#me-name').textContent = me.name;
  const t = R.title(me.rating);
  const lv = R.level(me.rating);
  $('#level-icon').src = `img/pieces/w${t.icon}.svg`;
  $('#level-num').textContent = lv;
  $('#level-num2').textContent = lv;
  $('#level-title').textContent = t.name;
  $('#level-bar').style.width = Math.round(R.levelProgress(me.rating) * 100) + '%';
  $('#stat-rating').textContent = me.rating;
  $('#stat-streak').textContent = me.streak;
  $('.stat.streak').classList.toggle('hot', me.streak >= 3);
  const d = $('#rating-delta');
  if (delta) {
    d.textContent = (delta > 0 ? '+' : '') + delta;
    d.className = 'delta show ' + (delta > 0 ? 'up' : 'down');
    clearTimeout(deltaTimer);
    deltaTimer = setTimeout(() => (d.className = 'delta'), 2200);
  }
}

function resultIcon(res) {
  return res === 'win' ? ICON.check : res === 'help' ? ICON.bulb : ICON.cross;
}
const RES_LABEL = { win: 'Réussi', loss: 'Raté', help: 'Avec indice' };

// --- Mode libre : on choisit le classement des problèmes ---
function renderFree() {
  if (!me) return;
  const f = me.free;
  document.querySelectorAll('#free-seg button').forEach((b) => b.classList.toggle('on', (b.dataset.free === '1') === f.on));
  $('#free-row').hidden = !f.on;
  // Le score libre (et « sans effet sur ton classement ») ne concerne que le mode libre.
  $('#free-score').hidden = !f.on;
  $('#free-elo').value = f.elo;
  $('#free-elo-val').textContent = f.elo;
  $('#free-score').innerHTML = f.ok + f.ko
    ? `<span class="ok">✓ ${f.ok}</span> <span class="ko">✗ ${f.ko}</span> <button type="button" class="link-btn" id="free-reset" title="Remettre la série à zéro">↺</button>`
    : '<span class="muted">Sans effet sur ton classement</span>';
  document.body.classList.toggle('free-mode', f.on);
}

function setFree(on) {
  if (!me || me.free.on === on) return;
  // Le problème classé en cours reste en attente (me.pending) : on le
  // retrouvera en revenant en mode classé, sans pénalité.
  me.free.on = on;
  if (on && me.free.ok + me.free.ko === 0 && !me.free.touched) me.free.elo = Math.max(store.FREE_MIN, Math.min(store.FREE_MAX, Math.round(me.rating / 50) * 50));
  save();
  renderFree();
  if (game.state !== 'analysis' && game.state !== 'loading') game.next();
}

document.querySelectorAll('#free-seg button').forEach((b) => b.addEventListener('click', () => setFree(b.dataset.free === '1')));
let freeTimer = 0;
$('#free-elo').addEventListener('input', (e) => {
  $('#free-elo-val').textContent = e.target.value;
  clearTimeout(freeTimer);
  freeTimer = setTimeout(() => {
    if (!me || +e.target.value === me.free.elo) return;
    me.free.elo = +e.target.value;
    me.free.touched = true;
    save();
    // Nouveau problème au nouveau niveau (changer de niveau ne compte pas comme raté).
    if (game.state !== 'analysis' && game.state !== 'loading') game.next();
  }, 450);
});
document.querySelectorAll('.free-step').forEach((b) => b.addEventListener('click', () => {
  const r = $('#free-elo');
  r.value = Math.max(store.FREE_MIN, Math.min(store.FREE_MAX, +r.value + +b.dataset.step));
  r.dispatchEvent(new Event('input'));
}));
$('#free-score').addEventListener('click', (e) => {
  if (!e.target.closest('#free-reset')) return;
  me.free.ok = 0;
  me.free.ko = 0;
  save();
  renderFree();
});

function renderRecent() {
  const items = me.history.slice(0, 14);
  $('#recent').innerHTML = items.length
    ? items
        .map((h) => `<a class="chip ${h.res}" href="https://lichess.org/training/${esc(h.id)}" target="_blank" rel="noopener" title="${RES_LABEL[h.res]} · problème classé ${h.r}${h.d ? ` · ${h.d > 0 ? '+' : ''}${h.d} points` : ''}">${resultIcon(h.res)}</a>`)
        .join('')
    : `<p class="empty">Tes résultats apparaîtront ici.</p>`;
  fitRecent();
}

// « Derniers problèmes » est au-dessus des flèches, dans un bloc de la hauteur de
// l'échiquier : s'il n'y a pas la place, on enlève des rangées entières de
// résultats (et au besoin la carte) plutôt que de pousser les flèches.
function fitRecent() {
  const main = $('#panel-main');
  const card = main.querySelector('.recent-card');
  const list = $('#recent');
  if (!card) return;
  list.style.maxHeight = '';
  card.style.display = '';
  if (main.scrollHeight <= main.clientHeight + 1) return;
  const chips = [...list.querySelectorAll('.chip')];
  const tops = [...new Set(chips.map((c) => c.offsetTop))].sort((a, b) => a - b);
  if (tops.length > 1) {
    const rowH = chips[0].offsetHeight;
    const gap = tops[1] - tops[0] - rowH;
    for (let n = tops.length - 1; n >= 1; n--) {
      list.style.maxHeight = n * rowH + (n - 1) * gap + 'px';
      if (main.scrollHeight <= main.clientHeight + 1) return;
    }
  }
  card.style.display = 'none';
}
const fitObs = new ResizeObserver(() => fitRecent());

function ratingChart(points) {
  const W = 560, H = 170, P = 38;
  if (points.length < 2) return `<p class="empty">Le graphique apparaîtra après quelques problèmes.</p>`;
  const min = Math.min(...points), max = Math.max(...points);
  const lo = Math.floor((min - 20) / 50) * 50, hi = Math.ceil((max + 20) / 50) * 50;
  const x = (i) => P + (i / (points.length - 1)) * (W - P - 8);
  const y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 8 - 22);
  const line = points.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${x(0)},${H - 22} ${line} ${x(points.length - 1)},${H - 22}`;
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Évolution des points">
    ${ticks.map((t) => `<line x1="${P}" x2="${W - 8}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${P - 6}" y="${y(t) + 4}" class="axis" text-anchor="end">${t}</text>`).join('')}
    <polygon points="${area}" class="area"/>
    <polyline points="${line}" class="line"/>
    <circle cx="${x(points.length - 1)}" cy="${y(points.at(-1))}" r="4" class="dot"/>
    <text x="${P}" y="${H - 4}" class="axis">début</text>
    <text x="${W - 8}" y="${H - 4}" class="axis" text-anchor="end">maintenant</text>
  </svg>`;
}

function historyHtml(hist) {
  if (!hist.length) return '<p class="empty">Aucun problème pour l\'instant.</p>';
  return `<ul class="history">${hist
    .map((h) => `<li class="${esc(h.res)}">
        <span class="hres">${resultIcon(h.res)}</span>
        <span class="hmain"><b>Problème classé ${Number(h.r) || '?'}</b><small>${esc(themeNames(h.th || []).slice(0, 3).join(' · ') || '—')}</small></span>
        <span class="hdelta ${h.d > 0 ? 'up' : h.d < 0 ? 'down' : ''}">${h.d > 0 ? '+' : ''}${Number(h.d) || '±0'}</span>
        <a href="https://lichess.org/training/${esc(h.id)}" target="_blank" rel="noopener" class="icon-btn" title="Revoir sur Lichess">${ICON.ext}</a>
      </li>`)
    .join('')}</ul>`;
}

function openStats() {
  const played = me.games;
  const rate = played ? Math.round((me.wins / played) * 100) : 0;
  const t = R.title(me.rating);
  const hist = me.history.slice(0, 40);
  modal(
    `<div class="modal-head">
       ${avatarHtml(me.avatar, 'big')}
       <div><h2>${esc(me.name)}</h2><p class="muted">${t.name} · niveau ${R.level(me.rating)}</p></div>
       <button class="icon-btn" data-close aria-label="Fermer">${ICON.cross}</button>
     </div>
     <div class="stats-grid">
       <div><b>${me.rating}</b><small>points</small></div>
       <div><b>${me.peakRating}</b><small>record (ATH)</small></div>
       <div><b>${played}</b><small>problèmes</small></div>
       <div><b>${rate}%</b><small>réussis du 1er coup</small></div>
       <div><b>${me.streak}</b><small>série actuelle</small></div>
       <div><b>${me.bestStreak}</b><small>meilleure série</small></div>
     </div>
     <h3 class="sub-title">Évolution</h3>
     ${ratingChart(me.ratingHistory)}
     <h3 class="sub-title">Historique</h3>
     ${historyHtml(hist)}`,
    { wide: true }
  );
}

// Mémorise les sons, pièces et échiquiers essayés (pour les trophées).
function tried(list, key) {
  const arr = me.stats[list];
  if (!arr.includes(key)) {
    arr.push(key);
    progress({ type: 'misc' });
  }
}

// Réglages des célébrations : un son par type de moment.
const CHEER_FIELDS = [
  { set: 'cheer', slot: 'win', tab: 'Réussite', hint: 'Une réussite normale.' },
  { set: 'cheerStreak', slot: 'win', tab: 'Série', hint: 'Une série de 3, 5, 10, 15… réussites d’affilée (et les victoires en ligne).' },
  { set: 'cheerHard', slot: 'win', tab: 'Problème dur', hint: 'Un problème classé au moins 50 points au-dessus de toi.' },
  { set: 'failSound', slot: 'fail' },
];
const usesMine = (s, slot) => CHEER_FIELDS.some((f) => f.slot === slot && s[f.set] === 'custom');

// Quel son pour cette réussite ? Série d'abord, puis problème dur, sinon le son de réussite.
function cheerKind(s, { streak = 0, gap = 0 } = {}) {
  const milestone = streak === 3 || (streak >= 5 && streak % 5 === 0);
  if (milestone && s.cheerStreak !== 'off') return s.cheerStreak;
  if (gap >= 50 && s.cheerHard !== 'off') return s.cheerHard;
  return s.cheer;
}

function openSettings() {
  const s = me.settings;
  const m = modal(`
    <div class="modal-head">
      <h2>Réglages</h2>
      <button class="icon-btn" data-close aria-label="Fermer">${ICON.cross}</button>
    </div>
    <label class="toggle"><input type="checkbox" id="set-sound" ${s.sound ? 'checked' : ''}><span>Sons</span></label>
    <label class="toggle"><input type="checkbox" id="set-auto" ${s.autoNext ? 'checked' : ''}><span>Passer au problème suivant automatiquement après une réussite</span></label>
    <label class="toggle"><input type="checkbox" id="set-def" ${s.defensive ? 'checked' : ''}><span>Plus de problèmes défensifs <small class="muted">(environ 1 sur 3 : se défendre, coup calme, égaliser)</small></span></label>
    <div class="field">
      <span>Son des pièces <small class="muted">(clique pour écouter)</small></span>
      <div class="sound-grid">${SOUND_SETS.map((x) => `<button type="button" class="sound-pick ${x.key === s.soundSet ? 'on' : ''}" data-snd="${x.key}">
          <svg viewBox="0 0 24 24" class="ico small"><path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>${x.label}</button>`).join('')}</div>
    </div>
    <div class="field">
      <span>Volume</span>
      <div class="vol-row"><span>Général</span><input type="range" min="0" max="100" step="5" id="set-vol" value="${s.volume}"><b id="set-vol-v">${s.volume}%</b></div>
      <div class="vol-row"><span>Célébrations</span><input type="range" min="0" max="100" step="5" id="set-cvol" value="${s.cheerVolume}"><b id="set-cvol-v">${s.cheerVolume}%</b></div>
    </div>
    <div class="field">
      <span>Durée des célébrations <small class="muted">(le son est coupé en fondu au-delà)</small></span>
      <div class="seg cheer-max">${[2, 3, 5, 7, 10].map((n) => `<button type="button" data-max="${n}" class="${n === s.cheerMax ? 'on' : ''}">${n} s</button>`).join('')}</div>
    </div>
    <div class="field">
      <span>Son quand tu réussis <small class="muted">(clique pour écouter)</small></span>
      <div class="seg cheer-moment">${CHEER_FIELDS.filter((f) => f.slot === 'win').map((f, i) => `<button type="button" data-set="${f.set}" class="${i === 0 ? 'on' : ''}">${f.tab}</button>`).join('')}</div>
      <p class="muted small cheer-hint">${CHEER_FIELDS[0].hint}</p>
      <div class="cheer-grid" data-slot="win" data-set="cheer">${Cheer.CHEERS.map((x) => `<button type="button" class="cheer-pick ${x.key === s.cheer ? 'on' : ''}" data-key="${x.key}"><span>${x.icon}</span><em>${x.label}</em></button>`).join('')}</div>
      <details class="rand-pick" data-slot="win"><summary>Sons inclus dans le hasard</summary><div class="rand-list"></div></details>
    </div>
    <div class="field">
      <span>Son quand tu rates</span>
      <div class="cheer-grid" data-slot="fail" data-set="failSound">${Cheer.FAILS.map((x) => `<button type="button" class="cheer-pick ${x.key === s.failSound ? 'on' : ''}" data-key="${x.key}"><span>${x.icon}</span><em>${x.label}</em></button>`).join('')}</div>
      <details class="rand-pick" data-slot="fail"><summary>Sons inclus dans le hasard</summary><div class="rand-list"></div></details>
    </div>
    <div class="field my-sounds-field" ${usesMine(s, 'win') || usesMine(s, 'fail') ? '' : 'hidden'}>
      <span>Mes sons <small class="muted">(gardés sur cet appareil)</small></span>
      <div class="my-sounds" data-slot="win" ${usesMine(s, 'win') ? '' : 'hidden'}></div>
      <div class="my-sounds" data-slot="fail" ${usesMine(s, 'fail') ? '' : 'hidden'}></div>
    </div>
    <div class="field">
      <span>Échiquier</span>
      <div class="theme-grid">${BOARD_THEMES.map((t) => `<button type="button" class="theme-pick ${t.key === s.boardTheme ? 'on' : ''}" data-k="${t.key}"><span class="sw" style="--l:${t.light};--d:${t.dark}"></span>${t.label}</button>`).join('')}</div>
    </div>
    <div class="field">
      <span>Pièces</span>
      <div class="pieces-grid">${PIECE_SETS.map((ps) => `<button type="button" class="piece-pick ${ps.key === (s.pieceSet || 'cburnett') ? 'on' : ''}" data-set="${ps.key}">
          <span class="pp-preview" style="--l:var(--sq-light);--d:var(--sq-dark)">
            <img src="${pieceSrc(ps.key, 'wN')}" alt=""><img src="${pieceSrc(ps.key, 'bQ')}" alt=""><img src="${pieceSrc(ps.key, 'wK')}" alt="">
          </span>${ps.label}</button>`).join('')}</div>
    </div>
    <div class="settings-actions">
      <button class="btn" id="set-export">${ICON.download} Exporter mon profil</button>
      <button class="btn" id="set-switch">Changer de joueur</button>
    </div>
  `, { wide: true });
  const el = m.el;
  $('#set-sound', el).addEventListener('change', (e) => { s.sound = e.target.checked; save(); applySettings(); });
  $('#set-auto', el).addEventListener('change', (e) => { s.autoNext = e.target.checked; save(); });
  $('#set-def', el).addEventListener('change', (e) => { s.defensive = e.target.checked; save(); });
  $('.theme-grid', el).addEventListener('click', (e) => {
    const b = e.target.closest('.theme-pick');
    if (!b) return;
    s.boardTheme = b.dataset.k;
    tried('boardsTried', s.boardTheme);
    el.querySelectorAll('.theme-pick').forEach((x) => x.classList.toggle('on', x === b));
    save();
    applySettings();
  });
  $('.sound-grid', el).addEventListener('click', (e) => {
    const b = e.target.closest('.sound-pick');
    if (!b) return;
    s.soundSet = b.dataset.snd;
    tried('soundsTried', s.soundSet);
    el.querySelectorAll('.sound-pick').forEach((x) => x.classList.toggle('on', x === b));
    save();
    applySettings();
    sfx.preview(s.soundSet);
  });
  const volInput = (id, key) => $(id, el).addEventListener('input', (e) => {
    s[key] = +e.target.value;
    $(`${id}-v`, el).textContent = `${s[key]}%`;
    applySettings();
    save();
  });
  volInput('#set-vol', 'volume');
  volInput('#set-cvol', 'cheerVolume');
  $('#set-cvol', el).addEventListener('change', () => Cheer.cheer(s.cheer === 'off' ? 'applaudissements' : s.cheer));
  $('#set-vol', el).addEventListener('change', () => sfx.preview(s.soundSet));

  // « Mes sons » : liste des sons importés pour un emplacement.
  const renderMine = async (slot) => {
    const box = $(`.my-sounds[data-slot="${slot}"]`, el);
    const list = (await Cheer.listMine()).filter((m) => m.slot === slot);
    box.innerHTML = `
      ${list.length ? `<ul class="my-list">${list.map((m) => `<li>
          <button type="button" class="icon-btn" data-play="${esc(m.id)}" title="Écouter">▶</button>
          <span>${esc(m.name)}</span>
          <button type="button" class="icon-btn" data-del="${esc(m.id)}" title="Supprimer">${ICON.cross}</button>
        </li>`).join('')}</ul>` : '<p class="muted small">Aucun son importé pour l’instant.</p>'}
      <label class="btn small my-add"><input type="file" accept="audio/*" multiple hidden>+ Importer des sons</label>
      <p class="muted small">${list.length > 1 ? 'Un de tes sons est tiré au hasard à chaque fois. ' : ''}Ils restent sur cet appareil (3 Mo max par fichier).</p>`;
  };
  ['win', 'fail'].forEach((slot) => {
    const box = $(`.my-sounds[data-slot="${slot}"]`, el);
    renderMine(slot);
    box.addEventListener('click', async (e) => {
      const play = e.target.closest('[data-play]');
      const del = e.target.closest('[data-del]');
      if (play) Cheer.playMine(play.dataset.play);
      if (del) {
        await Cheer.removeMine(del.dataset.del);
        renderMine(slot);
      }
    });
    box.addEventListener('change', async (e) => {
      const inp = e.target.closest('input[type=file]');
      if (!inp) return;
      let last = null;
      for (const f of inp.files) {
        try {
          last = await Cheer.addMine(slot, f);
        } catch (err) {
          toast(esc(err.message), 'bad');
        }
      }
      inp.value = '';
      await renderMine(slot);
      if (last) {
        Cheer.playMine(last);
        toast('Son ajouté (gardé sur cet appareil).');
      }
    });
  });

  $('.cheer-max', el).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    s.cheerMax = +b.dataset.max;
    el.querySelectorAll('.cheer-max button').forEach((x) => x.classList.toggle('on', x === b));
    applySettings();
    save();
    // Aperçu avec un son de la bande s'il y en a, sinon l'ovation
    const list = Cheer.repoList().win;
    Cheer.cheer(list.length ? 'bande' : 'applaudissements');
  });
  // Choix du moment (réussite / série / problème dur) : la grille affiche son son.
  $('.cheer-moment', el).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    el.querySelectorAll('.cheer-moment button').forEach((x) => x.classList.toggle('on', x === b));
    const grid = $('.cheer-grid[data-slot="win"]', el);
    grid.dataset.set = b.dataset.set;
    grid.querySelectorAll('.cheer-pick').forEach((x) => x.classList.toggle('on', x.dataset.key === s[b.dataset.set]));
    $('.cheer-hint', el).textContent = CHEER_FIELDS.find((f) => f.set === b.dataset.set).hint;
  });
  el.querySelectorAll('.cheer-grid').forEach((grid) => grid.addEventListener('click', (e) => {
    const b = e.target.closest('.cheer-pick');
    if (!b) return;
    const slot = grid.dataset.slot;
    const key = b.dataset.key;
    s[grid.dataset.set] = key;
    grid.querySelectorAll('.cheer-pick').forEach((x) => x.classList.toggle('on', x === b));
    for (const sl of ['win', 'fail']) $(`.my-sounds[data-slot="${sl}"]`, el).hidden = !usesMine(s, sl);
    $('.my-sounds-field', el).hidden = !usesMine(s, 'win') && !usesMine(s, 'fail');
    save();
    // Aperçu (le « son normal » rejoue le son habituel)
    if (key === 'off') sfx.play(slot === 'win' ? 'win' : 'bad');
    else (slot === 'win' ? Cheer.cheer : Cheer.fail)(key);
  }));
  // Sons tirés au hasard : chacun coche ceux qu'il veut entendre.
  const renderRand = () => {
    el.querySelectorAll('.rand-pick').forEach((box) => {
      const slot = box.dataset.slot;
      const { builtin, repo } = Cheer.randomPool(slot);
      const item = (x) => {
        const id = `${slot}:${x.key}`;
        return `<label class="rand-item"><input type="checkbox" data-id="${esc(id)}" ${s.cheerExcluded.includes(id) ? '' : 'checked'}><span>${x.icon}</span><em>${esc(x.label)}</em></label>`;
      };
      const all = [...repo, ...builtin];
      const on = all.filter((x) => !s.cheerExcluded.includes(`${slot}:${x.key}`)).length;
      box.querySelector('summary').textContent = `Sons inclus dans le hasard (${on}/${all.length})`;
      box.querySelector('.rand-list').innerHTML = `
        ${repo.length ? `<p class="muted small">La bande — utilisés par « La bande (au hasard) » et « Au hasard »</p>${repo.map(item).join('')}` : ''}
        <p class="muted small">Sons de l’appli — utilisés par « Au hasard »</p>${builtin.map(item).join('')}`;
    });
  };
  renderRand();
  el.querySelectorAll('.rand-pick').forEach((box) => box.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-id]');
    if (!cb) return;
    const id = cb.dataset.id;
    s.cheerExcluded = cb.checked ? s.cheerExcluded.filter((x) => x !== id) : [...new Set([...s.cheerExcluded, id])];
    applySettings();
    save();
    renderRand();
    // On fait écouter le son qu'on vient de remettre
    if (cb.checked) {
      const [slot, ...rest] = id.split(':');
      (slot === 'win' ? Cheer.cheer : Cheer.fail)(rest.join(':'));
    }
  }));
  // Sons déposés dans le dépôt (sounds/reussite/ et sounds/rate/) : visibles par tous.
  Cheer.loadRepoSounds(true).then((list) => {
    renderRand();
    el.querySelectorAll('.cheer-grid').forEach((grid) => {
      const items = list[grid.dataset.slot] || [];
      if (!items.length) return;
      const cur = s[grid.dataset.set];
      const chips = [
        { key: 'bande', label: 'La bande (au hasard)' },
        ...items.map((it) => ({ key: `repo:${it.file}`, label: it.label })),
      ].map((c) => `<button type="button" class="cheer-pick repo ${c.key === cur ? 'on' : ''}" data-key="${esc(c.key)}" title="${esc(c.label)}"><span>🔥</span><em>${esc(c.label)}</em></button>`).join('');
      grid.querySelector('[data-key="random"]').insertAdjacentHTML('beforebegin', chips);
    });
  });
  $('.pieces-grid', el).addEventListener('click', (e) => {
    const b = e.target.closest('.piece-pick');
    if (!b) return;
    s.pieceSet = b.dataset.set;
    tried('piecesTried', s.pieceSet);
    el.querySelectorAll('.piece-pick').forEach((x) => x.classList.toggle('on', x === b));
    save();
    applySettings();
  });
  $('#set-export', el).addEventListener('click', () => exportProfile(me));
  $('#set-switch', el).addEventListener('click', () => { m.close(); goProfiles(); });
}

$('#btn-switch').addEventListener('click', goProfiles);
$('#btn-settings').addEventListener('click', openSettings);
$('#btn-stats').addEventListener('click', openStats);
$('#level-box').addEventListener('click', openStats);

// ---------------------------------------------------------------------------
// Déroulement d'un problème
// ---------------------------------------------------------------------------

let active = null; // contrôleur qui reçoit les coups joués (problèmes ou sprint)
const board = new Board($('#board'), { onMove: (f, t, p) => active?.userMove(f, t, p) });
board.setPosition(new Chess(), false);

const game = {
  token: 0,
  puzzle: null,
  chess: null,
  step: 0,
  color: 'w',
  state: 'idle', // loading | intro | play | wait | replay | done | error
  failed: false,
  hinted: false,
  hintLevel: 0,
  recorded: false,
  practice: false,
  lastDelta: 0,
  retryTimer: 0,

  stop() {
    this.token++;
    clearInterval(this.retryTimer);
    this.closeAnalysis(true);
    this.state = 'idle';
    board.setMovable(null);
    board.setPremovable(null);
  },

  async next(attempt = 0) {
    if (!me) return;
    const tok = ++this.token;
    clearInterval(this.retryTimer);
    clearTimeout(this.autoTimer);
    this.closeAnalysis(true);
    this.state = 'loading';
    this.updateButtons();
    board.setMovable(null);
    board.setPremovable(null);
    board.setHints([]);
    // Problème commencé avant un rechargement de la page : on le reprend.
    if (me.pending && attempt === 0 && !me.free.on) {
      if (this.load(me.pending)) return;
      me.pending = null;
      save();
    }
    const slow = setTimeout(() => tok === this.token && this.overlay('<div class="spinner"></div><p>Chargement d\'un problème…</p>'), 250);
    let p;
    try {
      p = await source.next(me, { target: me.free.on ? me.free.elo : undefined, defensive: me.settings.defensive });
    } catch (e) {
      clearTimeout(slow);
      if (tok === this.token) this.showError(e);
      return;
    }
    clearTimeout(slow);
    if (tok !== this.token) return;
    if (!this.load(p)) {
      me.seen.push(p.id);
      save();
      if (attempt < 5) return this.next(attempt + 1);
      this.showError(new Error('Problème illisible'));
    }
  },

  load(p, practice = false) {
    let chess, last;
    try {
      ({ chess, last } = puzzleStart(p));
      // On vérifie que toute la solution est jouable avant d'afficher le problème.
      const check = new Chess(chess.fen());
      check.move(last);
      for (const u of p.solution) check.move(uciMove(u));
    } catch {
      return false;
    }
    const tok = this.token;
    this.puzzle = p;
    this.chess = chess;
    this.step = 0;
    this.failed = false;
    this.hinted = false;
    this.hintLevel = 0;
    this.practice = practice;
    this.recorded = practice;
    this.free = !practice && me.free.on;
    this.color = chess.turn() === 'w' ? 'b' : 'w'; // le joueur répond au dernier coup de la partie
    if (!practice) {
      if (!me.seen.includes(p.id)) me.seen.push(p.id);
    }
    if (!practice && !this.free) {
      // Gardé jusqu'à la fin du problème : recharger la page ne permet pas de le passer.
      me.pending = {
        id: p.id, rating: p.rating, themes: p.themes || [], solution: p.solution,
        ...(p.fen ? { fen: p.fen, setup: p.setup } : { pgn: p.pgn }), ...(p.gameId ? { gameId: p.gameId } : {}),
      };
      save();
    }
    this.overlay(null);
    board.setMovable(null);
    board.setHints([]);
    board.setOrientation(this.color === 'w' ? 'white' : 'black');
    board.setPosition(chess, false);
    board.setLastMove(null);
    board.clearShapes();
    board.setPremovable(this.color); // on peut déjà préparer son coup
    this.history = [{ fen: chess.fen(), last: null }];
    this.viewIdx = null;
    this.state = 'intro';
    this.renderStatus();
    this.feedback('', '');
    this.updateButtons();
    setTimeout(() => {
      if (tok !== this.token) return;
      const mv = this.chess.move(last);
      this.snap(mv);
      board.setPosition(this.chess);
      board.setLastMove(mv.from, mv.to);
      sfx.play(mv.captured ? 'capture' : 'move');
      this.state = 'play';
      this.playStart = performance.now();
      this.enable();
      this.updateButtons();
    }, 250);
    source.prefetch(me, me.free.on ? me.free.elo : me.rating);
    return true;
  },

  enable() {
    const dests = new Map();
    for (const m of this.chess.moves({ verbose: true })) {
      if (!dests.has(m.from)) dests.set(m.from, []);
      if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
    }
    board.setMovable(this.color, dests);
    board.playPremove(); // joue aussitôt le coup préparé, s'il est légal
  },

  // --- Analyse avec Stockfish ---
  // Analyse d'une partie jouée en ligne ; `onClose` ramène à la partie.
  openExternal(history, color, onClose) {
    this.stop();
    this.external = onClose;
    $('#panel-online').hidden = true;
    $('#panel-train').hidden = false;
    $('#panel-train').classList.add('external');
    board.setPremovable(null);
    board.setHints([]);
    board.clearShapes();
    board.setOrientation(color === 'w' ? 'white' : 'black');
    this.analysisOfCurrent = false;
    this.resumePuzzle = null;
    active = game;
    this.beginAnalysis({ history, idx: history.length - 1 });
  },

  leaveExternal() {
    if (!this.external) return;
    this.external = null;
    $('#panel-train').classList.remove('external');
  },

  openAnalysis() {
    clearTimeout(this.autoTimer);
    let src;
    if (this.state === 'done') {
      src = { history: this.history, idx: this.viewIdx ?? this.history.length - 1, color: this.color };
      this.analysisOfCurrent = true;
      this.resumePuzzle = null;
    } else if (this.lastDone && ['play', 'intro', 'wait'].includes(this.state)) {
      // Analyse du problème précédent : on met le problème en cours de côté
      // (il reprendra depuis le début s'il n'a pas encore compté).
      src = { history: this.lastDone.history, idx: this.lastDone.history.length - 1, color: this.lastDone.color };
      this.analysisOfCurrent = false;
      this.resumePuzzle = this.recorded ? null : this.puzzle;
      this.token++;
      board.setPremovable(null);
      board.setHints([]);
      board.setOrientation(src.color === 'w' ? 'white' : 'black');
      this.feedback('info', 'Analyse du problème précédent.');
    } else return;
    this.beginAnalysis(src);
  },

  beginAnalysis(src) {
    this.state = 'analysis';
    me.stats.analyses++;
    progress({ type: 'misc' });
    this.aHist = src.history.map((h) => ({ fen: h.fen, last: h.last }));
    this.aIdx = src.idx;
    $('#analysis').hidden = false;
    applyAnExpand();
    keepAnHeight(true);
    $('#evalbar').hidden = false;
    $('#evalbar').classList.toggle('flip', board.orientation === 'black');
    $('#an-lines').innerHTML = '<div class="an-msg">Chargement de Stockfish…</div>';
    $('#an-depth').textContent = '';
    this.updateButtons();
    this.showAnalysisPos();
  },

  closeAnalysis(silent = false) {
    if (this.state !== 'analysis' && $('#analysis').hidden) return;
    this.stopAuto();
    engine.stop();
    $('#analysis').hidden = true;
    $('#evalbar').hidden = true;
    board.setAutoShapes([]);
    if (silent) return;
    if (this.external) {
      const back = this.external;
      this.leaveExternal();
      this.state = 'idle';
      board.setMovable(null);
      return back();
    }
    if (!this.analysisOfCurrent) {
      // On revient au problème en cours (repris depuis le début) ou au suivant.
      const p = this.resumePuzzle;
      this.resumePuzzle = null;
      this.state = 'idle';
      if (p) {
        this.token++;
        if (!this.load(p)) this.next();
      } else this.next();
      return;
    }
    this.state = 'done';
    this.viewIdx = null;
    board.setMovable(null);
    board.setPosition(this.chess);
    this.restoreLastMove();
    this.updateButtons();
  },

  analysisMove(from, to, promotion, quiet = false) {
    if (!this.autoMoving) this.stopAuto();
    const c = new Chess(this.aHist[this.aIdx].fen);
    let mv;
    try {
      mv = c.move({ from, to, ...(promotion ? { promotion } : {}) });
    } catch {
      return this.showAnalysisPos();
    }
    this.aHist = this.aHist.slice(0, this.aIdx + 1);
    this.aHist.push({ fen: c.fen(), last: [from, to] });
    this.aIdx++;
    if (quiet) return mv;
    sfx.play(mv.captured ? 'capture' : 'move');
    this.showAnalysisPos();
  },

  analysisNav(where) {
    this.stopAuto();
    const n = this.aHist.length;
    let i = where === 'first' ? 0 : where === 'last' ? n - 1 : this.aIdx + (where === 'prev' ? -1 : 1);
    i = Math.max(0, Math.min(n - 1, i));
    if (i === this.aIdx) return;
    this.aIdx = i;
    sfx.play('move');
    this.showAnalysisPos();
  },

  showAnalysisPos() {
    const h = this.aHist[this.aIdx];
    const c = new Chess(h.fen);
    board.setPosition(c);
    board.setLastMove(h.last?.[0], h.last?.[1]);
    const dests = new Map();
    for (const m of c.moves({ verbose: true })) {
      if (!dests.has(m.from)) dests.set(m.from, []);
      if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
    }
    board.setMovable(c.turn(), dests); // en analyse, on joue les deux camps
    board.setAutoShapes([]);
    this.updateNav();
    const rep = this.repetitions() >= 3;
    if (c.isGameOver() || rep) {
      engine.stop();
      this.stopAuto();
      const msg = c.isCheckmate() ? `Échec et mat : les ${c.turn() === 'w' ? 'Noirs' : 'Blancs'} gagnent.`
        : rep || c.isThreefoldRepetition() ? 'Nulle par répétition.'
        : c.isStalemate() ? 'Pat : partie nulle.'
        : c.isInsufficientMaterial() ? 'Nulle : plus assez de matériel pour mater.'
        : 'Nulle (règle des 50 coups).';
      $('#an-lines').innerHTML = `<div class="an-msg">${msg}</div>`;
      $('#an-depth').textContent = '';
      this.setEvalBar(c.isCheckmate() ? { mate: c.turn() === 'w' ? -1 : 1, cp: null } : { cp: 0, mate: null });
      return;
    }
    engine.onUpdate = (lines, depth) => this.renderAnalysis(h.fen, lines, depth);
    engine.analyse(h.fen).catch(() => {
      $('#an-lines').innerHTML = '<div class="an-msg">Stockfish n’a pas pu démarrer sur cet appareil.</div>';
    });
  },

  renderAnalysis(fen, lines, depth) {
    if (this.state !== 'analysis' || this.aHist[this.aIdx].fen !== fen) return;
    $('#an-depth').textContent = depth ? `profondeur ${depth}` : '';
    this.anDepth = depth;
    this.anFen = fen;
    $('#an-lines').innerHTML = lines
      .map((l, i) => {
        const neg = l.mate !== null ? l.mate < 0 : l.cp < 0;
        const moves = pvTokens(fen, l.pv, me.settings.anExpand ? 40 : 12)
          .map((t) => `${t.no ? `<span class="an-no">${t.no}</span>` : ''}<span class="an-mv" data-k="${t.i}">${esc(t.san)}</span>`)
          .join(' ');
        return `<div class="an-line" data-i="${i}" title="Clique sur un coup pour jouer la suite jusqu'à lui"><span class="an-eval ${neg ? 'neg' : ''}">${formatEval(l)}</span><span class="an-pv">${moves}</span></div>`;
      })
      .join('') + '<div class="an-line an-empty"></div>'.repeat(Math.max(0, 3 - lines.length));
    keepAnHeight();
    this.setEvalBar(lines[0]);
    board.setAutoShapes(
      lines.map((l, i) => ({
        from: l.pv[0]?.slice(0, 2),
        to: l.pv[0]?.slice(2, 4),
        opacity: i === 0 ? 0.75 : 0.35,
        scale: i === 0 ? 1 : 0.7,
      })).filter((a) => a.from).reverse()
    );
    this.anLines = lines;
  },

  setEvalBar(line) {
    const share = whiteShare(line);
    const bar = $('#evalbar');
    bar.querySelector('.eb-white').style.height = share + '%';
    bar.querySelector('.eb-text').textContent = formatEval(line).replace('+', '');
    bar.classList.toggle('black-better', share < 50);
  },

  // Nombre de fois que la position actuelle est déjà apparue dans l'analyse.
  repetitions() {
    const key = (f) => f.split(' ').slice(0, 4).join(' ');
    const cur = key(this.aHist[this.aIdx].fen);
    return this.aHist.slice(0, this.aIdx + 1).filter((h) => key(h.fen) === cur).length;
  },

  // --- Déroulé : Stockfish joue les meilleurs coups jusqu'au mat ou à la nulle ---
  toggleAuto() {
    if (this.auto) return this.stopAuto();
    if (this.state !== 'analysis') return;
    this.auto = { t: 0 };
    $('#an-auto').classList.add('on');
    $('#an-auto span').textContent = 'Pause';
    this.autoTick();
  },

  stopAuto() {
    if (!this.auto) return;
    clearTimeout(this.auto.timer);
    this.auto = null;
    $('#an-auto').classList.remove('on');
    $('#an-auto span').textContent = 'Dérouler';
  },

  autoTick() {
    const a = this.auto;
    if (!a) return;
    if (this.state !== 'analysis') return this.stopAuto();
    const h = this.aHist[this.aIdx];
    const c = new Chess(h.fen);
    if (c.isGameOver() || this.repetitions() >= 3) return this.stopAuto();
    const now = Date.now();
    if (!a.t) a.t = now;
    const ready = this.anFen === h.fen && this.anLines?.[0]?.pv?.length
      && now - a.t >= 450 && (this.anDepth >= 12 || now - a.t >= 1500);
    if (ready) {
      const u = this.anLines[0].pv[0];
      this.autoMoving = true;
      const mv = this.analysisMove(u.slice(0, 2), u.slice(2, 4), u[4], true);
      this.autoMoving = false;
      if (!mv) return this.stopAuto();
      sfx.play(mv.captured ? 'capture' : 'move');
      this.showAnalysisPos();
      if (!this.auto) return; // fin de partie détectée
      a.t = Date.now();
    }
    a.timer = setTimeout(() => this.autoTick(), 80);
  },

  playLine(i, upto = 0) {
    this.stopAuto();
    const l = this.anLines?.[+i];
    if (!l) return;
    // Joue la suite jusqu'au coup cliqué (le 1er coup si on clique ailleurs sur la ligne).
    let last = null;
    for (const u of l.pv.slice(0, +upto + 1)) last = this.analysisMove(u.slice(0, 2), u.slice(2, 4), u[4], true) || last;
    if (!last) return;
    sfx.play(last.captured ? 'capture' : 'move');
    this.showAnalysisPos();
  },

  // --- Revoir les coups (flèches ◀ ▶) ---
  snap(mv) {
    this.history.push({ fen: this.chess.fen(), last: mv ? [mv.from, mv.to] : null });
    this.viewIdx = null; // un nouveau coup ramène à la position actuelle
    this.updateNav();
  },

  nav(where) {
    if (this.state === 'analysis') return this.analysisNav(where);
    const n = this.history?.length || 0;
    if (!n || this.state === 'loading' || this.state === 'error') return;
    const cur = this.viewIdx ?? n - 1;
    let i = where === 'first' ? 0 : where === 'last' ? n - 1 : cur + (where === 'prev' ? -1 : 1);
    i = Math.max(0, Math.min(n - 1, i));
    if (i === cur) return;
    clearTimeout(this.autoTimer); // on regarde les coups : pas de passage automatique
    board.clearShapes();
    if (i === n - 1) {
      this.viewIdx = null;
      board.setPosition(this.chess);
      this.restoreLastMove();
      if (this.state === 'play') this.enable();
      else if (this.state === 'wait' || this.state === 'intro') board.setPremovable(this.color);
    } else {
      this.viewIdx = i;
      const h = this.history[i];
      board.setMovable(null);
      board.setPremovable(null);
      board.setPosition(new Chess(h.fen));
      board.setLastMove(h.last?.[0], h.last?.[1]);
    }
    sfx.play('move');
    this.updateNav();
  },

  updateNav() {
    const an = this.state === 'analysis';
    const n = an ? this.aHist.length : this.history?.length || 0;
    const cur = an ? this.aIdx : this.viewIdx ?? n - 1;
    const off = !n || this.state === 'loading';
    $('#nav-first').disabled = $('#nav-prev').disabled = off || cur <= 0;
    $('#nav-next').disabled = $('#nav-last').disabled = off || cur >= n - 1;
    $('#nav-moves').classList.toggle('viewing', !an && this.viewIdx !== null);
  },

  restoreLastMove() {
    const h = this.chess.history({ verbose: true }).at(-1);
    board.setLastMove(h?.from, h?.to);
  },

  userMove(from, to, promotion) {
    if (this.state === 'analysis') return this.analysisMove(from, to, promotion);
    if (this.state !== 'play' || !from) {
      board.setPosition(this.chess, false);
      return;
    }
    const tok = this.token;
    const sol = this.puzzle.solution;
    const expected = sol[this.step];
    const test = new Chess(this.chess.fen());
    let mv;
    try {
      mv = test.move({ from, to, ...(promotion ? { promotion } : {}) });
    } catch {
      board.setPosition(this.chess, false);
      return;
    }
    const uci = from + to + (promotion || '');
    const right = uci === expected || test.isCheckmate();
    board.setMovable(null);

    if (right) {
      this.snap(this.chess.move({ from, to, ...(promotion ? { promotion } : {}) }));
      this.step++;
      this.hintLevel = 0;
      board.setHints([]);
      board.setPosition(this.chess);
      board.setLastMove(from, to);
      if (this.step >= sol.length || this.chess.isCheckmate()) {
        sfx.play(mv.captured ? 'capture' : 'move');
        return this.solved();
      }
      sfx.play('good');
      board.flash(to, 'good');
      this.feedback('good', pick(['Bien vu ! Continue…', 'Oui ! Et maintenant ?', 'Excellent, continue !', 'Parfait. La suite ?']));
      this.state = 'wait';
      this.updateButtons();
      board.setPremovable(this.color);
      setTimeout(() => {
        if (tok !== this.token) return;
        const reply = this.chess.move(uciMove(sol[this.step]));
        this.snap(reply);
        this.step++;
        board.setPosition(this.chess);
        board.setLastMove(reply.from, reply.to);
        sfx.play(reply.captured ? 'capture' : 'move');
        this.state = 'play';
        this.enable();
        this.updateButtons();
      }, 300);
    } else {
      this.state = 'wait';
      this.updateButtons();
      board.setPremovable(null);
      board.setPosition(test);
      board.setLastMove(from, to);
      board.flash(to, 'bad');
      if (!(me.settings.sound && !this.failed && !this.practice && Cheer.fail(me.settings.failSound))) sfx.play('bad');
      if (!this.failed && !this.recorded) this.record('loss');
      this.failed = true;
      this.feedback('bad', this.practice ? 'Ce n\'est pas le bon coup. Essaie encore !' : 'Ce n\'est pas le bon coup. Réessaie, ou regarde la solution.');
      setTimeout(() => {
        if (tok !== this.token) return;
        board.setPosition(this.chess);
        this.restoreLastMove();
        this.state = 'play';
        this.enable();
        this.updateButtons();
      }, 600);
    }
  },

  rememberDone() {
    this.lastDone = { history: this.history.map((h) => ({ ...h })), color: this.color };
  },

  solved() {
    this.state = 'done';
    this.rememberDone();
    if (this.failed && !this.practice && !this.free) {
      me.stats.comebacks++;
      progress({ type: 'misc' });
    }
    board.setMovable(null);
    board.setPremovable(null);
    let res = this.failed ? 'loss' : this.hinted ? 'help' : 'win';
    if (!this.recorded) this.record(res);
    if (this.practice) {
      sfx.play('win');
      this.feedback('win', 'Bien joué ! (entraînement : pas de points en jeu)');
    } else if (this.free && res === 'win') {
      if (!(me.settings.sound && Cheer.cheer(me.settings.cheer))) sfx.play('win');
      this.feedback('win', `${pick(['Bravo !', 'Superbe !', 'Bien joué !', 'Magnifique !'])} <span class="muted">(mode libre)</span>`);
    } else if (this.free) {
      sfx.play('good');
      this.feedback('neutral', 'Résolu ! Compté comme raté dans ta série libre.');
    } else if (res === 'win') {
      const s = me.settings;
      const kind = cheerKind(s, { streak: me.streak, gap: this.puzzle.rating - (me.rating - this.lastDelta) });
      if (!(s.sound && Cheer.cheer(kind))) sfx.play('win');
      this.feedback('win', `${pick(['Bravo !', 'Superbe !', 'Bien joué !', 'Magnifique !'])} <b>+${this.lastDelta} points</b>`);
    } else if (res === 'help') {
      sfx.play('good');
      this.feedback('neutral', 'Résolu avec un indice : il compte comme raté. Essaie sans au prochain !');
    } else {
      sfx.play('good');
      this.feedback('neutral', 'Résolu ! L\'erreur du début compte quand même. Courage pour le prochain.');
    }
    this.renderStatus();
    this.updateButtons();
    if (me.settings.autoNext && res === 'win' && !this.practice) {
      const tok = this.token;
      clearTimeout(this.autoTimer);
      this.autoTimer = setTimeout(() => tok === this.token && this.next(), 700);
    }
  },

  record(res) {
    const p = this.puzzle;
    if (this.free) {
      // Mode libre : rien ne change au classement, on compte juste la série.
      if (res === 'win') me.free.ok++;
      else me.free.ko++;
      this.recorded = true;
      this.lastDelta = 0;
      save();
      renderFree();
      return;
    }
    const before = me.rating;
    let d = 0;
    if (res === 'win') d = R.delta(me.rating, p.rating, 1, me.games);
    if (res === 'loss') d = R.delta(me.rating, p.rating, 0, me.games);
    me.rating += d;
    me.games++;
    if (res === 'win') {
      me.wins++;
      me.streak++;
      me.bestStreak = Math.max(me.bestStreak, me.streak);
    } else if (res === 'loss') {
      me.losses++;
      me.streak = 0;
    } else me.helped++;
    me.peakRating = Math.max(me.peakRating, me.rating);
    me.ratingHistory.push(me.rating);
    me.history.unshift({ id: p.id, r: p.rating, res, d, t: Date.now(), th: p.themes.slice(0, 8) });
    me.pending = null;
    this.recorded = true;
    this.lastDelta = d;
    save();
    renderHeader(d);
    renderRecent();
    progress({ type: 'puzzle', mode: 'train', res, puzzle: p, ratingBefore: before, ms: res === 'win' && this.playStart ? performance.now() - this.playStart : 0 });
    const lvBefore = R.level(before), lvAfter = R.level(me.rating);
    if (lvAfter > lvBefore) {
      const tBefore = R.title(before), tAfter = R.title(me.rating);
      setTimeout(() => {
        sfx.play('level');
        confetti();
        toast(tAfter.name !== tBefore.name
          ? `<img src="img/pieces/w${tAfter.icon}.svg" alt=""> Tu passes au rang <b>${tAfter.name}</b> ! Niveau ${lvAfter}`
          : `⬆ Niveau <b>${lvAfter}</b> atteint ! Les problèmes vont être un peu plus durs.`, 'level');
      }, 500);
    }
  },

  hint() {
    if (this.state !== 'play') return;
    const exp = this.puzzle.solution[this.step];
    // Comme sur Chess.com : un indice, et le problème compte comme raté.
    const first = !this.recorded;
    if (first) this.record('loss');
    this.hinted = true;
    this.hintLevel = Math.min(2, this.hintLevel + 1);
    board.setHints(this.hintLevel === 1 ? [exp.slice(0, 2)] : [exp.slice(0, 2), exp.slice(2, 4)]);
    const cost = first && this.lastDelta ? ` <small>(indice : problème compté comme raté, ${this.lastDelta} points)</small>` : '';
    this.feedback('info', (this.hintLevel === 1
      ? 'C\'est cette pièce qu\'il faut jouer. Encore un indice ?'
      : 'Et voici la case où elle doit aller !') + cost);
    this.updateButtons();
  },

  showSolution() {
    if (this.state !== 'play') return;
    const tok = this.token;
    board.setMovable(null);
    board.setPremovable(null);
    board.setHints([]);
    if (!this.recorded) this.record('loss');
    this.failed = true;
    this.state = 'replay';
    this.updateButtons();
    this.feedback('info', 'Regarde bien la solution…');
    const sol = this.puzzle.solution;
    const step = () => {
      if (tok !== this.token) return;
      if (this.step >= sol.length) {
        this.state = 'done';
        this.rememberDone();
        this.feedback('neutral', 'Voilà la solution. Tu peux rejouer ce problème pour t\'entraîner.');
        this.renderStatus();
        this.updateButtons();
        return;
      }
      const mv = this.chess.move(uciMove(sol[this.step]));
      this.snap(mv);
      this.step++;
      board.setPosition(this.chess);
      board.setLastMove(mv.from, mv.to);
      sfx.play(mv.captured ? 'capture' : 'move');
      setTimeout(step, 850);
    };
    setTimeout(step, 300);
  },

  skipOrNext() {
    if (this.state === 'loading') return;
    if (this.state === 'error') return this.next();
    if (this.puzzle && ['play', 'wait', 'intro'].includes(this.state)) {
      if (!this.recorded) this.record('loss');
      // Le problème qu'on quitte (raté, aidé ou passé) devient « le précédent » :
      // sinon « Analyser le problème précédent » renverrait à celui d'avant.
      if (this.history?.length) this.rememberDone();
    }
    this.next();
  },

  retry() {
    if (!this.puzzle) return;
    this.closeAnalysis(true);
    this.token++;
    this.load(this.puzzle, true);
  },

  // --- Affichage ---
  renderStatus() {
    const p = this.puzzle;
    if (!p) return;
    const white = this.color === 'w';
    $('#turn').className = 'turn ' + (white ? 'white' : 'black');
    $('#turn-text').textContent = `Tu joues les ${white ? 'Blancs' : 'Noirs'}`;
    // Pas d'objectif affiché (« mat en 2 »…) : à toi de trouver ce qu'il y a à faire.
    $('#objective').hidden = true;
    const gap = p.rating - me.rating;
    const feel = gap < -250 ? 'Plutôt facile' : gap < -80 ? 'Accessible' : gap <= 120 ? 'À ton niveau' : gap <= 300 ? 'Difficile' : 'Très difficile';
    const done = this.state === 'done';
    const themes = themeNames(p.themes);
    $('#puzzle-meta').innerHTML = done
      ? `<div class="meta-row"><span>Problème classé <b>${p.rating}</b></span><a href="https://lichess.org/training/${esc(p.id)}" target="_blank" rel="noopener">Voir sur Lichess ${ICON.ext}</a></div>
         ${themes.length ? `<div class="tags">${themes.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}`
      : this.free
        ? `<div class="meta-row"><span>Mode libre : <b>${me.free.elo}</b> environ</span><span class="muted">Sans effet sur ton classement</span></div>`
        : `<div class="meta-row"><span>Difficulté : <b>${feel}</b></span><span class="muted">Problème n° ${me.games + (this.recorded ? 0 : 1)}</span></div>`;
  },

  feedback(kind, html) {
    const el = $('#feedback');
    el.className = 'feedback ' + kind;
    el.innerHTML = html;
  },

  updateButtons() {
    const s = this.state;
    this.updateNav();
    $('#btn-hint').disabled = s !== 'play' || this.hintLevel >= 2;
    $('#btn-solution').disabled = s !== 'play';
    $('#btn-retry').hidden = s !== 'done' && s !== 'analysis';
    const canPrev = !!this.lastDone && ['play', 'intro', 'wait'].includes(s);
    $('#btn-analyse').disabled = !(s === 'done' || canPrev);
    $('#btn-analyse-label').textContent = s === 'done' || s === 'analysis' ? 'Analyser avec Stockfish' : 'Analyser le problème précédent';
    $('#btn-analyse').hidden = s === 'analysis';
    const next = $('#btn-next');
    next.disabled = s === 'loading' || s === 'replay';
    const finished = s === 'done' || s === 'error' || s === 'analysis';
    next.classList.toggle('primary', finished);
    next.firstChild.textContent = finished || this.recorded ? 'Suivant ' : 'Passer ';
    next.title = finished || this.recorded ? 'Problème suivant (touche Entrée)' : 'Passer ce problème (compte comme raté)';
  },

  overlay(html) {
    const o = $('#board-overlay');
    if (!html) { o.hidden = true; o.innerHTML = ''; return; }
    o.innerHTML = html;
    o.hidden = false;
  },

  showError(e) {
    this.state = 'error';
    this.updateButtons();
    if (e?.status === 429) {
      let left = 60;
      const draw = () => this.overlay(`<p><b>Lichess demande de patienter un peu.</b></p><p>Nouvel essai dans ${left} s…</p>`);
      draw();
      clearInterval(this.retryTimer);
      this.retryTimer = setInterval(() => {
        left--;
        if (left <= 0) { clearInterval(this.retryTimer); this.next(); } else draw();
      }, 1000);
      return;
    }
    this.overlay(`<p><b>Impossible de charger un problème.</b></p>
      <p class="muted">Vérifie ta connexion internet. Les problèmes viennent de lichess.org.</p>
      <button class="btn primary" id="btn-reload">Réessayer</button>`);
    $('#btn-reload').addEventListener('click', () => this.next());
  },
};


// ---------------------------------------------------------------------------
// Progression : statistiques, défis du jour, trophées
// ---------------------------------------------------------------------------

let pending = []; // notifications en attente (retenues pendant un sprint)

function updateStats(ev) {
  const s = me.stats;
  const d = today();
  if (s.lastDay !== d) {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    s.dayStreak = s.lastDay === today(y) ? s.dayStreak + 1 : 1;
    s.lastDay = d;
    s.bestDayStreak = Math.max(s.bestDayStreak, s.dayStreak);
  }
  if (ev.type === 'puzzle') {
    if (s.countDay !== d) {
      s.countDay = d;
      s.dayCount = 0;
    }
    s.dayCount++;
    s.bestDayCount = Math.max(s.bestDayCount, s.dayCount);
  }
  if (ev.type === 'puzzle' && ev.res === 'win') {
    for (const t of ev.puzzle.themes) s.themes[t] = (s.themes[t] || 0) + 1;
    s.bestUpset = Math.max(s.bestUpset, ev.puzzle.rating - ev.ratingBefore);
    s.maxSolved = Math.max(s.maxSolved, ev.puzzle.rating);
    if (ev.ms > 0) s.fastest = Math.min(s.fastest, ev.ms);
    const h = new Date().getHours();
    if (h < 5) s.night++;
    else if (h < 8) s.morning++;
  }
  if (ev.type === 'sprint') {
    s.sprintsPlayed++;
    s.sprintSolved += ev.score;
    s.sprintBest[ev.duration] = Math.max(s.sprintBest[ev.duration] || 0, ev.score);
    s.bestCombo = Math.max(s.bestCombo, ev.maxCombo);
  }
}

function progress(ev) {
  if (!me) return;
  updateStats(ev);
  const doneC = applyChallenges(me, ev);
  if (doneC.length) {
    me.stats.dailyDone += doneC.length;
    if (me.daily.items.every((c) => c.done)) me.stats.perfectDays++;
  }
  const newT = checkTrophies(me);
  save();
  for (const c of doneC) pending.push({ kind: 'challenge', c });
  for (const t of newT) pending.push({ kind: 'trophy', t });
  renderDaily();
  renderTrophyCount();
  LB.submitSoon(me, trophyCount(me), save);
  if (!sprint.running) flushNotes();
}

function flushNotes() {
  const notes = pending;
  pending = [];
  notes.forEach((n, i) => {
    setTimeout(() => {
      if (n.kind === 'challenge') {
        sfx.play('good');
        toast(`<span class="toast-icon">🎯</span><span>Défi réussi !<br><b>${esc(n.c.label)}</b></span>`, 'good');
      } else {
        sfx.play('level');
        confetti();
        toast(`<span class="toast-icon">${n.t.icon}</span><span>Trophée débloqué : <b>${esc(n.t.name)}</b><br><small>${esc(n.t.desc)}</small></span>`, 'level');
      }
    }, 600 + i * 1100);
  });
}

function renderDaily() {
  if (!me) return;
  const d = ensureDaily(me);
  const done = d.items.filter((c) => c.done).length;
  $('#daily-count').textContent = done === 3 ? 'Tous réussis !' : `${done}/3`;
  $('#daily').innerHTML = d.items
    .map((c) => `<li class="${c.done ? 'done' : ''}">
        <span class="dicon">${c.done ? '✅' : c.icon}</span>
        <span class="dmain"><span>${esc(c.label)}</span><span class="progress"><div style="width:${Math.round((c.progress / c.goal) * 100)}%"></div></span></span>
        <span class="dval">${c.progress}/${c.goal}</span>
      </li>`)
    .join('');
}

function renderTrophyCount() {
  if (me) $('#trophy-count').textContent = `${trophyCount(me)}/${TROPHIES.length}`;
}

function openTrophies() {
  const n = trophyCount(me);
  const sorted = [...TROPHIES].sort((a, b) => (me.trophies[b.id] ? 1 : 0) - (me.trophies[a.id] ? 1 : 0));
  modal(
    `<div class="modal-head">
       <div><h2>Trophées</h2><p class="muted">${n} sur ${TROPHIES.length} débloqués</p></div>
       <button class="icon-btn" data-close aria-label="Fermer">${ICON.cross}</button>
     </div>
     <div class="progress big"><div style="width:${(n / TROPHIES.length) * 100}%"></div></div>
     ${CATEGORIES.map((c) => {
       const list = sorted.filter((t) => t.cat === c.key);
       const got = list.filter((t) => me.trophies[t.id]).length;
       return `<h3 class="sub-title trophy-cat">${c.label} <span>${got}/${list.length}</span></h3>
     <div class="trophy-grid">${list
       .map((t) => {
         const at = me.trophies[t.id];
         const v = Math.max(0, Math.min(t.goal, t.value(me)));
         return `<div class="trophy ${at ? 'on' : ''}">
           <span class="ticon">${t.icon}</span>
           <b>${esc(t.name)}</b>
           <small>${esc(t.desc)}</small>
           ${at ? `<span class="tdate">${new Date(at).toLocaleDateString('fr-FR')}</span>`
                : `<span class="progress"><div style="width:${(v / t.goal) * 100}%"></div></span>`}
         </div>`;
       })
       .join('')}</div>`;
     }).join('')}`,
    { wide: true }
  );
}

// ---------------------------------------------------------------------------
// Classement en ligne
// ---------------------------------------------------------------------------

let lbBoard = 'rating';

function lbValue(board, v) {
  return board === 'rating' ? `${v} <small>pts</small>` : `${v}`;
}

function lbRow(r, rank, board, mine) {
  const medal = rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : rank;
  return `<li class="lb-row ${mine ? 'me' : ''}" ${r.id ? `data-player="${esc(r.id)}" title="Voir la fiche de ${esc(r.name)}"` : ''}>
      <span class="lb-rank">${medal}</span>
      ${avatarHtml(r.avatar, 'sm')}
      <span class="lb-name">${esc(r.name)}${mine ? ' <small>(toi)</small>' : ''}</span>
      <span class="lb-val">${lbValue(board, r[board])}${board === 'rating' && r.peak > r.rating ? `<small class="lb-ath">ATH ${r.peak}</small>` : ''}</span>
    </li>`;
}

// Fiche d'un joueur du classement : points, record, courbe, derniers problèmes.
async function lbPlayer(el, id, back) {
  const box = $('#lb-detail', el);
  el.classList.add('lb-showing');
  box.innerHTML = '<p class="lb-empty">Chargement…</p>';
  let p = null;
  try { p = await LB.player(id); } catch { /* hors ligne */ }
  if (!p) {
    box.innerHTML = '<p class="lb-empty">Fiche introuvable.</p><button class="btn ghost small" data-lb-back>‹ Retour</button>';
    return;
  }
  const t = R.title(p.rating);
  const curve = Array.isArray(p.curve) ? p.curve.filter((v) => typeof v === 'number') : [];
  const recent = Array.isArray(p.recent) ? p.recent : [];
  const rate = recent.length ? Math.round((recent.filter((h) => h.res === 'win').length / recent.length) * 100) : null;
  box.innerHTML = `
    <button class="btn ghost small lb-back" data-lb-back>‹ Classement</button>
    <div class="lb-head">
      ${avatarHtml(p.avatar, 'big')}
      <div><h3>${esc(p.name)}${p.id === me.online.id ? ' <small class="muted">(toi)</small>' : ''}</h3><p class="muted">${t.name} · niveau ${R.level(p.rating)}</p></div>
    </div>
    <div class="stats-grid">
      <div><b>${p.rating}</b><small>points</small></div>
      <div><b>${p.peak}</b><small>record (ATH)</small></div>
      <div><b>${p.games || p.solved}</b><small>problèmes</small></div>
      <div><b>${p.best_streak}</b><small>meilleure série</small></div>
      <div><b>${rate === null ? '—' : rate + '%'}</b><small>réussis (40 derniers)</small></div>
      <div><b>${p.trophies}</b><small>trophées</small></div>
    </div>
    <div class="lb-records">
      <span>⚡ Sprint 3 min <b>${p.rush_180 || '—'}</b></span>
      <span>⏱️ 5 min <b>${p.rush_300 || '—'}</b></span>
      <span>❤️ Survie <b>${p.rush_survival || '—'}</b></span>
    </div>
    <h3 class="sub-title">Évolution</h3>
    ${curve.length >= 2 ? ratingChart(curve) : '<p class="empty">Pas encore de courbe : elle apparaîtra à sa prochaine connexion.</p>'}
    <h3 class="sub-title">Derniers problèmes</h3>
    ${recent.length ? historyHtml(recent) : '<p class="empty">Pas encore d’historique : il apparaîtra à sa prochaine connexion.</p>'}`;
  box.scrollTop = 0;
}

function openLeaderboard() {
  const m = modal(`
    <div class="modal-head">
      <div><h2>Classement</h2><p class="muted" id="lb-sub">Tous les joueurs en ligne</p></div>
      <button class="icon-btn" data-close aria-label="Fermer">${ICON.cross}</button>
    </div>
    <div class="lb-main">
      <div class="lb-tabs">${LB.BOARDS.map((b) => `<button type="button" data-b="${b.key}" class="${b.key === lbBoard ? 'on' : ''}">${b.icon} ${b.label}</button>`).join('')}</div>
      <ol class="lb-list" id="lb-list"><li class="lb-empty">Chargement…</li></ol>
      <div class="lb-me" id="lb-me"></div>
      <p class="muted small center lb-hint">Clique sur un joueur pour voir sa fiche.</p>
      <label class="toggle lb-opt"><input type="checkbox" id="lb-on" ${me.online.on ? 'checked' : ''}><span>Apparaître dans le classement <small class="muted">(ton nom et ton avatar sont publics)</small></span></label>
    </div>
    <div class="lb-detail" id="lb-detail"></div>
  `, { wide: true });
  const el = m.el;
  el.addEventListener('click', (e) => {
    const back = e.target.closest('[data-lb-back]');
    if (back) {
      el.classList.remove('lb-showing');
      return;
    }
    const row = e.target.closest('[data-player]');
    if (row && !e.target.closest('a')) lbPlayer(el, row.dataset.player);
  });
  let seq = 0;

  async function load() {
    const my = ++seq;
    const board = lbBoard;
    const list = $('#lb-list', el);
    const meBox = $('#lb-me', el);
    list.innerHTML = '<li class="lb-empty">Chargement…</li>';
    meBox.innerHTML = '';
    try {
      // On envoie d'abord ses propres scores pour se voir à jour.
      await LB.submitNow(me, trophyCount(me), save).catch(() => {});
      const rows = await LB.top(board, 50);
      if (my !== seq) return;
      const myId = me.online.on ? me.online.id : null;
      list.innerHTML = rows.length
        ? rows.map((r, i) => lbRow(r, i + 1, board, r.id === myId)).join('')
        : '<li class="lb-empty">Personne pour l\'instant. Sois le premier !</li>';
      if (!me.online.on) {
        meBox.innerHTML = '<p class="muted center">Tu es caché du classement.</p>';
      } else if (!LB.eligible(me)) {
        meBox.innerHTML = '<p class="muted center">Résous un problème pour entrer dans le classement.</p>';
      } else if (!rows.some((r) => r.id === myId)) {
        const mine = { id: me.online.id, name: me.name, avatar: me.avatar, peak: Math.round(me.peakRating), rating: Math.round(me.rating), solved: me.wins, best_streak: me.bestStreak,
          rush_180: me.stats.sprintBest[180], rush_300: me.stats.sprintBest[300], rush_survival: me.stats.sprintBest[0], trophies: trophyCount(me) };
        if (mine[board] > 0) {
          const { rank, total } = await LB.rankOf(board, mine[board]);
          if (my !== seq) return;
          meBox.innerHTML = `<ol class="lb-list">${lbRow(mine, rank, board, true)}</ol><p class="muted center">${total} joueurs classés</p>`;
        } else {
          meBox.innerHTML = '<p class="muted center">Pas encore de score ici.</p>';
        }
      }
    } catch {
      if (my !== seq) return;
      list.innerHTML = '<li class="lb-empty">Impossible de charger le classement. Vérifie ta connexion.</li>';
    }
  }

  $('.lb-tabs', el).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    lbBoard = b.dataset.b;
    el.querySelectorAll('.lb-tabs button').forEach((x) => x.classList.toggle('on', x === b));
    load();
  });
  $('#lb-on', el).addEventListener('change', async (e) => {
    me.online.on = e.target.checked;
    me.online.last = '';
    save();
    if (!me.online.on) await LB.remove(me).catch(() => {});
    save();
    load();
  });
  load();
}

// ---------------------------------------------------------------------------
// Modes : problèmes / sprint
// ---------------------------------------------------------------------------

let mode = 'train';

function setMode(m, force = false) {
  if (m === 'trophies') return openTrophies();
  if (m === 'leaderboard') return openLeaderboard();
  if (m === mode && !force && !game.external) return;
  if (mode === 'online' && m !== 'online') online.hide();
  if (sprint.running) {
    sprint.stop();
    flushNotes();
  }
  if (game.external) {
    game.leaveExternal();
    game.closeAnalysis(true);
    game.state = 'idle';
  }
  mode = m;
  document.querySelectorAll('.mode-tab').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $('#panel-train').hidden = m !== 'train';
  $('#panel-sprint').hidden = m !== 'sprint';
  $('#panel-online').hidden = m !== 'online';
  if (m === 'online') {
    game.stop();
    sprint.stop();
    game.overlay(null);
    online.show();
  } else if (m === 'sprint') {
    game.stop();
    active = sprint;
    sprint.setup();
  } else {
    sprint.stop();
    active = game;
    game.overlay(null);
    game.next();
  }
}

document.querySelector('.modebar').addEventListener('click', (e) => {
  const b = e.target.closest('.mode-tab');
  if (b && me) setMode(b.dataset.mode);
});

// ---------------------------------------------------------------------------
// Mode sprint
// ---------------------------------------------------------------------------

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtTime = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
// Règles façon Puzzle Rush de Chess.com : 3 min, 5 min ou Survie (sans chrono).
// Dans tous les modes, 3 erreurs et c'est fini.
const DURATIONS = [180, 300, 0];
const LIVES = 3;
const durLabel = (d) => (d ? `${d / 60} min` : 'Survie');
const modeName = (d) => (d ? `${d / 60} min` : 'Survie');

const sprint = {
  token: 0,
  running: false,
  state: 'setup', // setup | loading | countdown | run | end
  duration: 180,
  endAt: 0,
  timer: 0,
  seq: [],
  idx: 0,
  score: 0,
  combo: 0,
  maxCombo: 0,
  errors: 0,
  results: [],
  chess: null,
  puzzle: null,
  step: 0,
  color: 'w',
  newRecord: false,

  stop() {
    this.token++;
    clearInterval(this.timer);
    this.running = false;
    if (this.state !== 'end') this.state = 'setup';
    board.setPremovable(null);
  },

  setup() {
    this.stop();
    this.battle = null;
    this.state = 'setup';
    board.setMovable(null);
    board.setHints([]);
    board.setOrientation('white');
    board.setPosition(new Chess(), false);
    board.setLastMove(null);
    game.overlay(null);
    this.render();
  },

  // Duel en ligne : mêmes problèmes pour les deux joueurs, départ à l'heure du serveur.
  startBattle(seq, startLocal, duration, hooks) {
    const tok = ++this.token;
    clearInterval(this.timer);
    this.battle = hooks;
    this.seq = seq;
    this.duration = duration;
    Object.assign(this, { idx: 0, score: 0, combo: 0, maxCombo: 0, errors: 0, results: [], newRecord: false });
    this.running = true;
    this.state = 'countdown';
    board.setMovable(null);
    board.setPremovable(null);
    board.setHints([]);
    board.setOrientation('white');
    board.setPosition(new Chess(), false);
    board.setLastMove(null);
    board.clearShapes();
    this.render();
    setTimeout(() => {
      if (tok !== this.token) return;
      this.state = 'run';
      this.endAt = startLocal + duration * 1000;
      this.render();
      this.timer = setInterval(() => this.tick(), 100);
      this.tick();
      this.load();
    }, Math.max(0, startLocal - performance.now()));
  },

  async start() {
    const tok = ++this.token;
    this.battle = null;
    clearInterval(this.timer);
    this.duration = me.settings.sprintDuration;
    this.state = 'loading';
    this.render();
    game.overlay('<div class="spinner"></div><p>Préparation du sprint…</p>');
    try {
      this.seq = await source.sprintSequence(me);
    } catch {
      if (tok !== this.token) return;
      this.state = 'setup';
      this.render();
      game.overlay(`<p><b>Impossible de préparer le sprint.</b></p>
        <p class="muted">Vérifie ta connexion internet. Les problèmes viennent de lichess.org.</p>
        <button class="btn primary" id="sp-retry">Réessayer</button>`);
      $('#sp-retry').addEventListener('click', () => this.start());
      return;
    }
    if (tok !== this.token) return;
    Object.assign(this, { idx: 0, score: 0, combo: 0, maxCombo: 0, errors: 0, results: [], newRecord: false });
    this.running = true;
    this.state = 'countdown';
    this.render();
    for (const n of [3, 2, 1]) {
      game.overlay(`<div class="countdown">${n}</div>`);
      sfx.play('move');
      await wait(750);
      if (tok !== this.token) return;
    }
    game.overlay(null);
    this.state = 'run';
    this.endAt = this.duration ? performance.now() + this.duration * 1000 : Infinity;
    this.render();
    if (this.duration) this.timer = setInterval(() => this.tick(), 100);
    this.load();
  },

  remaining() {
    return Math.max(0, this.endAt - performance.now());
  },

  tick() {
    const r = this.remaining();
    const el = $('#sp-timer');
    if (el) {
      el.textContent = fmtTime(r);
      el.classList.toggle('low', r < 10000);
    }
    if (r <= 0) this.finish();
  },

  load() {
    const tok = this.token;
    if (this.idx >= this.seq.length) return this.finish();
    const p = this.seq[this.idx];
    let chess, last;
    try {
      ({ chess, last } = puzzleStart(p));
      const check = new Chess(chess.fen());
      check.move(last);
      for (const u of p.solution) check.move(uciMove(u));
    } catch {
      this.idx++;
      return this.load();
    }
    this.puzzle = p;
    this.chess = chess;
    this.step = 0;
    this.color = chess.turn() === 'w' ? 'b' : 'w';
    if (!me.seen.includes(p.id)) me.seen.push(p.id);
    board.setMovable(null);
    board.setHints([]);
    board.setOrientation(this.color === 'w' ? 'white' : 'black');
    board.setPosition(chess, false);
    board.setLastMove(null);
    board.clearShapes();
    board.setPremovable(this.color);
    this.renderTurn();
    setTimeout(() => {
      if (tok !== this.token) return;
      const mv = this.chess.move(last);
      board.setPosition(this.chess);
      board.setLastMove(mv.from, mv.to);
      sfx.play(mv.captured ? 'capture' : 'move');
      this.playStart = performance.now();
      this.enable();
    }, 250);
  },

  enable() {
    const dests = new Map();
    for (const m of this.chess.moves({ verbose: true })) {
      if (!dests.has(m.from)) dests.set(m.from, []);
      if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
    }
    board.setMovable(this.color, dests);
    board.playPremove();
  },

  userMove(from, to, promotion) {
    if (this.state !== 'run' || !from) {
      if (this.chess) board.setPosition(this.chess, false);
      return;
    }
    const tok = this.token;
    const p = this.puzzle;
    const sol = p.solution;
    const test = new Chess(this.chess.fen());
    let mv;
    try {
      mv = test.move({ from, to, ...(promotion ? { promotion } : {}) });
    } catch {
      board.setPosition(this.chess, false);
      return;
    }
    const right = from + to + (promotion || '') === sol[this.step] || test.isCheckmate();
    board.setMovable(null);
    if (right) {
      this.chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      this.step++;
      board.setPosition(this.chess);
      board.setLastMove(from, to);
      if (this.step >= sol.length || this.chess.isCheckmate()) return this.solved(to);
      sfx.play(mv.captured ? 'capture' : 'move');
      board.setPremovable(this.color);
      setTimeout(() => {
        if (tok !== this.token) return;
        const reply = this.chess.move(uciMove(sol[this.step]));
        this.step++;
        board.setPosition(this.chess);
        board.setLastMove(reply.from, reply.to);
        sfx.play(reply.captured ? 'capture' : 'move');
        this.enable();
      }, 150);
    } else {
      board.setPremovable(null);
      board.setPosition(test);
      board.setLastMove(from, to);
      board.flash(to, 'bad');
      sfx.play('bad');
      this.errors++;
      this.combo = 0;
      this.results.push({ id: p.id, r: p.rating, ok: false });
      this.bump('−1 vie', 'down');
      this.renderHud();
      this.battle?.report();
      const over = this.errors >= LIVES;
      setTimeout(() => {
        if (tok !== this.token) return;
        if (over) return this.finish();
        this.idx++;
        this.load();
      }, over ? 700 : 450);
    }
  },

  solved(sq) {
    const tok = this.token;
    const p = this.puzzle;
    board.setPremovable(null);
    sfx.play('good');
    board.flash(sq, 'good');
    this.score++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.results.push({ id: p.id, r: p.rating, ok: true });
    progress({ type: 'puzzle', mode: 'sprint', res: 'win', puzzle: p, ratingBefore: me.rating, ms: this.playStart ? performance.now() - this.playStart : 0 });
    this.renderHud();
    this.battle?.report();
    setTimeout(() => {
      if (tok !== this.token) return;
      this.idx++;
      this.load();
    }, 120);
  },

  finish() {
    if (this.state !== 'run') return;
    clearInterval(this.timer);
    this.token++;
    this.state = 'end';
    board.setMovable(null);
    board.setPremovable(null);
    if (this.battle) {
      this.running = false;
      sfx.play('win');
      this.battle.end();
      flushNotes();
      return;
    }
    const prev = me.stats.sprintBest[this.duration] || 0;
    this.newRecord = this.score > prev;
    progress({ type: 'sprint', duration: this.duration, score: this.score, maxCombo: this.maxCombo });
    this.running = false;
    if (this.newRecord) {
      sfx.play('level');
      confetti();
    } else sfx.play('win');
    this.render();
    flushNotes();
  },

  bump(text, kind) {
    const el = $('#sp-bump');
    if (!el) return;
    el.textContent = text;
    el.className = 'bump ' + kind;
    void el.offsetWidth;
    el.classList.add('show');
  },

  renderTurn() {
    const t = $('#sp-turn');
    if (!t) return;
    t.className = 'turn ' + (this.color === 'w' ? 'white' : 'black');
    t.lastElementChild.textContent = `Tu joues les ${this.color === 'w' ? 'Blancs' : 'Noirs'}`;
  },

  hearts() {
    const left = Math.max(0, LIVES - this.errors);
    return Array.from({ length: LIVES }, (_, i) => `<span class="heart ${i < left ? '' : 'lost'}">♥</span>`).join('');
  },

  chips() {
    return this.results
      .map((x) => `<a class="chip ${x.ok ? 'win' : 'loss'}" href="https://lichess.org/training/${esc(x.id)}" target="_blank" rel="noopener" title="Problème classé ${x.r}">${x.ok ? ICON.check : ICON.cross}</a>`)
      .join('');
  },

  renderHud() {
    if (this.state !== 'run') return;
    if (this.battle && !$('#sp-score')) return this.battle.render();
    $('#sp-score').textContent = this.score;
    $('#sp-combo').textContent = this.combo;
    $('#sp-lives').innerHTML = this.hearts();
    $('#sp-results').innerHTML = this.chips();
  },

  render() {
    if (this.battle) return this.battle.render();
    const el = $('#panel-sprint');
    const best = me.stats.sprintBest[me.settings.sprintDuration] || 0;
    const dur = me.settings.sprintDuration;
    if (this.state === 'setup' || this.state === 'loading') {
      el.innerHTML = `
        <div class="card sprint-card">
          <div class="sprint-title">
            <span class="bolt"><svg viewBox="0 0 24 24" class="ico"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg></span>
            <h2>Sprint</h2>
          </div>
          <p class="muted">${dur ? `Résous un maximum de problèmes en ${dur / 60} minutes.` : 'Pas de chrono : prends ton temps et va le plus loin possible.'} Les mêmes règles pour tout le monde : on commence très facile, puis chaque problème est plus dur que le précédent.</p>
          <ul class="rules">
            <li><span class="rule-ico heart-ico">♥</span>Tu as <b>3 vies</b> : chaque erreur en coûte une</li>
            <li><span class="rule-ico bad">${ICON.cross}</span><b>3 erreurs</b> et le sprint est terminé${dur ? ', même s’il reste du temps' : ''}</li>
            <li><span class="rule-ico">±</span>Le sprint ne change pas tes points</li>
          </ul>
          <div class="seg" id="sp-durations">${DURATIONS.map((d) => `<button data-d="${d}" class="${d === dur ? 'on' : ''}">${durLabel(d)}</button>`).join('')}</div>
          <div class="record-line">Ton record en ${modeName(dur)} : <b>${best}</b></div>
          <button class="btn primary big" id="sp-start" ${this.state === 'loading' ? 'disabled' : ''}>
            ${this.state === 'loading' ? 'Préparation…' : 'C’est parti !'}
          </button>
        </div>`;
    } else if (this.state === 'countdown' || this.state === 'run') {
      el.innerHTML = `
        <div class="card hud">
          <div class="hud-top">
            ${this.duration ? `<div id="sp-timer" class="timer">${fmtTime(this.duration * 1000)}</div>` : ''}
            <span id="sp-bump" class="bump"></span>
          </div>
          <div class="hud-stats">
            <div><b id="sp-score">${this.score}</b><small>résolus</small></div>
            <div><b id="sp-combo">${this.combo}</b><small>combo</small></div>
            <div><b>${best}</b><small>record</small></div>
          </div>
          <div class="lives-row" id="sp-lives">${this.hearts()}</div>
          <div class="turn" id="sp-turn"><span class="turn-dot"></span><span></span></div>
          <div class="recent" id="sp-results">${this.chips()}</div>
          <button class="btn ghost small" id="sp-stop">Arrêter le sprint</button>
        </div>`;
      this.renderTurn();
    } else {
      const hardest = Math.max(0, ...this.results.filter((x) => x.ok).map((x) => x.r));
      el.innerHTML = `
        <div class="card sprint-end">
          <p class="muted">${this.errors >= LIVES ? '3 erreurs : sprint terminé' : this.duration ? 'Temps écoulé !' : 'Sprint terminé'} · ${modeName(this.duration)}</p>
          <div class="big-score">${this.score}</div>
          <div class="big-label">problème${this.score > 1 ? 's' : ''} résolu${this.score > 1 ? 's' : ''}</div>
          ${this.newRecord ? '<div class="record-badge">🏆 Nouveau record !</div>' : `<div class="muted center">Ton record : ${me.stats.sprintBest[this.duration]}</div>`}
          <div class="stats-grid">
            <div><b>${this.maxCombo}</b><small>meilleur combo</small></div>
            <div><b>${this.errors}</b><small>erreur${this.errors > 1 ? 's' : ''}</small></div>
            <div><b>${hardest || '—'}</b><small>le plus dur réussi</small></div>
          </div>
          ${this.results.length ? `<div class="recent">${this.chips()}</div>` : ''}
          <div class="actions">
            <button class="btn primary" id="sp-again">Rejouer</button>
            <button class="btn" id="sp-back">Problèmes</button>
          </div>
        </div>`;
    }
  },
};

$('#panel-sprint').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t || !me) return;
  if (t.id === 'sp-start' || t.id === 'sp-again') sprint.start();
  else if (t.id === 'sp-stop') sprint.finish();
  else if (t.id === 'sp-back') setMode('train');
  else if (t.dataset.d) {
    me.settings.sprintDuration = +t.dataset.d;
    save();
    sprint.render();
  }
});

// ---------------------------------------------------------------------------
// En ligne : parties contre un ami et duels de problèmes
// ---------------------------------------------------------------------------

const online = createOnline({
  $, esc, board, sfx, modal, confirmBox, toast, confetti, avatarHtml, ICON, source, sprint,
  getMe: () => me,
  save,
  // Victoire en ligne : un grand moment, on prend le son des séries (sinon celui des réussites).
  cheerWin: () => me.settings.sound && Cheer.cheer(me.settings.cheerStreak !== 'off' ? me.settings.cheerStreak : me.settings.cheer),
  cheerFail: () => me.settings.sound && Cheer.fail(me.settings.failSound),
  overlay: (html) => game.overlay(html),
  setActive: (c) => { active = c; },
  analyse: (hist, color) => game.openExternal(hist, color, () => {
    $('#panel-train').hidden = true;
    $('#panel-online').hidden = false;
    online.show();
  }),
});

let pendingCode = null;
const codeFromHash = () => (location.hash.match(/^#p=([A-Za-z0-9]{6})$/) || [])[1] || null;
function joinFromHash() {
  const code = codeFromHash();
  if (!code) return;
  if (!me) {
    pendingCode = code;
    return;
  }
  if (code.toUpperCase() === online.id) return;
  setMode('online');
  online.open(code);
}
window.addEventListener('hashchange', joinFromHash);

$('#btn-hint').addEventListener('click', () => game.hint());
$('#btn-solution').addEventListener('click', () => game.showSolution());
$('#btn-next').addEventListener('click', () => game.skipOrNext());
$('#btn-retry').addEventListener('click', () => game.retry());
$('#btn-analyse').addEventListener('click', () => game.openAnalysis());
$('#an-close').addEventListener('click', () => game.closeAnalysis());
// La zone des lignes ne rétrécit jamais pendant une analyse (moins de lignes,
// mat, lignes plus courtes) : sinon tout ce qui est dessous, dont les flèches,
// bougerait d'un coup à l'autre.
function keepAnHeight(reset) {
  const el = $('#an-lines');
  if (reset) { el.style.minHeight = ''; return; }
  const h = el.offsetHeight;
  if (h > parseFloat(el.style.minHeight || 0)) el.style.minHeight = h + 'px';
}

function applyAnExpand() {
  const on = !!me?.settings.anExpand;
  keepAnHeight(true);
  $('#an-lines').classList.toggle('expanded', on);
  const b = $('#an-expand');
  b.setAttribute('aria-expanded', on);
  b.title = on ? 'Afficher une ligne par suite' : 'Afficher les lignes en entier';
}
$('#an-auto').addEventListener('click', () => game.toggleAuto());
$('#an-expand').addEventListener('click', () => {
  me.settings.anExpand = !me.settings.anExpand;
  save();
  applyAnExpand();
  const h = game.aHist?.[game.aIdx];
  if (game.state === 'analysis' && h && game.anLines) game.renderAnalysis(h.fen, game.anLines, game.anDepth);
});
$('#an-lines').addEventListener('click', (e) => {
  const b = e.target.closest('.an-line:not(.an-empty)');
  const mv = e.target.closest('.an-mv');
  if (b) game.playLine(b.dataset.i, mv ? mv.dataset.k : 0);
});
// Flèches : en bas du panneau sur ordi (alignées sur le bas de l'échiquier),
// sous l'échiquier sur téléphone. Jamais en sprint ni pendant une partie en ligne.
const narrow = matchMedia('(max-width: 900px)');
const placeNav = () => {
  const nav = $('#nav-moves');
  const home = narrow.matches ? $('.board-col') : $('#panel-main');
  if (nav.parentElement !== home) home.appendChild(nav);
  nav.hidden = $('#panel-train').hidden;
};
narrow.addEventListener('change', placeNav);
new MutationObserver(placeNav).observe($('#panel-train'), { attributes: true, attributeFilter: ['hidden'] });
new ResizeObserver(() => {
  $('.train').style.setProperty('--board-h', Math.round($('.board-row').getBoundingClientRect().height) + 'px');
  fitRecent();
}).observe($('.board-row'));
for (const el of ['.panel-main > .free-card', '.panel-main > .status-card', '#analysis']) fitObs.observe($(el));
placeNav();
$('#nav-moves').addEventListener('click', (e) => {
  const b = e.target.closest('[data-nav]');
  if (b) game.nav(b.dataset.nav);
});

document.addEventListener('keydown', (e) => {
  if (!me || (mode !== 'train' && !game.external) || $('#modal-root').children.length || e.target.matches('input, textarea')) return;
  if (e.key === 'Enter' || e.key === 'n') {
    if (game.state === 'done' || game.state === 'error' || game.state === 'analysis') { e.preventDefault(); game.next(); }
  } else if (e.key === 'h' || e.key === 'i') game.hint();
  else if (e.key === 'ArrowLeft') { e.preventDefault(); game.nav('prev'); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); game.nav('next'); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); game.nav('first'); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); game.nav('last'); }
});

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------

function start() {
  const current = data.profiles.find((p) => p.id === data.currentId);
  if (data.profiles.length === 1 && current) return openProfile(current.id);
  renderProfiles();
  show('profiles');
  if (data.profiles.length === 0) setTimeout(openNewProfile, 300);
}

start();
if (!me) pendingCode = codeFromHash();

// Pour déboguer : ajoute ?debug à l'adresse pour accéder à l'état depuis la console.
if (new URLSearchParams(location.search).has('debug')) window.__echecs = { game, sprint, board, source, online, get me() { return me; } };
