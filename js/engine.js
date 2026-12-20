// Analyse avec Stockfish (version « lite », un seul fil d'exécution) qui tourne
// dans le navigateur, sans serveur. Le moteur n'est chargé qu'au premier usage.
import { Chess } from './vendor/chess.js';

const ENGINE_URL = 'js/vendor/stockfish/stockfish-19-lite-single.js';
const MULTI_PV = 3;
const DEPTH = 22;

export class Engine {
  constructor() {
    this.worker = null;
    this.ready = null;
    this.searching = false;
    this.stale = false; // on attend la fin de la recherche précédente
    this.lines = [];
    this.fen = null;
    this.onUpdate = null;
    this._raf = 0;
  }

  init() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker(ENGINE_URL);
      } catch (e) {
        reject(e);
        return;
      }
      this.worker = worker;
      const timer = setTimeout(() => reject(new Error('Le moteur ne répond pas')), 25000);
      let ok = false;
      worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : '';
        if (!ok) {
          if (line === 'uciok') {
            this.send(`setoption name MultiPV value ${MULTI_PV}`);
            this.send('isready');
          } else if (line === 'readyok') {
            ok = true;
            clearTimeout(timer);
            resolve();
          }
          return;
        }
        this._line(line);
      };
      worker.onerror = (e) => {
        clearTimeout(timer);
        reject(e);
      };
      this.send('uci');
    });
    this.ready.catch(() => (this.ready = null));
    return this.ready;
  }

  send(cmd) {
    this.worker?.postMessage(cmd);
  }

  async analyse(fen) {
    await this.init();
    if (this.searching) {
      this.stale = true;
      this.send('stop');
    }
    this.fen = fen;
    this.lines = [];
    this.depth = 0;
    this.send(`position fen ${fen}`);
    this.send(`go depth ${DEPTH}`);
    this.searching = true;
  }

  stop() {
    if (this.searching) {
      this.stale = true;
      this.send('stop');
    }
    this.fen = null;
  }

  _line(line) {
    if (line.startsWith('bestmove')) {
      if (this.stale) this.stale = false;
      else this.searching = false;
      return;
    }
    if (this.stale || !this.fen || !line.startsWith('info') || !line.includes(' pv ')) return;
    const num = (key) => {
      const m = new RegExp(`\\b${key} (-?\\d+)`).exec(line);
      return m ? +m[1] : null;
    };
    const depth = num('depth');
    const idx = (num('multipv') || 1) - 1;
    const cp = num('score cp');
    const mate = num('score mate');
    const pv = line.split(' pv ')[1].trim().split(/\s+/);
    // Les scores sont donnés du point de vue du camp au trait : on les ramène
    // au point de vue des Blancs.
    const sign = this.fen.split(' ')[1] === 'w' ? 1 : -1;
    this.lines[idx] = {
      depth,
      cp: cp === null ? null : cp * sign,
      mate: mate === null ? null : mate * sign,
      pv,
    };
    if (idx === 0) this.depth = depth;
    if (!this._raf) {
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        this.onUpdate?.(this.lines.filter(Boolean), this.depth);
      });
    }
  }
}

// --- Aides d'affichage ---

export function formatEval(line) {
  if (!line) return '';
  if (line.mate !== null) return line.mate === 0 ? '#' : `${line.mate > 0 ? '' : '−'}#${Math.abs(line.mate)}`;
  const v = line.cp / 100;
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
}

// Part des Blancs dans la barre d'évaluation (0 à 100), comme sur Lichess.
export function whiteShare(line) {
  if (!line) return 50;
  if (line.mate !== null) return line.mate > 0 ? 100 : line.mate < 0 ? 0 : 50;
  const cp = Math.max(-1000, Math.min(1000, line.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

// Variante en notation française lisible : « 12. Cf3 Cc6 13. Fb5 ».
const FR = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' };
export function pvToSan(fen, pv, max = 10) {
  const c = new Chess(fen);
  const out = [];
  let moveNo = +fen.split(' ')[5] || 1;
  let white = fen.split(' ')[1] === 'w';
  for (let i = 0; i < Math.min(pv.length, max); i++) {
    const u = pv[i];
    let mv;
    try {
      mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), ...(u[4] ? { promotion: u[4] } : {}) });
    } catch {
      break;
    }
    const san = mv.san.replace(/[NBRQK]/g, (p) => FR[p]);
    if (white) out.push(`${moveNo}. ${san}`);
    else out.push(i === 0 ? `${moveNo}… ${san}` : san);
    if (!white) moveNo++;
    white = !white;
  }
  return out.join(' ');
}

// Même chose que pvToSan, mais coup par coup (pour l'affichage façon Chess.com).
export function pvTokens(fen, pv, max = 12) {
  const c = new Chess(fen);
  const out = [];
  let moveNo = +fen.split(' ')[5] || 1;
  let white = fen.split(' ')[1] === 'w';
  for (let i = 0; i < Math.min(pv.length, max); i++) {
    const u = pv[i];
    let mv;
    try {
      mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), ...(u[4] ? { promotion: u[4] } : {}) });
    } catch {
      break;
    }
    const san = mv.san.replace(/[NBRQK]/g, (p) => FR[p]);
    out.push({ i, san, no: white ? `${moveNo}.` : i === 0 ? `${moveNo}…` : '' });
    if (!white) moveNo++;
    white = !white;
  }
  return out;
}
