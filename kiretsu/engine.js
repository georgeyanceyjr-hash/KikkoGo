// Kiretsu (亀裂) engine: rules and bot. Plain JS, no dependencies: runs in node, in the page and in a Web Worker.
// Building: players take turns placing a piece anywhere touching the group (White's first piece at the centre).
// Splitting (once all 28 are down; White first): remove one of your own pieces. If the group breaks, every part
// except the biggest is removed; if the biggest parts tie, the remover chooses which stays.
// Winning: when only one colour is left, that colour wins.
const N = 64, C = N * N, DQ = [1, 1, 0, -1, -1, 0], DR = [0, -1, -1, 0, 1, 1], HAND = 14;
const ix = (q, r) => (q & 63) | ((r & 63) << 6);
const NB = new Int16Array(C * 6);
for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) for (let d = 0; d < 6; d++) NB[ix(q, r) * 6 + d] = ix(q + DQ[d], r + DR[d]);
const ORIGIN = ix(0, 0);
const seen = new Int32Array(C); let gen = 0;
const stamp = () => { if (++gen > 1e9) { seen.fill(0); gen = 1; } return gen; };

// A move: placement { to } or removal { rm, keep } where keep is the lowest cell of the part that stays when
// the biggest parts tie (-1 when there is no tie).
class Board {
  constructor() { this.cell = new Uint8Array(C); this.occ = []; this.hand = [HAND, HAND]; this.side = 0; this.ply = 0; }
  clone() { const b = new Board(); b.cell.set(this.cell); b.occ = this.occ.slice(); b.hand = this.hand.slice(); b.side = this.side; b.ply = this.ply; return b; }
  building() { return this.hand[0] + this.hand[1] > 0; }
  count(c) { let n = 0; for (const p of this.occ) if (this.cell[p] === c + 1) n++; return n; }
  placements() {
    if (!this.occ.length) return [ORIGIN];
    const g = stamp(), out = [];
    for (const p of this.occ) for (let d = 0; d < 6; d++) { const c = NB[p * 6 + d]; if (!this.cell[c] && seen[c] !== g) { seen[c] = g; out.push(c); } }
    return out;
  }
  // The parts the group falls into without cell p (each sorted, parts in order of their lowest cell).
  partsWithout(p) {
    const col = this.cell[p]; this.cell[p] = 0; const g = stamp(); seen[p] = g; const parts = [];
    for (const s of this.occ) {
      if (seen[s] === g) continue;
      const part = [s], st = [s]; seen[s] = g;
      while (st.length) { const a = st.pop(); for (let d = 0; d < 6; d++) { const b = NB[a * 6 + d]; if (this.cell[b] && seen[b] !== g) { seen[b] = g; part.push(b); st.push(b); } } }
      part.sort((a, b) => a - b); parts.push(part);
    }
    this.cell[p] = col; parts.sort((a, b) => a[0] - b[0]); return parts;
  }
  // What a removal does: the parts, the biggest ones (ties), and the cells that go.
  removal(p, keep = -1) {
    const parts = this.partsWithout(p); let big = 0; for (const x of parts) big = Math.max(big, x.length);
    const tied = parts.filter(x => x.length === big);
    const stay = keep >= 0 ? (tied.find(x => x[0] === keep) || tied[0]) : tied[0];
    const gone = [p]; for (const x of parts) if (x !== stay) gone.push(...x);
    return { parts, tied, stay: stay || [], gone };
  }
  moves() {
    if (this.building()) return this.placements().map(to => ({ to }));
    const out = [];
    for (const p of this.occ) if (this.cell[p] === this.side + 1) {
      const { tied } = this.removal(p);
      if (tied.length <= 1) out.push({ rm: p, keep: -1 }); else for (const x of tied) out.push({ rm: p, keep: x[0] });
    }
    return out;
  }
  make(m) {
    const u = { m, side: this.side, occ: this.occ, gone: null };
    if (m.to !== undefined) { this.cell[m.to] = this.side + 1; this.occ = this.occ.concat([m.to]); this.hand[this.side]--; }
    else {
      const r = this.removal(m.rm, m.keep); u.gone = r.gone.map(s => [s, this.cell[s]]);
      for (const s of r.gone) this.cell[s] = 0; this.occ = r.stay.slice();
    }
    this.side ^= 1; this.ply++;
    if (m.to !== undefined && !this.building()) this.side = 0; // White starts the splitting
    return u;
  }
  unmake(u) {
    this.side = u.side; this.ply--; this.occ = u.occ;
    if (u.m.to !== undefined) { this.cell[u.m.to] = 0; this.hand[u.side]++; }
    else for (const [s, c] of u.gone) this.cell[s] = c;
  }
  // -1 while the game goes on; otherwise the winning colour
  winner() { if (this.building()) return -1; const w = this.count(0), b = this.count(1); return w && b ? -1 : w ? 0 : 1; }
}

// ---------------- bot ----------------
const WIN = 100000;
const P = { mat: 100, cut: 12, hand: 100 };
let nodes = 0, deadline = Infinity; const ABORT = { abort: true };
// Material from the side to move's view, plus a small bonus for own pieces whose removal would cut away
// more enemy than own pieces (a ready-made split), and a penalty for the opponent's.
function evaluate(b) {
  const me = b.side + 1; let s = 0;
  for (const p of b.occ) s += b.cell[p] === me ? P.mat : -P.mat;
  s += (b.hand[b.side] - b.hand[b.side ^ 1]) * P.hand;
  if (!b.building() || b.hand[0] + b.hand[1] <= 6) {
    for (const p of b.occ) {
      const r = b.removal(p); if (r.gone.length <= 1) continue;
      let net = 0; const own = b.cell[p];
      for (const g of r.gone) if (g !== p) net += b.cell[g] === own ? -1 : 1;
      if (net > 0) s += (own === me ? 1 : -1) * P.cut * net;
    }
  }
  return s;
}
function search(b, depth, alpha, beta) {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  const w = b.winner(); if (w >= 0) return w === b.side ? WIN - b.ply : -(WIN - b.ply);
  if (depth <= 0) return evaluate(b);
  const ms = order(b, b.moves());
  let best = -2 * WIN;
  for (const m of ms) {
    const u = b.make(m); const v = -search(b, depth - 1, -beta, -alpha); b.unmake(u);
    if (v > best) best = v; if (v > alpha) alpha = v; if (alpha >= beta) break;
  }
  return best;
}
// Removals that cut away pieces first, the biggest cuts first.
function order(b, ms) {
  if (b.building() || ms.length < 2) return ms;
  return ms.map(m => [m, b.removal(m.rm, m.keep).gone.length]).sort((x, y) => y[1] - x[1]).map(x => x[0]);
}
// Best move within ms milliseconds (and at most maxDepth plies); noise adds randomness for the easy levels.
function think(b0, { ms = 1000, maxDepth = 30, noise = 0 } = {}) {
  const b = b0.clone(); const moves = b.moves();
  if (moves.length === 1) return { move: moves[0], depth: 0, score: 0 };
  deadline = Date.now() + ms; nodes = 0;
  let scored = moves.map(m => ({ m, v: 0 })).sort(() => Math.random() - 0.5), best = scored[0].m, bestScore = 0, done = 0;
  for (let d = 1; d <= maxDepth; d++) {
    let alpha = -2 * WIN, n = 0;
    try {
      for (const s of scored) {
        const u = b.make(s.m); const v = -search(b, d - 1, -2 * WIN, -(alpha - noise)); b.unmake(u);
        s.v = v + (noise ? Math.random() * noise : 0); if (s.v > alpha) alpha = s.v; n++;
      }
    } catch (e) {
      if (!e.abort) throw e;
      if (n > 1) { let bi = 0; for (let i = 1; i < n; i++) if (scored[i].v > scored[bi].v) bi = i; best = scored[bi].m; bestScore = scored[bi].v; }
      break;
    }
    scored.sort((x, y) => y.v - x.v); best = scored[0].m; bestScore = scored[0].v; done = d;
    if (Math.abs(bestScore) > WIN / 2) break;
    if (Date.now() - (deadline - ms) > ms * 0.45) break;
  }
  return { move: best, depth: done, score: bestScore, nodes };
}

if (typeof module !== 'undefined') module.exports = { Board, think, evaluate, P, ORIGIN, NB, ix };
