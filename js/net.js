// Accès aux parties en ligne (Supabase) : appels de fonctions et temps réel.
import { URL as SB_URL, KEY } from './leaderboard.js';

const HEADERS = { apikey: KEY, 'Content-Type': 'application/json' };

// Décalage entre l'horloge du serveur et celle de l'appareil (ms).
let offset = 0;
let bestRtt = Infinity;
export const serverNow = () => Date.now() + offset;

function sync(t0, t1, now) {
  const rtt = t1 - t0;
  // On garde la mesure du trajet le plus court : c'est la plus précise.
  if (typeof now === 'number' && rtt <= bestRtt * 1.5) {
    if (rtt < bestRtt) bestRtt = rtt;
    offset = now - (t0 + t1) / 2;
  }
}

export async function call(fn, body) {
  const t0 = Date.now();
  let r;
  try {
    r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: HEADERS, body: JSON.stringify(body) });
  } catch {
    throw new Error('Pas de connexion internet.');
  }
  const t1 = Date.now();
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* réponse vide */ }
  if (!r.ok) throw new Error(data?.message || `Erreur ${r.status}`);
  sync(t0, t1, data?.now);
  return data;
}

export async function puzzlesOf(id) {
  const r = await fetch(`${SB_URL}/rest/v1/battle_sets?select=puzzles&game_id=eq.${encodeURIComponent(id)}`, { headers: HEADERS });
  if (!r.ok) throw new Error(`Erreur ${r.status}`);
  const rows = await r.json();
  if (!rows[0]) throw new Error('Problèmes du duel introuvables.');
  return rows[0].puzzles;
}

// --- Temps réel (bibliothèque supabase-js chargée à la demande) ---
let clientPromise = null;
function client() {
  if (!clientPromise) {
    clientPromise = new Promise((resolve, reject) => {
      if (window.supabase) return resolve(window.supabase);
      const s = document.createElement('script');
      s.src = new window.URL('./vendor/supabase/supabase.js', import.meta.url).href;
      s.onload = () => resolve(window.supabase);
      s.onerror = () => { clientPromise = null; reject(new Error('Temps réel indisponible')); };
      document.head.appendChild(s);
    }).then((sb) => sb.createClient(SB_URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } }));
  }
  return clientPromise;
}

// Suit une partie : `onRow` reçoit chaque nouvel état ; `onReconnect` est
// appelé quand la connexion revient (pour recharger l'état complet).
export function watch(id, onRow, onReconnect) {
  let channel = null;
  let closed = false;
  let wasUp = false;
  client().then((sb) => {
    if (closed) return;
    channel = sb
      .channel(`partie-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` }, (p) => onRow(p.new))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // À chaque (re)connexion on recharge l'état, au cas où on aurait raté quelque chose.
          onReconnect?.(wasUp);
          wasUp = true;
        }
      });
  }).catch(() => onReconnect?.(false));
  return () => {
    closed = true;
    if (channel) client().then((sb) => sb.removeChannel(channel)).catch(() => {});
  };
}
