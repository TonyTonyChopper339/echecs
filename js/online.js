// Parties en ligne contre un ami (lien ou code) et duels de problèmes.
import { Chess } from './vendor/chess.js';
import * as net from './net.js';

export const TIME_CONTROLS = [
  { key: '1+0', base: 60, inc: 0, label: '1 min', group: 'Bullet' },
  { key: '2+1', base: 120, inc: 1, label: '2 | 1', group: 'Bullet' },
  { key: '3+0', base: 180, inc: 0, label: '3 min', group: 'Blitz' },
  { key: '3+2', base: 180, inc: 2, label: '3 | 2', group: 'Blitz' },
  { key: '5+0', base: 300, inc: 0, label: '5 min', group: 'Blitz' },
  { key: '10+0', base: 600, inc: 0, label: '10 min', group: 'Rapide' },
  { key: '15+10', base: 900, inc: 10, label: '15 | 10', group: 'Rapide' },
  { key: 'none', base: 0, inc: 0, label: 'Sans pendule', group: 'Sans pendule' },
];
export const BATTLE_SECONDS = 180;

const REASONS = {
  mat: 'par échec et mat',
  abandon: 'par abandon',
  temps: 'au temps',
  accord: 'par accord mutuel',
  pat: 'par pat',
  materiel: 'manque de matériel',
  repetition: 'par répétition',
  '50coups': 'règle des 50 coups',
};

const LAST_KEY = 'echecs.online.last';
const FR = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' };
const frSan = (san) => san.replace(/[NBRQK]/g, (p) => FR[p]);
// Dates du serveur : on garde 3 décimales et on force l'UTC si le fuseau manque.
const ts = (v) => {
  if (!v) return 0;
  let t = String(v).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(t)) t += 'Z';
  return Date.parse(t);
};
const tcOf = (g) => {
  if (!g.base_ms) return 'Sans pendule';
  const base = g.base_ms / 60000;
  const inc = g.inc_ms / 1000;
  return inc ? `${base} | ${inc}` : `${base} min`;
};

function fmtClock(ms) {
  ms = Math.max(0, ms);
  if (ms < 20000) return (Math.floor(ms / 100) / 10).toFixed(1);
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function createOnline(d) {
  const { $, esc, board, sfx, modal, confirmBox, toast, confetti, avatarHtml, ICON } = d;
  const me = () => d.getMe();
  const panel = () => $('#panel-online');

  const o = {
    view: 'lobby', // lobby | busy | waiting | game | battle | error
    id: null,
    g: null,
    seat: 0,
    unwatch: null,
    chess: null,
    moves: [],
    pending: null,
    frozen: null,
    timer: 0,
    flagAt: 0,
    puzzles: null,
    battleStarted: false,
    reported: '',
    busyMsg: '',
    lastGame: null,

    // ------------------------------------------------------------------ cycle de vie
    show() {
      this.hidden = false;
      if (this.view === 'battle') {
        d.setActive(d.sprint.running ? d.sprint : this);
        return this.render();
      }
      d.setActive(this);
      if (this.view === 'game') {
        if (this.g?.rematch_id && this.seat) return this.open(this.g.rematch_id);
        this.syncBoard(false);
        return this.renderGame(true);
      }
      if (this.view === 'waiting') {
        this.render();
        return this.waitingBoard();
      }
      if (this.view === 'lobby') this.renderLobby();
      else this.render();
    },

    hide() {
      this.hidden = true;
      // Quitter l'onglet pendant un duel compte comme la fin de son duel.
      if (this.view === 'battle' && d.sprint.running && d.sprint.battle) {
        d.sprint.stop();
        this.report(true);
      }
    },

    close() {
      this.unwatch?.();
      this.unwatch = null;
      clearInterval(this.timer);
      this.id = null;
      this.g = null;
      this.seat = 0;
      this.moves = [];
      this.chess = null;
      this.pending = null;
      this.frozen = null;
      this.puzzles = null;
      this.battleStarted = false;
      this.reported = '';
      this.countN = 0;
    },

    toLobby() {
      if (d.sprint.battle) d.sprint.stop();
      this.close();
      this.view = 'lobby';
      d.setActive(this);
      board.setMovable(null);
      board.setPremovable(null);
      board.setOrientation('white');
      board.setPosition(new Chess(), false);
      board.setLastMove(null);
      d.overlay(null);
      this.renderLobby();
    },

    busy(msg) {
      this.view = 'busy';
      this.busyMsg = msg;
      this.render();
    },

    // ------------------------------------------------------------------ création / arrivée
    async create(kind) {
      const p = me();
      const s = p.settings;
      try {
        let body;
        if (kind === 'battle') {
          this.busy('Préparation des problèmes…');
          const seq = await d.source.sprintSequence(p, 80);
          body = { p_kind: 'battle', p_duration: BATTLE_SECONDS, p_puzzles: compact(seq) };
        } else {
          this.busy('Création de la partie…');
          const tc = TIME_CONTROLS.find((t) => t.key === s.onlineTc) || TIME_CONTROLS[4];
          body = { p_kind: 'game', p_color: s.onlineColor, p_base_ms: tc.base * 1000, p_inc_ms: tc.inc * 1000 };
        }
        const g = await net.call('create_game', { ...body, p_secret: p.online.secret, p_name: p.name, p_avatar: p.avatar });
        this.enter(g);
      } catch (e) {
        this.fail(e);
      }
    },

    async open(code) {
      const p = me();
      code = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) return toast('Le code fait 6 caractères.', 'bad');
      if (code === this.id) return this.show();
      this.close();
      this.busy('Connexion à la partie…');
      try {
        let g = await net.call('get_game', { p_id: code, p_secret: p.online.secret });
        if (g.status === 'waiting' && g.seat === 0) {
          const what = g.kind === 'battle' ? 'au duel de problèmes' : `à la partie (${tcOf(g)})`;
          const ok = await confirmBox(`${g.p1_name} t’invite`, `Rejoindre ${what} ?`, 'Rejoindre');
          if (!ok) return this.toLobby();
          g = await net.call('join_game', { p_id: code, p_secret: p.online.secret, p_name: p.name, p_avatar: p.avatar });
        }
        this.enter(g);
      } catch (e) {
        this.fail(e);
      }
    },

    fail(e) {
      this.close();
      this.view = 'error';
      this.error = e?.message || 'Erreur inconnue';
      this.render();
    },

    enter(g) {
      this.close();
      this.id = g.id;
      this.seat = g.seat;
      this.g = null;
      try { localStorage.setItem(LAST_KEY, JSON.stringify({ id: g.id, kind: g.kind })); } catch { /* stockage plein */ }
      if (location.hash !== `#p=${g.id}`) history.replaceState(null, '', `#p=${g.id}`);
      this.unwatch = net.watch(g.id, (row) => this.update(row), () => this.refresh());
      this.timer = setInterval(() => this.tick(), 100);
      this.update(g, true);
    },

    async refresh() {
      if (!this.id) return;
      try {
        const g = await net.call('get_game', { p_id: this.id, p_secret: me().online.secret });
        this.update(g, true);
      } catch { /* on réessaiera */ }
    },

    async action(name, extra = {}) {
      try {
        const g = await net.call('game_action', { p_id: this.id, p_secret: me().online.secret, p_action: name, ...extra });
        this.update(g, true);
      } catch (e) {
        toast(esc(e.message), 'bad');
      }
    },

    // ------------------------------------------------------------------ état reçu du serveur
    update(row, force = false) {
      if (!row || row.id !== this.id) return;
      const prev = this.g;
      if (prev && ts(row.updated_at) < ts(prev.updated_at)) return; // état plus ancien que celui qu'on a
      this.g = { ...prev, ...row };
      if (typeof row.seat === 'number') this.seat = row.seat;
      const g = this.g;
      if (this.hidden) {
        // Onglet « En ligne » pas affiché : on garde l'état, on prévient juste.
        if (g.kind === 'game' && prev && (g.moves?.length || 0) > (prev.moves?.length || 0) && g.status === 'playing'
            && this.seat && (g.moves.length % 2 === 0 ? 'w' : 'b') === this.myColor()) {
          toast('Ton adversaire a joué : à toi !');
        }
        return;
      }
      if (g.rematch_id && g.rematch_id !== prev?.rematch_id && this.seat) {
        sfx.play('good');
        return this.open(g.rematch_id);
      }
      if (g.kind === 'battle') return this.updateBattle(prev);
      const was = this.view;
      this.view = g.status === 'waiting' ? 'waiting' : 'game';
      if (was !== this.view) this.render();
      if (this.view === 'game') {
        if (!prev || prev.status === 'waiting') {
          if (prev?.status === 'waiting') sfx.play('level');
          this.syncBoard(false);
        } else this.syncBoard(true);
        this.renderGame();
        if (prev && prev.status === 'playing' && g.status === 'over') this.ended();
      } else if (this.view === 'waiting') {
        this.waitingBoard();
      }
    },

    // ------------------------------------------------------------------ partie
    myColor() {
      if (!this.g) return 'w';
      if (this.seat === 2) return this.g.p1_color === 'w' ? 'b' : 'w';
      return this.g.p1_color;
    },

    waitingBoard() {
      board.setMovable(null);
      board.setPremovable(null);
      board.setOrientation(this.myColor() === 'w' ? 'white' : 'black');
      board.setPosition(new Chess(), false);
      board.setLastMove(null);
      board.clearShapes();
      d.overlay(null);
    },

    syncBoard(animate) {
      const g = this.g;
      if (!g || g.kind !== 'game') return;
      const server = g.moves || [];
      const local = this.moves;
      // Notre coup est parti mais le serveur ne l'a pas encore renvoyé.
      if (this.pending && server.length === local.length - 1 && server.every((u, i) => u === local[i])) {
        this.enable();
        return;
      }
      const isPrefix = local.length <= server.length && local.every((u, i) => u === server[i]);
      let last = null;
      if (!this.chess || !isPrefix) {
        this.chess = new Chess();
        this.moves = [];
        animate = false;
      }
      for (let i = this.moves.length; i < server.length; i++) {
        try {
          const u = server[i];
          last = this.chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), ...(u[4] ? { promotion: u[4] } : {}) });
          this.moves.push(u);
        } catch {
          break;
        }
      }
      if (this.pending && server.length >= local.length) this.pending = null;
      this.frozen = null;
      board.setOrientation((this.seat ? this.myColor() : g.p1_color) === 'w' ? 'white' : 'black');
      board.setPosition(this.chess, animate);
      const lm = this.chess.history({ verbose: true }).at(-1);
      board.setLastMove(lm?.from, lm?.to);
      if (last && animate) sfx.play(last.captured ? 'capture' : 'move');
      d.overlay(null);
      this.enable();
    },

    enable() {
      const g = this.g;
      const color = this.myColor();
      if (!this.seat || g.status !== 'playing') {
        board.setMovable(null);
        board.setPremovable(null);
        return;
      }
      if (this.chess.turn() === color && !this.pending) {
        const dests = new Map();
        for (const m of this.chess.moves({ verbose: true })) {
          if (!dests.has(m.from)) dests.set(m.from, []);
          if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
        }
        board.setMovable(color, dests);
        // Le prémove éventuel part tout de suite ; sinon on arrête d'en accepter.
        if (!board.playPremove()) board.setPremovable(null);
      } else {
        board.setMovable(null);
        board.setPremovable(color);
      }
    },

    async userMove(from, to, promotion) {
      const g = this.g;
      if (!g || g.kind !== 'game' || g.status !== 'playing' || !this.seat || !from || this.pending) {
        if (this.chess) board.setPosition(this.chess, false);
        return;
      }
      const color = this.myColor();
      let mv;
      try {
        if (this.chess.turn() !== color) throw new Error();
        mv = this.chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      } catch {
        board.setPosition(this.chess, false);
        return;
      }
      const uci = from + to + (mv.promotion || '');
      const ply = this.moves.length;
      this.moves.push(uci);
      this.pending = uci;
      // On fige sa pendule pendant l'envoi.
      this.frozen = { color, ms: this.clockOf(color) };
      board.setPosition(this.chess);
      board.setLastMove(from, to);
      sfx.play(mv.captured ? 'capture' : 'move');
      board.setMovable(null);
      board.setPremovable(color);
      let result = null;
      let reason = null;
      const c = this.chess;
      if (c.isCheckmate()) { result = color === 'w' ? '1-0' : '0-1'; reason = 'mat'; }
      else if (c.isStalemate()) { result = '1/2-1/2'; reason = 'pat'; }
      else if (c.isInsufficientMaterial()) { result = '1/2-1/2'; reason = 'materiel'; }
      else if (c.isThreefoldRepetition()) { result = '1/2-1/2'; reason = 'repetition'; }
      else if (c.isDraw()) { result = '1/2-1/2'; reason = '50coups'; }
      this.renderGame();
      try {
        const res = await net.call('play_move', {
          p_id: this.id, p_secret: me().online.secret, p_ply: ply, p_uci: uci, p_result: result, p_reason: reason,
        });
        if (res.id !== this.id) return;
        if (!res.ok) {
          // Coup refusé (temps écoulé, ou état différent) : on repart de l'état du serveur.
          this.pending = null;
          this.chess = null;
          this.update(res, true);
          if (res.status === 'over') return;
          return toast('Coup non pris en compte, la partie a été resynchronisée.', 'bad');
        }
        this.update(res, true);
      } catch (e) {
        this.pending = null;
        this.chess = null;
        toast(esc(e.message), 'bad');
        this.refresh();
      }
    },

    clockOf(color) {
      const g = this.g;
      if (!g?.base_ms) return null;
      const base = color === 'w' ? g.w_ms : g.b_ms;
      if (this.frozen?.color === color) return this.frozen.ms;
      const ply = (g.moves || []).length;
      const turn = ply % 2 === 0 ? 'w' : 'b';
      if (g.status === 'playing' && ply >= 2 && turn === color && !(this.pending && this.frozen)) {
        return base - (net.serverNow() - ts(g.turn_started));
      }
      return base;
    },

    tick() {
      if (this.view === 'game') {
        const g = this.g;
        if (!g?.base_ms) return;
        for (const color of ['w', 'b']) {
          const el = $(`#clk-${color}`);
          if (!el) continue;
          const ms = this.clockOf(color);
          el.textContent = fmtClock(ms);
          el.classList.toggle('low', ms < 20000);
        }
        // Temps écoulé : on demande au serveur de constater la fin de la partie.
        const ply = (g.moves || []).length;
        const turn = ply % 2 === 0 ? 'w' : 'b';
        if (g.status === 'playing' && ply >= 2 && this.clockOf(turn) <= 0 && Date.now() - this.flagAt > 1000) {
          this.flagAt = Date.now();
          this.refresh();
        }
      } else if (this.view === 'battle') {
        this.battleTick();
      }
    },

    ended() {
      const g = this.g;
      board.setMovable(null);
      board.setPremovable(null);
      if (!this.seat) return sfx.play('win');
      const mine = this.myColor();
      const won = (g.result === '1-0' && mine === 'w') || (g.result === '0-1' && mine === 'b');
      const lost = (g.result === '1-0' && mine === 'b') || (g.result === '0-1' && mine === 'w');
      if (won) {
        if (!d.cheerWin?.()) sfx.play('level');
        confetti();
      } else if (lost) {
        if (!d.cheerFail?.()) sfx.play('bad');
      } else sfx.play('win');
      d.onGameEnd?.({ won, lost, reason: g.reason });
    },

    resultText() {
      const g = this.g;
      if (g.reason === 'annulée') return { title: 'Partie annulée', sub: '', cls: '' };
      const sub = REASONS[g.reason] || '';
      if (g.result === '1/2-1/2') return { title: 'Nulle', sub, cls: 'draw' };
      const winner = g.result === '1-0' ? 'w' : 'b';
      if (!this.seat) {
        const name = winner === g.p1_color ? g.p1_name : g.p2_name;
        return { title: `${esc(name)} gagne`, sub, cls: '' };
      }
      return winner === this.myColor() ? { title: 'Victoire !', sub, cls: 'win' } : { title: 'Défaite', sub, cls: 'loss' };
    },

    analyse() {
      const c = new Chess();
      const hist = [{ fen: c.fen(), last: null }];
      for (const u of this.moves) {
        try {
          const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), ...(u[4] ? { promotion: u[4] } : {}) });
          hist.push({ fen: c.fen(), last: [mv.from, mv.to] });
        } catch {
          break;
        }
      }
      d.analyse(hist, this.seat ? this.myColor() : this.g.p1_color);
    },

    // ------------------------------------------------------------------ duel
    async updateBattle(prev) {
      const g = this.g;
      if (g.status === 'waiting') {
        if (this.view !== 'waiting') {
          this.view = 'waiting';
          this.render();
          this.waitingBoard();
        }
        return;
      }
      this.view = 'battle';
      d.setActive(d.sprint);
      if (!this.puzzles) {
        if (this.loadingPuzzles) return;
        this.loadingPuzzles = true;
        try {
          this.puzzles = await net.puzzlesOf(this.id);
        } catch (e) {
          this.loadingPuzzles = false;
          return this.fail(e);
        }
        this.loadingPuzzles = false;
        if (g.id !== this.id) return;
      }
      if (g.status === 'playing' && this.seat && !this.battleStarted) {
        const myDone = this.seat === 1 ? g.p1_done : g.p2_done;
        if (myDone) {
          this.battleStarted = true;
        } else {
          this.battleStarted = true;
          const startLocal = performance.now() + (ts(g.start_at) - net.serverNow());
          d.sprint.startBattle(this.puzzles, startLocal, g.duration, this.battleHooks());
        }
      }
      if (g.status === 'over') {
        if (d.sprint.battle && d.sprint.running) d.sprint.finish();
        if (prev?.status !== 'over') this.battleEnded();
      }
      if (!d.sprint.running || g.status === 'over' || !this.seat) this.render();
      else this.battleHud();
    },

    battleHooks() {
      return {
        render: () => this.render(),
        hud: () => this.battleHud(),
        report: () => this.report(false),
        end: () => this.report(true),
      };
    },

    async report(done) {
      const s = d.sprint;
      const key = `${s.score}/${s.errors}/${done}`;
      if (!this.id || key === this.reported) return;
      this.reported = key;
      try {
        const g = await net.call('battle_progress', {
          p_id: this.id, p_secret: me().online.secret, p_score: s.score, p_errors: s.errors, p_done: !!done,
        });
        this.update(g, true);
      } catch { /* l'état arrivera par le temps réel */ }
      if (done) this.render();
    },

    battleTick() {
      const g = this.g;
      if (!g || g.status !== 'playing' || !g.start_at) return;
      const left = ts(g.start_at) - net.serverNow();
      if (left > 0 && this.seat) {
        const n = Math.ceil(left / 1000);
        if (n !== this.countN) {
          this.countN = n;
          d.overlay(`<div class="countdown">${n}</div>`);
          if (n <= 3) sfx.play('move');
        }
      } else if (this.countN) {
        this.countN = 0;
        d.overlay(null);
      }
      // Après la fin du temps, on demande le résultat au serveur.
      if (net.serverNow() > ts(g.start_at) + (g.duration + 3.5) * 1000 && Date.now() - this.flagAt > 1500) {
        this.flagAt = Date.now();
        this.refresh();
      }
    },

    battleEnded() {
      const g = this.g;
      if (!this.seat) return;
      if (g.winner === this.seat) {
        if (!d.cheerWin?.()) sfx.play('level');
        confetti();
      } else if (g.winner && g.winner !== 0) {
        if (!d.cheerFail?.()) sfx.play('bad');
      } else sfx.play('win');
      d.onBattleEnd?.({ won: g.winner === this.seat, lost: g.winner === 3 - this.seat });
    },

    async rematch() {
      const g = this.g;
      let extra = {};
      if (g.kind === 'battle') {
        try {
          const seq = await d.source.sprintSequence(me(), 80);
          extra = { p_puzzles: compact(seq) };
        } catch (e) {
          return toast(esc(e.message), 'bad');
        }
      }
      this.action('rematch', extra);
    },

    // ------------------------------------------------------------------ affichage
    link() {
      return `${location.origin}${location.pathname}#p=${this.id}`;
    },

    renderLobby() {
      const p = me();
      const s = p.settings;
      const groups = [...new Set(TIME_CONTROLS.map((t) => t.group))];
      let last = null;
      try { last = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch { /* rien */ }
      panel().innerHTML = `
        <div class="card online-card" id="on-resume" hidden></div>
        <div class="card online-card">
          <div class="sprint-title">
            <span class="bolt on-ico">${SWORDS}</span>
            <h2>Partie contre un ami</h2>
          </div>
          <p class="muted">Crée une partie et envoie le lien à ton adversaire.</p>
          <div class="tc-groups">
            ${groups.map((gr) => `<div class="tc-group"><small>${gr}</small><div class="tc-row">${TIME_CONTROLS.filter((t) => t.group === gr)
              .map((t) => `<button class="tc ${t.key === s.onlineTc ? 'on' : ''}" data-tc="${t.key}">${t.label}</button>`).join('')}</div></div>`).join('')}
          </div>
          <div class="seg color-seg" id="on-color">
            ${[['w', 'Blancs'], ['r', 'Hasard'], ['b', 'Noirs']].map(([k, l]) => `<button data-color="${k}" class="${k === s.onlineColor ? 'on' : ''}"><span class="cdot ${k}"></span>${l}</button>`).join('')}
          </div>
          <button class="btn primary big" id="on-new-game">Créer la partie</button>
        </div>
        <div class="card online-card">
          <div class="sprint-title">
            <span class="bolt"><svg viewBox="0 0 24 24" class="ico"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg></span>
            <h2>Duel de problèmes</h2>
          </div>
          <p class="muted">Vous recevez les mêmes problèmes, du plus facile au plus dur. ${BATTLE_SECONDS / 60} minutes : celui qui en résout le plus gagne. 3 erreurs et tu es éliminé.</p>
          <button class="btn primary big" id="on-new-battle">Créer le duel</button>
        </div>
        <div class="card online-card">
          <h3 class="on-h3">Rejoindre avec un code</h3>
          <form class="join-row" id="on-join">
            <input id="on-code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" aria-label="Code de la partie">
            <button class="btn" type="submit">Rejoindre</button>
          </form>
        </div>`;
      if (last?.id) this.checkResume(last);
    },

    async checkResume(last) {
      try {
        const g = await net.call('get_game', { p_id: last.id, p_secret: me().online.secret });
        if (this.view !== 'lobby' || !g.seat || g.status === 'over') return;
        const el = $('#on-resume');
        if (!el) return;
        const opp = g.seat === 1 ? g.p2_name : g.p1_name;
        el.innerHTML = `<div class="resume-row">
            <div><b>${g.kind === 'battle' ? 'Duel' : 'Partie'} en cours</b><br><span class="muted">${g.status === 'waiting' ? 'En attente d’un adversaire' : `contre ${esc(opp || '…')}`} · ${esc(g.id)}</span></div>
            <button class="btn primary" data-open="${esc(g.id)}">Reprendre</button>
          </div>`;
        el.hidden = false;
      } catch { /* partie supprimée */ }
    },

    render() {
      const el = panel();
      if (this.view === 'lobby') return this.renderLobby();
      if (this.view === 'busy') {
        el.innerHTML = `<div class="card online-card center"><div class="spinner"></div><p class="muted">${esc(this.busyMsg)}</p></div>`;
        return;
      }
      if (this.view === 'error') {
        el.innerHTML = `<div class="card online-card">
            <h3 class="on-h3">Impossible de rejoindre</h3>
            <p class="muted">${esc(this.error)}</p>
            <button class="btn primary" data-act="lobby">Retour</button>
          </div>`;
        return;
      }
      const g = this.g;
      if (this.view === 'waiting') {
        const battle = g.kind === 'battle';
        const color = this.myColor();
        el.innerHTML = `<div class="card online-card wait-card">
            <p class="muted center">${battle ? `Duel de problèmes · ${g.duration / 60} min` : `Partie ${esc(tcOf(g))} · tu as les ${color === 'w' ? 'Blancs' : 'Noirs'}`}</p>
            <p class="center">Envoie ce lien ou ce code à ton adversaire :</p>
            <div class="code-big">${esc(g.id)}</div>
            <div class="link-row">
              <input readonly value="${esc(this.link())}" id="on-link" aria-label="Lien de la partie">
              <button class="btn" data-act="copy">Copier</button>
            </div>
            ${navigator.share ? '<button class="btn primary" data-act="share">Partager le lien</button>' : ''}
            <div class="waiting-dots"><span></span><span></span><span></span></div>
            <p class="muted center small">En attente de ton adversaire…</p>
            <button class="btn ghost small" data-act="cancel">Annuler</button>
          </div>`;
        return;
      }
      if (this.view === 'game') return this.renderGame(true);
      if (this.view === 'battle') return this.renderBattle();
    },

    playerRow(seat, color, top) {
      const g = this.g;
      const name = seat === 1 ? g.p1_name : g.p2_name;
      const avatar = seat === 1 ? g.p1_avatar : g.p2_avatar;
      const ply = (g.moves || []).length;
      const turn = ply % 2 === 0 ? 'w' : 'b';
      const running = g.status === 'playing' && turn === color;
      return `<div class="pl-row ${top ? 'top' : 'bottom'}">
          ${avatarHtml(avatar || '♟', 'sm')}
          <span class="pl-name">${esc(name || '…')}${seat === this.seat ? ' <small>(toi)</small>' : ''}</span>
          <span class="cdot ${color}" title="${color === 'w' ? 'Blancs' : 'Noirs'}"></span>
          ${g.base_ms ? `<span class="clock ${running ? 'run' : ''}" id="clk-${color}">${fmtClock(this.clockOf(color))}</span>` : ''}
        </div>`;
    },

    movesHtml() {
      const c = new Chess();
      let html = '';
      this.moves.forEach((u, i) => {
        let san = u;
        try { san = frSan(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), ...(u[4] ? { promotion: u[4] } : {}) }).san); } catch { /* coup illisible */ }
        if (i % 2 === 0) html += `<span class="mv-no">${i / 2 + 1}.</span>`;
        html += `<span class="mv ${i === this.moves.length - 1 ? 'last' : ''}">${esc(san)}</span>`;
      });
      return html || '<span class="muted small">Les Blancs commencent.</span>';
    },

    renderGame(full = false) {
      const g = this.g;
      if (!g || this.view !== 'game') return;
      const el = panel();
      const mine = this.seat ? this.myColor() : g.p1_color;
      const mySeat = this.seat || 1;
      const oppSeat = 3 - mySeat;
      const oppColor = mine === 'w' ? 'b' : 'w';
      if (full || !$('#on-play')) {
        el.innerHTML = `<div class="card play-card" id="on-play">
            <div id="on-top"></div>
            <div class="moves-list" id="on-moves"></div>
            <div id="on-state"></div>
            <div id="on-bottom"></div>
          </div>`;
      }
      $('#on-top').innerHTML = this.playerRow(oppSeat, oppColor, true);
      $('#on-bottom').innerHTML = this.playerRow(mySeat, mine, false);
      const ml = $('#on-moves');
      ml.innerHTML = this.movesHtml();
      ml.scrollTop = ml.scrollHeight;
      const ply = (g.moves || []).length;
      let state = '';
      if (g.status === 'over') {
        const r = this.resultText();
        const myReq = g.rematch_req === this.seat;
        const theirReq = g.rematch_req && g.rematch_req !== this.seat;
        state = `<div class="result-box ${r.cls}"><b>${r.title}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ''}</div>
          <div class="actions">
            ${this.seat && g.p2_name && g.reason !== 'annulée' ? `<button class="btn ${theirReq ? 'primary pulse' : ''}" data-act="rematch" ${myReq ? 'disabled' : ''}>${myReq ? 'Revanche proposée…' : theirReq ? 'Accepter la revanche' : 'Revanche'}</button>` : ''}
            ${ply ? '<button class="btn" data-act="analyse">Analyser</button>' : ''}
          </div>
          <button class="btn ghost small" data-act="lobby">Nouvelle partie</button>`;
      } else if (!this.seat) {
        state = '<p class="muted center small">Tu regardes cette partie.</p><button class="btn ghost small" data-act="lobby">Retour</button>';
      } else {
        const turn = this.chess?.turn();
        const offerIn = g.draw_offer && g.draw_offer !== mine;
        const offerOut = g.draw_offer === mine;
        state = `
          ${offerIn ? `<div class="offer-box"><span>${esc(g[`p${oppSeat}_name`])} propose la nulle</span>
              <div><button class="btn small primary" data-act="draw">Accepter</button><button class="btn small" data-act="decline">Refuser</button></div></div>` : ''}
          <div class="turn-line ${turn === mine ? 'mine' : ''}">${turn === mine ? 'À toi de jouer' : 'Au tour de ton adversaire'}${this.chess?.inCheck() ? ' · échec !' : ''}</div>
          <div class="actions">
            ${ply < 2 ? '<button class="btn" data-act="abort">Annuler la partie</button>'
              : `<button class="btn" data-act="draw" ${offerOut ? 'disabled' : ''}>${offerOut ? 'Nulle proposée…' : '½ Nulle'}</button>
                 <button class="btn" data-act="resign">${FLAG} Abandonner</button>`}
          </div>`;
      }
      $('#on-state').innerHTML = state;
    },

    renderBattle() {
      const g = this.g;
      const el = panel();
      const s = d.sprint;
      const mySeat = this.seat || 1;
      const oppSeat = 3 - mySeat;
      if (g.status === 'over' || !this.seat || (!s.running && s.state !== 'countdown')) {
        // Résultat (ou attente de l'adversaire après avoir fini).
        const myScore = g[`p${mySeat}_score`];
        const oppScore = g[`p${oppSeat}_score`];
        let title = 'En attente de ton adversaire…';
        let cls = '';
        if (g.status === 'over') {
          if (g.winner === 0) { title = 'Égalité'; cls = 'draw'; }
          else if (!this.seat) title = `${esc(g[`p${g.winner}_name`])} gagne`;
          else if (g.winner === this.seat) { title = 'Victoire !'; cls = 'win'; }
          else { title = 'Défaite'; cls = 'loss'; }
        }
        const myReq = g.rematch_req === this.seat;
        const theirReq = g.rematch_req && g.rematch_req !== this.seat;
        el.innerHTML = `<div class="card online-card battle-end">
            <div class="result-box ${cls}"><b>${title}</b>${g.reason === 'abandon' ? '<span>par abandon</span>' : ''}</div>
            <div class="vs big">
              <div>${avatarHtml(g[`p${mySeat}_avatar`] || '♟')}<b>${myScore}</b><small>${esc(g[`p${mySeat}_name`] || '')}${this.seat ? ' (toi)' : ''}</small>${this.livesHtml(mySeat)}</div>
              <span class="vs-sep">vs</span>
              <div>${avatarHtml(g[`p${oppSeat}_avatar`] || '♟')}<b>${oppScore}</b><small>${esc(g[`p${oppSeat}_name`] || '…')}</small>${this.livesHtml(oppSeat)}</div>
            </div>
            ${this.seat && s.battle && s.results.length ? `<div class="recent">${s.chips()}</div>` : ''}
            ${g.status === 'over' ? `<div class="actions">
                ${this.seat ? `<button class="btn ${theirReq ? 'primary pulse' : ''}" data-act="rematch" ${myReq ? 'disabled' : ''}>${myReq ? 'Revanche proposée…' : theirReq ? 'Accepter la revanche' : 'Revanche'}</button>` : ''}
                <button class="btn" data-act="lobby">Retour</button>
              </div>` : '<div class="waiting-dots"><span></span><span></span><span></span></div>'}
          </div>`;
        return;
      }
      el.innerHTML = `<div class="card hud battle-hud">
          <div class="hud-top">
            <div id="sp-timer" class="timer">${fmtClock(g.duration * 1000).replace(/\.\d$/, '')}</div>
            <span id="sp-bump" class="bump"></span>
          </div>
          <div class="vs">
            <div class="vs-me">${avatarHtml(me().avatar, 'sm')}<b id="sp-score">${s.score}</b><small>toi</small><div class="lives-row small" id="sp-lives">${s.hearts()}</div></div>
            <span class="vs-sep">vs</span>
            <div class="vs-opp">${avatarHtml(g[`p${oppSeat}_avatar`] || '♟', 'sm')}<b id="bt-opp">${g[`p${oppSeat}_score`]}</b><small>${esc(g[`p${oppSeat}_name`] || '')}</small><div class="lives-row small" id="bt-opp-lives">${this.livesHtml(oppSeat)}</div></div>
          </div>
          <span id="sp-combo" hidden>0</span>
          <div class="turn" id="sp-turn"><span class="turn-dot"></span><span></span></div>
          <div class="recent" id="sp-results">${s.chips()}</div>
          <button class="btn ghost small" data-act="resign-battle">Abandonner</button>
        </div>`;
      s.renderTurn();
    },

    livesHtml(seat) {
      const g = this.g;
      const err = g[`p${seat}_errors`] || 0;
      const done = g[`p${seat}_done`];
      const hearts = Array.from({ length: 3 }, (_, i) => `<span class="heart ${i < 3 - err ? '' : 'lost'}">♥</span>`).join('');
      return `<div class="lives-row small">${hearts}</div>${done && g.status !== 'over' ? '<small class="out">a fini</small>' : ''}`;
    },

    battleHud() {
      const g = this.g;
      if (!g || this.view !== 'battle') return;
      const oppSeat = 3 - (this.seat || 1);
      const sc = $('#bt-opp');
      if (!sc) return this.render();
      if (sc.textContent !== String(g[`p${oppSeat}_score`])) {
        sc.textContent = g[`p${oppSeat}_score`];
        sc.classList.remove('pop');
        void sc.offsetWidth;
        sc.classList.add('pop');
      }
      $('#bt-opp-lives').innerHTML = this.livesHtml(oppSeat);
    },

    async onClick(e) {
      const t = e.target.closest('button');
      if (!t) return;
      const p = me();
      if (t.dataset.tc) {
        p.settings.onlineTc = t.dataset.tc;
        d.save();
        panel().querySelectorAll('.tc').forEach((b) => b.classList.toggle('on', b === t));
      } else if (t.dataset.color) {
        p.settings.onlineColor = t.dataset.color;
        d.save();
        panel().querySelectorAll('#on-color button').forEach((b) => b.classList.toggle('on', b === t));
      } else if (t.dataset.open) {
        this.open(t.dataset.open);
      } else if (t.id === 'on-new-game') this.create('game');
      else if (t.id === 'on-new-battle') this.create('battle');
      else {
        const a = t.dataset.act;
        if (a === 'copy') {
          try {
            await navigator.clipboard.writeText(this.link());
            toast('Lien copié !');
          } catch {
            $('#on-link')?.select();
          }
        } else if (a === 'share') {
          navigator.share?.({ title: 'Partie d’échecs', text: `Viens jouer contre moi ! Code : ${this.id}`, url: this.link() }).catch(() => {});
        } else if (a === 'cancel') {
          await this.action('abort');
          try { localStorage.removeItem(LAST_KEY); } catch { /* rien */ }
          this.toLobby();
        } else if (a === 'abort') this.action('abort');
        else if (a === 'draw') this.action('draw');
        else if (a === 'decline') this.action('decline');
        else if (a === 'resign') {
          if (await confirmBox('Abandonner ?', 'Ton adversaire gagnera la partie.', 'Abandonner', true)) this.action('resign');
        } else if (a === 'resign-battle') {
          if (await confirmBox('Abandonner le duel ?', 'Ton adversaire gagnera le duel.', 'Abandonner', true)) {
            d.sprint.stop();
            this.action('resign');
          }
        } else if (a === 'rematch') this.rematch();
        else if (a === 'analyse') this.analyse();
        else if (a === 'lobby') {
          history.replaceState(null, '', location.pathname + location.search);
          this.toLobby();
        }
      }
    },
  };

  panel().addEventListener('click', (e) => o.onClick(e));
  panel().addEventListener('submit', (e) => {
    e.preventDefault();
    o.open($('#on-code')?.value);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && o.id) o.refresh();
  });
  return o;
}

// Problèmes envoyés au serveur pour un duel (juste ce qu'il faut pour les jouer).
function compact(seq) {
  return seq.map((p) => (p.fen
    ? { id: p.id, fen: p.fen, setup: p.setup, solution: p.solution, rating: p.rating, themes: p.themes || [] }
    : { id: p.id, pgn: p.pgn, solution: p.solution, rating: p.rating, themes: p.themes || [] }));
}

const SWORDS = '<svg viewBox="0 0 24 24" class="ico"><path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2"/></svg>';
const FLAG = '<svg viewBox="0 0 24 24" class="ico small"><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></svg>';
