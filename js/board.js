// Échiquier interactif : clic ou glisser-déposer, coups légaux, animations,
// prémoves (coup joué d'avance pendant le tour adverse) et flèches au clic droit.

const FILES = 'abcdefgh';
const PIECE_NAMES = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P' };

let pieceSet = 'cburnett';
function pieceUrl(code) {
  return pieceSet === 'cburnett' ? `img/pieces/${code}.svg` : `img/sets/${pieceSet}-${code}.svg`;
}

// Flèches et cases surlignées au clic droit, façon Chess.com.
// Sans touche : flèche orange / case rouge. Maj : vert. Ctrl (ou Cmd) : rouge. Alt : bleu.
const ARROW_COLORS = { main: '#ffaa00', green: '#9fcf3f', red: '#f2543d', blue: '#48c1f9', engine: '#2f7de1' };
const SQUARE_COLORS = {
  main: 'rgba(235, 97, 80, .8)',
  green: 'rgba(172, 206, 89, .8)',
  red: 'rgba(235, 97, 80, .8)',
  blue: 'rgba(82, 176, 220, .8)',
};
// Dimensions en centièmes de case.
const SHAFT = 22; // épaisseur du trait
const HEAD_W = 50; // largeur de la pointe
const HEAD_L = 42; // longueur de la pointe
const TAIL_OFFSET = 18; // la flèche part un peu après le centre de la case de départ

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
    this.premovable = null; // { color } : on peut préparer un coup pendant le tour adverse
    this.premove = null; // [from, to]
    this.shapes = []; // flèches et cercles : { from, to, brush }
    this.autoShapes = []; // flèches du moteur : { from, to, opacity, scale }
    this.drawing = null;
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
      <svg class="cb-shapes" viewBox="0 0 800 800"><g></g></svg>
      <div class="cb-coords"></div>
      <div class="cb-promo" hidden></div>`;
    this.shapesEl = el.querySelector('.cb-shapes g');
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

  // Change le jeu de pièces (dossier dans img/pieces).
  setPieceSet(set) {
    pieceSet = set || 'cburnett';
    for (const p of this.pieces.values()) p.el.style.backgroundImage = `url(${pieceUrl(p.code)})`;
  }

  // --- Position ---
  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this.el.classList.toggle('flipped', color === 'black');
    for (const [sq, p] of this.pieces) this._place(p.el, sq, false);
    this._renderCoords();
    this._renderMarks();
    this._renderShapes();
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
    if (this.selected && !this._ownPiece(this.selected)) this.selected = null;
    if (!this.movable && !this.premovable) this.selected = null;
    this.el.classList.toggle('interactive', !!(this.movable || this.premovable));
    this._renderMarks();
  }
  // Pendant le tour adverse, on peut préparer son coup à l'avance.
  setPremovable(color) {
    this.premovable = color ? { color } : null;
    if (!color) {
      this.premove = null;
      if (!this.movable) this.selected = null;
    }
    this.el.classList.toggle('interactive', !!(this.movable || this.premovable));
    this._renderMarks();
  }
  cancelPremove() {
    this.premove = null;
    this._renderMarks();
  }
  // À appeler quand c'est de nouveau au joueur : joue le prémove s'il est légal.
  playPremove() {
    const pm = this.premove;
    if (!pm || !this.movable) return false;
    this.premove = null;
    const [from, to] = pm;
    if (!this._isDest(from, to)) {
      this._renderMarks();
      return false;
    }
    const code = this.pieces.get(from)?.code || '';
    const promotion = code[1] === 'P' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
    this.selected = null;
    this._renderMarks();
    this.onMove?.(from, to, promotion);
    return true;
  }
  // Flèches posées par l'appli (meilleurs coups du moteur), sous celles du joueur.
  setAutoShapes(list) {
    this.autoShapes = list || [];
    this._renderShapes();
  }
  clearShapes() {
    if (!this.shapes.length && !this.drawing) return;
    this.shapes = [];
    this.drawing = null;
    this._renderShapes();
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
    for (const sh of this.drawing ? [...this.shapes, this.drawing] : this.shapes) {
      if (sh.from !== sh.to) continue;
      const [x, y] = this._xy(sh.from);
      out.push(`<i style="transform:translate(${x * 100}%,${y * 100}%);background:${SQUARE_COLORS[sh.brush]}"></i>`);
    }
    if (this.checkSq) add(this.checkSq, 'check');
    for (const sq of this.hints) add(sq, 'hint');
    if (this.premove) for (const sq of this.premove) add(sq, 'premove');
    if (this.selected) {
      const pre = !this.movable;
      add(this.selected, pre ? 'selected pre' : 'selected');
      for (const d of this._dests(this.selected)) add(d, (this.pieces.has(d) ? 'dest capture' : 'dest') + (pre ? ' pre' : ''));
    }
    if (this.hover && this.drag?.started) add(this.hover, 'hover');
    for (const f of this.flashes) add(f.sq, 'flash-' + f.kind);
    this.marksEl.innerHTML = out.join('');
  }

  _renderShapes() {
    const list = this.drawing ? [...this.shapes, this.drawing] : this.shapes;
    const auto = this.autoShapes
      .filter((sh) => sh.from !== sh.to)
      .map((sh) => {
        const polys = this._arrow(sh.from, sh.to, sh.scale || 1)
          .map((pts) => `<polygon points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}"/>`)
          .join('');
        return `<g fill="${ARROW_COLORS.engine}" opacity="${sh.opacity ?? 0.7}">${polys}</g>`;
      })
      .join('');
    this.shapesEl.innerHTML = auto + list
      .filter((sh) => sh.from !== sh.to)
      .map((sh) => {
        const polys = this._arrow(sh.from, sh.to)
          .map((pts) => `<polygon points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}"/>`)
          .join('');
        // Opacité sur le groupe : les morceaux d'une flèche en L ne se superposent pas visiblement.
        return `<g fill="${ARROW_COLORS[sh.brush]}" opacity="${sh === this.drawing ? 0.6 : 0.8}">${polys}</g>`;
      })
      .join('');
    this._renderMarks(); // les cases surlignées sont dessinées sous les pièces
  }

  // Renvoie les polygones d'une flèche. Pour un saut de cavalier, la flèche
  // fait un L : d'abord la grande branche (2 cases), puis la petite.
  _arrow(from, to, scale = 1) {
    const center = (sq) => {
      const [x, y] = this._xy(sq);
      return [x * 100 + 50, y * 100 + 50];
    };
    const [ax, ay] = center(from);
    const [bx, by] = center(to);
    const fx = Math.abs(bx - ax) / 100;
    const fy = Math.abs(by - ay) / 100;
    const knight = (fx === 1 && fy === 2) || (fx === 2 && fy === 1);
    if (!knight) return [this._straight(ax, ay, bx, by, TAIL_OFFSET, true, 0, scale)];
    const [cx, cy] = fx > fy ? [bx, ay] : [ax, by];
    return [
      // 1re branche, prolongée d'une demi-épaisseur pour remplir le coin
      this._straight(ax, ay, cx, cy, TAIL_OFFSET, false, (SHAFT * scale) / 2, scale),
      // 2e branche, avec la pointe
      this._straight(cx, cy, bx, by, (-SHAFT * scale) / 2, true, 0, scale),
    ];
  }

  _straight(x1, y1, x2, y2, startOff, head, endExt = 0, scale = 1) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const nx = -uy;
    const ny = ux;
    const h = (SHAFT * scale) / 2;
    const sx = x1 + ux * startOff;
    const sy = y1 + uy * startOff;
    if (!head) {
      const ex = x2 + ux * endExt;
      const ey = y2 + uy * endExt;
      return [[sx + nx * h, sy + ny * h], [ex + nx * h, ey + ny * h], [ex - nx * h, ey - ny * h], [sx - nx * h, sy - ny * h]];
    }
    const hx = x2 - ux * HEAD_L * scale;
    const hy = y2 - uy * HEAD_L * scale;
    const H = (HEAD_W * scale) / 2;
    return [
      [sx + nx * h, sy + ny * h],
      [hx + nx * h, hy + ny * h],
      [hx + nx * H, hy + ny * H],
      [x2, y2],
      [hx - nx * H, hy - ny * H],
      [hx - nx * h, hy - ny * h],
      [sx - nx * h, sy - ny * h],
    ];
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
  _dests(from) {
    if (this.movable) return this.movable.dests.get(from) || [];
    if (this.premovable) return this._premoveDests(from);
    return [];
  }
  _isDest(from, to) {
    return this._dests(from).includes(to);
  }
  _ownPiece(sq) {
    const p = this.pieces.get(sq);
    const color = this.movable?.color || this.premovable?.color;
    return !!(p && color && p.code[0] === color);
  }

  // Cases que la pièce pourrait atteindre, sans tenir compte des autres
  // pièces (la position aura changé quand le prémove sera joué).
  _premoveDests(sq) {
    const p = this.pieces.get(sq);
    if (!p) return [];
    const [color, type] = p.code;
    const f = sq.charCodeAt(0) - 97;
    const r = +sq[1] - 1;
    const out = [];
    const add = (df, dr) => {
      const nf = f + df, nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push(FILES[nf] + (nr + 1));
    };
    const rays = (dirs) => {
      for (const [dx, dy] of dirs) for (let d = 1; d < 8; d++) add(dx * d, dy * d);
    };
    const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    if (type === 'P') {
      const dir = color === 'w' ? 1 : -1;
      add(0, dir);
      if ((color === 'w' && r === 1) || (color === 'b' && r === 6)) add(0, 2 * dir);
      add(-1, dir);
      add(1, dir);
    } else if (type === 'N') {
      for (const [a, b] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) add(a, b);
    } else if (type === 'K') {
      for (const [a, b] of [...DIAG, ...ORTHO]) add(a, b);
      if (f === 4 && (r === 0 || r === 7)) { add(2, 0); add(-2, 0); }
    } else if (type === 'B') rays(DIAG);
    else if (type === 'R') rays(ORTHO);
    else if (type === 'Q') rays([...DIAG, ...ORTHO]);
    return out;
  }

  // Curseur façon Chess.com : main ouverte sur ses pièces, main fermée
  // quand on en tient une, flèche normale ailleurs.
  _setCursor(c) {
    if (c === this._cursor) return;
    this._cursor = c;
    this.el.style.cursor = c;
  }
  _hoverCursor(e) {
    if (this.drag || this.drawing || e.pointerType !== 'mouse') return;
    const sq = this._sqFromPoint(e.clientX, e.clientY);
    let c = '';
    if (sq && (this.movable || this.premovable)) {
      if (this._ownPiece(sq)) c = 'grab';
      else if (this.selected && this._isDest(this.selected, sq)) c = 'pointer';
    }
    this._setCursor(c);
  }
  _grabbing(on) {
    document.documentElement.classList.toggle('cb-grabbing', on);
    if (!on) this._cursor = null; // recalculé au prochain mouvement
  }

  _brush(e) {
    if (e.shiftKey) return 'green';
    if (e.ctrlKey || e.metaKey) return 'red';
    if (e.altKey) return 'blue';
    return 'main';
  }

  _bind() {
    this.el.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', () => this._cancelDrag());
    // Clic droit pendant qu'on tient une pièce : on la repose (comme sur Lichess).
    // Un 2e bouton enfoncé ne déclenche pas de pointerdown, d'où l'écoute du mousedown.
    window.addEventListener('mousedown', (e) => {
      if (e.button === 2 && this.drag) {
        e.preventDefault();
        this._cancelDrag(true);
      }
    });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('pointermove', (e) => this._hoverCursor(e));
    this.el.addEventListener('pointerleave', () => this._setCursor(''));
  }

  _down(e) {
    if (this.promo) return;
    const sq = this._sqFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    // Clic droit : dessiner une flèche ou un cercle (et annuler le prémove).
    if (e.pointerType === 'mouse' && e.button === 2) {
      e.preventDefault();
      if (this.drag) return this._cancelDrag(true);
      if (this.premove) this.cancelPremove();
      if (this.selected) {
        this.selected = null;
        this._renderMarks();
      }
      this.drawing = { from: sq, to: sq, brush: this._brush(e) };
      this._renderShapes();
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Clic gauche : efface les flèches.
    this.clearShapes();
    if (!this.movable && !this.premovable) return;
    e.preventDefault();
    if (this.selected && this.selected !== sq && this._isDest(this.selected, sq)) {
      const from = this.selected;
      this.selected = null;
      this._tryMove(from, sq);
      return;
    }
    // Un clic ailleurs annule le prémove.
    if (this.premove && !this._ownPiece(sq)) {
      this.cancelPremove();
    }
    if (this._ownPiece(sq)) {
      const wasSelected = this.selected === sq;
      this.selected = sq;
      this.drag = { sq, el: this.pieces.get(sq).el, x: e.clientX, y: e.clientY, started: false, wasSelected };
      if (e.pointerType === 'mouse') this._grabbing(true);
    } else {
      this.selected = null;
    }
    this._renderMarks();
  }

  _move(e) {
    if (this.drawing) {
      const sq = this._sqFromPoint(e.clientX, e.clientY);
      if (sq && sq !== this.drawing.to) {
        this.drawing.to = sq;
        this._renderShapes();
      }
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (e.pointerType === 'mouse' && e.buttons & 2) return this._cancelDrag(true);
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
    if (this.drawing) {
      const sh = this.drawing;
      this.drawing = null;
      const i = this.shapes.findIndex((x) => x.from === sh.from && x.to === sh.to);
      if (i >= 0) {
        const same = this.shapes[i].brush === sh.brush;
        this.shapes.splice(i, 1); // même forme : on l'efface ; autre couleur : on la remplace
        if (!same) this.shapes.push(sh);
      } else this.shapes.push(sh);
      this._renderShapes();
      return;
    }
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.hover = null;
    this._grabbing(false);
    this._setCursor(''); // recalculé au prochain mouvement de souris
    if (!d.started) {
      if (d.wasSelected) this.selected = null;
      this._renderMarks();
      return;
    }
    d.el.classList.remove('dragging');
    const to = this._sqFromPoint(e.clientX, e.clientY);
    if (to && to !== d.sq && this._isDest(d.sq, to) && !this.movable) {
      // Prémove : la pièce revient à sa place, le coup est mémorisé.
      this._place(d.el, d.sq, false);
      this.selected = null;
      this.premove = [d.sq, to];
      this._renderMarks();
    } else if (to && to !== d.sq && this._isDest(d.sq, to)) {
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

  _cancelDrag(deselect = false) {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    this.hover = null;
    this._grabbing(false);
    if (deselect) this.selected = null;
    d.el.classList.remove('dragging');
    this._place(d.el, d.sq, true);
    this._renderMarks();
  }

  async _tryMove(from, to) {
    if (!this.movable) {
      // Tour adverse : on mémorise le coup pour le jouer dès que possible.
      this.premove = [from, to];
      this._renderMarks();
      return;
    }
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
