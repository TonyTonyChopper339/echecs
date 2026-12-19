// Échiquier interactif : clic ou glisser-déposer, coups légaux, animations.

const FILES = 'abcdefgh';
const PIECE_NAMES = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P' };

function pieceUrl(code) {
  return `img/pieces/${code}.svg`;
}

function dist(a, b) {
  return Math.hypot(a.charCodeAt(0) - b.charCodeAt(0), +a[1] - +b[1]);
}

export class Board {
  constructor(el, { onMove } = {}) {
    this.el = el;
    this.onMove = onMove;
    this.orientation = 'white';
    this.pieces = new Map(); // case -> { el, code }
    this.movable = null; // { color: 'w'|'b', dests: Map<from, to[]> }
    this.selected = null;
    this.lastMove = null;
    this.checkSq = null;
    this.hints = [];
    this.flashes = [];
    this.drag = null;
    this.hover = null;
    this.promo = null;

    el.classList.add('cb');
    el.innerHTML = `
      <div class="cb-squares">${'<i></i>'.repeat(64)}</div>
      <div class="cb-marks"></div>
      <div class="cb-pieces"></div>
      <div class="cb-coords"></div>
      <div class="cb-promo" hidden></div>`;
    this.marksEl = el.querySelector('.cb-marks');
    this.piecesEl = el.querySelector('.cb-pieces');
    this.coordsEl = el.querySelector('.cb-coords');
    this.promoEl = el.querySelector('.cb-promo');
    this._renderCoords();
    this._bind();
  }

  // --- Géométrie ---
  _xy(sq) {
    const f = sq.charCodeAt(0) - 97;
    const r = +sq[1] - 1;
    return this.orientation === 'white' ? [f, 7 - r] : [7 - f, r];
  }
  _sq(x, y) {
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    const f = this.orientation === 'white' ? x : 7 - x;
    const r = this.orientation === 'white' ? 7 - y : y;
    return FILES[f] + (r + 1);
  }
  _sqFromPoint(cx, cy) {
    const rect = this.el.getBoundingClientRect();
    const x = Math.floor(((cx - rect.left) / rect.width) * 8);
    const y = Math.floor(((cy - rect.top) / rect.height) * 8);
    return this._sq(x, y);
  }
  _translate(sq) {
    const [x, y] = this._xy(sq);
    return `translate(${x * 100}%, ${y * 100}%)`;
  }

  // --- Position ---
  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this.el.classList.toggle('flipped', color === 'black');
    for (const [sq, p] of this.pieces) this._place(p.el, sq, false);
    this._renderCoords();
    this._renderMarks();
  }

  // Accepte un objet Chess (chess.js) et met à jour les pièces avec animation.
  setPosition(chess, animate = true) {
    const next = new Map();
    const rows = chess.board();
    for (const row of rows) for (const c of row) if (c) next.set(c.square, c.color + PIECE_NAMES[c.type]);
    this._sync(next, animate);
    this.checkSq = null;
    if (chess.inCheck()) {
      const king = chess.turn() + 'K';
      for (const [sq, code] of next) if (code === king) this.checkSq = sq;
    }
    this._renderMarks();
  }

  _sync(next, animate) {
    const old = new Map(this.pieces);
    const keep = new Map();
    const missing = [];
    for (const [sq, code] of next) {
      const o = old.get(sq);
      if (o && o.code === code) {
        keep.set(sq, o);
        old.delete(sq);
      } else missing.push(sq);
    }
    const leftovers = [...old.entries()];
    for (const sq of missing) {
      const code = next.get(sq);
      let best = -1;
      let bd = Infinity;
      leftovers.forEach(([osq, o], i) => {
        if (o && o.code === code) {
          const d = dist(osq, sq);
          if (d < bd) { bd = d; best = i; }
        }
      });
      if (best >= 0) {
        const o = leftovers[best][1];
        leftovers[best] = [null, null];
        this._place(o.el, sq, animate);
        keep.set(sq, o);
      } else {
        keep.set(sq, { el: this._create(code, sq, animate), code });
      }
    }
    for (const [, o] of leftovers) {
      if (!o) continue;
      if (animate) {
        o.el.classList.add('fade');
        setTimeout(() => o.el.remove(), 220);
      } else o.el.remove();
    }
    this.pieces = keep;
  }

  _create(code, sq, animate) {
    const el = document.createElement('div');
    el.className = 'pc';
    el.style.backgroundImage = `url(${pieceUrl(code)})`;
    el.style.transform = this._translate(sq);
    if (animate) {
      el.classList.add('appear');
      setTimeout(() => el.classList.remove('appear'), 250);
    }
    this.piecesEl.appendChild(el);
    return el;
  }

  _place(el, sq, animate) {
    if (!animate) {
      el.classList.add('noanim');
      el.style.transform = this._translate(sq);
      void el.offsetWidth;
      el.classList.remove('noanim');
      return;
    }
    el.classList.add('moving');
    el.style.transform = this._translate(sq);
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('moving'), 260);
  }

  // --- Marques visuelles ---
  setLastMove(from, to) {
    this.lastMove = from ? [from, to] : null;
    this._renderMarks();
  }
  setMovable(color, dests) {
    this.movable = color ? { color, dests } : null;
    if (!this.movable) this.selected = null;
    this.el.classList.toggle('interactive', !!this.movable);
    this._renderMarks();
  }
  setHints(squares) {
    this.hints = squares || [];
    this._renderMarks();
  }
  flash(sq, kind) {
    const f = { sq, kind };
    this.flashes.push(f);
    this._renderMarks();
    setTimeout(() => {
      this.flashes = this.flashes.filter((x) => x !== f);
      this._renderMarks();
    }, 700);
  }

  _renderMarks() {
    const out = [];
    const add = (sq, cls) => {
      const [x, y] = this._xy(sq);
      out.push(`<i class="${cls}" style="transform:translate(${x * 100}%,${y * 100}%)"></i>`);
    };
    if (this.lastMove) for (const sq of this.lastMove) add(sq, 'last');
    if (this.checkSq) add(this.checkSq, 'check');
    for (const sq of this.hints) add(sq, 'hint');
    if (this.selected) {
      add(this.selected, 'selected');
      const dests = this.movable?.dests.get(this.selected) || [];
      for (const d of dests) add(d, this.pieces.has(d) ? 'dest capture' : 'dest');
    }
    if (this.hover && this.drag?.started) add(this.hover, 'hover');
    for (const f of this.flashes) add(f.sq, 'flash-' + f.kind);
    this.marksEl.innerHTML = out.join('');
  }

  _renderCoords() {
    const out = [];
    for (let i = 0; i < 8; i++) {
      const file = this.orientation === 'white' ? FILES[i] : FILES[7 - i];
      const rank = this.orientation === 'white' ? 8 - i : i + 1;
      out.push(`<span class="file ${i % 2 ? 'on-light' : 'on-dark'}" style="left:${i * 12.5}%">${file}</span>`);
      out.push(`<span class="rank ${i % 2 ? 'on-dark' : 'on-light'}" style="top:${i * 12.5}%">${rank}</span>`);
    }
    this.coordsEl.innerHTML = out.join('');
  }

  // --- Saisie ---
  _isDest(from, to) {
    return !!this.movable?.dests.get(from)?.includes(to);
  }
  _ownPiece(sq) {
    const p = this.pieces.get(sq);
    return p && this.movable && p.code[0] === this.movable.color;
  }

  _bind() {
    this.el.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', () => this._cancelDrag());
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _down(e) {
    if (this.promo) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!this.movable) return;
    const sq = this._sqFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    e.preventDefault();
    if (this.selected && this.selected !== sq && this._isDest(this.selected, sq)) {
      const from = this.selected;
      this.selected = null;
      this._tryMove(from, sq);
      return;
    }
    if (this._ownPiece(sq)) {
      const wasSelected = this.selected === sq;
      this.selected = sq;
      this.drag = { sq, el: this.pieces.get(sq).el, x: e.clientX, y: e.clientY, started: false, wasSelected };
    } else {
      this.selected = null;
    }
    this._renderMarks();
  }

  _move(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      d.started = true;
      d.el.classList.add('dragging');
    }
    e.preventDefault();
    const rect = this.el.getBoundingClientRect();
    const s = rect.width / 8;
    // Le centre de la pièce suit exactement le curseur ; l'agrandissement se
    // fait autour de la pièce elle-même (scale après translate).
    d.el.style.transform = `translate(${e.clientX - rect.left - s / 2}px, ${e.clientY - rect.top - s / 2}px) scale(1.12)`;
    const h = this._sqFromPoint(e.clientX, e.clientY);
    if (h !== this.hover) {
      this.hover = h;
      this._renderMarks();
    }
  }

  _up(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.hover = null;
    if (!d.started) {
      if (d.wasSelected) this.selected = null;
      this._renderMarks();
      return;
    }
    d.el.classList.remove('dragging');
    const to = this._sqFromPoint(e.clientX, e.clientY);
    if (to && to !== d.sq && this._isDest(d.sq, to)) {
      // La pièce lâchée reste où elle est posée, sans glisser depuis le départ.
      this._place(d.el, to, false);
      const captured = this.pieces.get(to);
      if (captured && captured.el !== d.el) {
        captured.el.remove();
      }
      const moved = this.pieces.get(d.sq);
      this.pieces.delete(d.sq);
      this.pieces.set(to, moved);
      this.selected = null;
      this._tryMove(d.sq, to);
    } else {
      this._place(d.el, d.sq, true);
      this._renderMarks();
    }
  }

  _cancelDrag() {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    this.hover = null;
    d.el.classList.remove('dragging');
    this._place(d.el, d.sq, true);
    this._renderMarks();
  }

  async _tryMove(from, to) {
    this._renderMarks();
    // Après un glisser-déposer, la pièce est déjà sur la case d'arrivée.
    const code = (this.pieces.get(from) || this.pieces.get(to))?.code || '';
    const isPawn = code[1] === 'P';
    const lastRank = to[1] === '8' || to[1] === '1';
    let promotion;
    if (isPawn && lastRank) {
      promotion = await this._askPromotion(to, this.movable.color);
      if (!promotion) {
        this.onMove?.(null);
        return;
      }
    }
    this.onMove?.(from, to, promotion);
  }

  _askPromotion(sq, color) {
    return new Promise((resolve) => {
      const [x] = this._xy(sq);
      const choices = ['q', 'n', 'r', 'b'];
      this.promoEl.innerHTML = choices
        .map((c, i) => `<button data-p="${c}" style="left:${x * 12.5}%;top:${i * 12.5}%;background-image:url(${pieceUrl(color + PIECE_NAMES[c])})" aria-label="${c}"></button>`)
        .join('');
      this.promoEl.hidden = false;
      this.promo = true;
      const done = (val) => {
        this.promoEl.hidden = true;
        this.promoEl.innerHTML = '';
        this.promo = null;
        this.promoEl.removeEventListener('pointerdown', handler);
        resolve(val);
      };
      const handler = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const b = e.target.closest('button');
        done(b ? b.dataset.p : null);
      };
      this.promoEl.addEventListener('pointerdown', handler);
    });
  }
}
