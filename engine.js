// KikkōGo engine: rules, evaluation and search. Plain JS, no dependencies, so the same source runs in node
// (tests), in the page and in a Web Worker.
const N = 64, C = N * N, DQ = [1, 1, 0, -1, -1, 0], DR = [0, -1, -1, 0, 1, 1], HAND = 14;
const ix = (q, r) => (q & 63) | ((r & 63) << 6);
const NB = new Int16Array(C * 6);
for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) for (let d = 0; d < 6; d++) NB[ix(q, r) * 6 + d] = ix(q + DQ[d], r + DR[d]);
const ORIGIN = ix(0, 0);
const seen = new Int32Array(C); let gen = 0; // visit stamps; reset well before they outgrow the Int32 array (a long session hit that)
const PASS = -1;
const mPlace = to => to, mMove = (a, b) => (a + 1) * C + b;
const mFrom = m => Math.floor(m / C) - 1, mTo = m => m % C;

// Zobrist keys (two 32-bit halves)
let rs = 0x9e3779b9;
const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return rs >>> 0; };
const Z1 = new Uint32Array(C * 2), Z2 = new Uint32Array(C * 2);
for (let i = 0; i < C * 2; i++) { Z1[i] = rnd(); Z2[i] = rnd(); }
const ZS1 = rnd(), ZS2 = rnd();

class Board {
  constructor() { this.cell = new Uint8Array(C); this.pcs = [[], []]; this.hand = [HAND, HAND]; this.side = 0; this.ply = 0; this.h1 = 0; this.h2 = 0; }
  total() { return this.pcs[0].length + this.pcs[1].length; }
  occN(c) { let n = 0; for (let d = 0; d < 6; d++) if (this.cell[NB[c * 6 + d]]) n++; return n; }
  canLift(p) {
    const tot = this.total(); if (tot <= 1) return false;
    let start = -1; for (let d = 0; d < 6; d++) { const n = NB[p * 6 + d]; if (this.cell[n]) { start = n; break; } }
    if (start < 0) return false;
    if (++gen > 1e9) { seen.fill(0); gen = 1; } seen[p] = gen; seen[start] = gen; const st = [start]; let cnt = 1;
    while (st.length) { const a = st.pop(); for (let d = 0; d < 6; d++) { const b = NB[a * 6 + d]; if (seen[b] !== gen && this.cell[b]) { seen[b] = gen; cnt++; st.push(b); } } }
    return cnt === tot - 1;
  }
  // Pieces that can be lifted without splitting the hive (not articulation points), for one colour.
  // The cut points are found once per position (iterative Tarjan) and reused for both colours.
  _cuts() {
    if (this._ck1 === this.h1 && this._ck2 === this.h2 && this._cOK) return this._cg;
    const cut = this._cut || (this._cut = new Int32Array(C)), disc = this._disc || (this._disc = new Int32Array(C)), low = this._low || (this._low = new Int32Array(C));
    const stk = this._stk || (this._stk = new Int32Array(64)), par = this._par || (this._par = new Int32Array(64)), dir = this._dir || (this._dir = new Int8Array(64));
    if (!this._cg || ++this._cg > 1e9) { cut.fill(0); this._cg = 1; }
    const cg = this._cg, cell = this.cell;
    if (++gen > 1e9) { seen.fill(0); gen = 1; } const g = gen;
    const root = this.pcs[0][0] ?? this.pcs[1][0];
    let t = 0, sp = 0, rootKids = 0;
    stk[0] = root; par[0] = -1; dir[0] = 0; seen[root] = g; disc[root] = low[root] = ++t;
    while (sp >= 0) {
      const u = stk[sp];
      if (dir[sp] < 6) {
        const v = NB[u * 6 + dir[sp]++]; if (!cell[v]) continue;
        if (seen[v] !== g) { seen[v] = g; disc[v] = low[v] = ++t; if (sp === 0) rootKids++; sp++; stk[sp] = v; par[sp] = u; dir[sp] = 0; }
        else if (v !== par[sp] && disc[v] < low[u]) low[u] = disc[v];
      } else {
        sp--;
        if (sp >= 0) { const p = stk[sp]; if (low[u] < low[p]) low[p] = low[u]; if (sp > 0 && low[u] >= disc[p]) cut[p] = cg; }
      }
    }
    if (rootKids > 1) cut[root] = cg;
    this._ck1 = this.h1; this._ck2 = this.h2; this._cOK = true;
    return cg;
  }
  liftable(side) {
    const out = [];
    if (this.total() <= 1) return out;
    const cg = this._cuts(), cut = this._cut;
    for (const p of this.pcs[side]) if (cut[p] !== cg) out.push(p);
    return out;
  }
  dests(p) {
    const col = this.cell[p]; this.cell[p] = 0; if (++gen > 1e9) { seen.fill(0); gen = 1; } seen[p] = gen; const st = [p], out = [];
    while (st.length) {
      const a = st.pop(), base = a * 6;
      for (let d = 0; d < 6; d++) {
        const b = NB[base + d]; if (seen[b] === gen || this.cell[b]) continue;
        const o1 = this.cell[NB[base + (d + 5) % 6]] !== 0, o2 = this.cell[NB[base + (d + 1) % 6]] !== 0;
        if (o1 === o2) continue;
        seen[b] = gen; st.push(b); out.push(b);
      }
    }
    this.cell[p] = col; return out;
  }
  placements() {
    if (this.ply === 0) return [ORIGIN];
    const out = [];
    if (this.ply === 1) { const w = this.pcs[0][0]; for (let d = 0; d < 6; d++) out.push(NB[w * 6 + d]); return out; }
    if (this.hand[this.side] <= 0) return out;
    const me = this.side + 1; if (++gen > 1e9) { seen.fill(0); gen = 1; }
    for (const p of this.pcs[this.side]) for (let d = 0; d < 6; d++) {
      const c = NB[p * 6 + d]; if (seen[c] === gen || this.cell[c]) continue; seen[c] = gen;
      let ok = true; for (let e = 0; e < 6; e++) { const x = this.cell[NB[c * 6 + e]]; if (x && x !== me) { ok = false; break; } }
      if (ok) out.push(c);
    }
    return out;
  }
  placeCount(side, cap) {
    if (this.hand[side] <= 0) return 0;
    const me = side + 1; if (++gen > 1e9) { seen.fill(0); gen = 1; } let n = 0;
    for (const p of this.pcs[side]) for (let d = 0; d < 6; d++) {
      const c = NB[p * 6 + d]; if (seen[c] === gen || this.cell[c]) continue; seen[c] = gen;
      let ok = true; for (let e = 0; e < 6; e++) { const x = this.cell[NB[c * 6 + e]]; if (x && x !== me) { ok = false; break; } }
      if (ok && ++n >= cap) return n;
    }
    return n;
  }
  moves() {
    const out = this.placements().map(mPlace);
    if (this.ply >= 2) for (const p of this.liftable(this.side)) for (const b of this.dests(p)) out.push(mMove(p, b));
    return out;
  }
  put(c, col) { this.cell[c] = col; const k = c * 2 + col - 1; this.h1 ^= Z1[k]; this.h2 ^= Z2[k]; }
  take(c) { const col = this.cell[c], k = c * 2 + col - 1; this.h1 ^= Z1[k]; this.h2 ^= Z2[k]; this.cell[c] = 0; }
  make(m) {
    const me = this.side + 1;
    if (m !== PASS) {
      const a = mFrom(m), b = mTo(m);
      if (a < 0) { this.put(b, me); this.pcs[this.side].push(b); this.hand[this.side]--; }
      else { this.take(a); this.put(b, me); const v = this.pcs[this.side]; v[v.indexOf(a)] = b; }
    }
    this.side ^= 1; this.ply++; this.h1 ^= ZS1; this.h2 ^= ZS2;
  }
  unmake(m) {
    this.side ^= 1; this.ply--; this.h1 ^= ZS1; this.h2 ^= ZS2;
    if (m === PASS) return;
    const a = mFrom(m), b = mTo(m);
    if (a < 0) { this.take(b); this.pcs[this.side].pop(); this.hand[this.side]++; }
    else { const me = this.side + 1; this.take(b); this.put(a, me); const v = this.pcs[this.side]; v[v.indexOf(b)] = a; }
  }
  locked() {
    const r = [[], []];
    for (let c = 0; c < 2; c++) for (const p of this.pcs[c]) if (this.occN(p) === 6) r[c].push(p);
    return r;
  }
  clone() { const c = new Board(); c.cell.set(this.cell); c.pcs = [this.pcs[0].slice(), this.pcs[1].slice()]; c.hand = this.hand.slice(); c.side = this.side; c.ply = this.ply; c.h1 = this.h1; c.h2 = this.h2; return c; }
  key() { return this.pcs[0].slice().sort().join(',') + '|' + this.pcs[1].slice().sort().join(',') + '|' + this.hand + '|' + this.side; }
}

// Same as terminal(), when the last move went to cell c (only c and its neighbours can have been closed in).
function terminalAt(b, c) {
  let w = false, k = false;
  const chk = x => { const col = b.cell[x]; if (col && b.occN(x) === 6) { if (col === 1) w = true; else k = true; } };
  chk(c); for (let d = 0; d < 6; d++) chk(NB[c * 6 + d]);
  if (!w && !k) return null;
  if (w && k) return 0;
  return (w ? 0 : 1) === b.side ? -(WIN - b.ply) : WIN - b.ply;
}
function terminal(b) {
  let w = false, k = false;
  for (const p of b.pcs[0]) if (b.occN(p) === 6) { w = true; break; }
  for (const p of b.pcs[1]) if (b.occN(p) === 6) { k = true; break; }
  if (!w && !k) return null;
  if (w && k) return 0;
  return (w ? 0 : 1) === b.side ? -(WIN - b.ply) : WIN - b.ply;
}

// ---------------- evaluation ----------------
const WIN = 100000;
const P = { n2: 2.38, n3: 6.69, n4: 16.8, n5: 30.73, hot: 60.74, place: 4.87, mob: 10.64, ext: 1, lmr: 0, hist: 0, nmp: 0, lmp: 0, partial: 1, draw: 12.57, pspace: 1.06, starve: -1.99 }; // 17 Dec SPSA beat the hand weights 203-73-44; 18 Dec partial=1 (use a half-finished deeper search) won 176-89; 19 Dec SPSA round 3 (372 iterations at 0.5 s a move) won 141-119 then 225-156 (+ more) over the 18 Dec bot
const outside = new Int32Array(C); let ogen = 0;
// Empty cells an ant could slide round from the outer edge of the hive (with every piece in place).
function markOutside(b) {
  if (++ogen > 1e9) { outside.fill(0); ogen = 1; }
  const ref = b.pcs[0][0] ?? b.pcs[1][0];
  if (ref === undefined) return;
  const rq = ref & 63, rr = ref >> 6;
  let top = -1, best = 1e9;
  for (let c = 0; c < 2; c++) for (const p of b.pcs[c]) {
    const dq = (((p & 63) - rq + 96) & 63) - 32, dr = (((p >> 6) - rr + 96) & 63) - 32, v = dr * 1000 + dq;
    if (v < best) { best = v; top = p; }
  }
  const start = NB[top * 6 + 2]; // the cell up-left of the topmost piece is outside
  outside[start] = ogen; const st = [start];
  while (st.length) {
    const a = st.pop(), base = a * 6;
    for (let d = 0; d < 6; d++) {
      const x = NB[base + d]; if (outside[x] === ogen || b.cell[x]) continue;
      const o1 = b.cell[NB[base + (d + 5) % 6]] !== 0, o2 = b.cell[NB[base + (d + 1) % 6]] !== 0;
      if (o1 === o2) continue;
      outside[x] = ogen; st.push(x);
    }
  }
}
function gapOf(b, p) { for (let d = 0; d < 6; d++) { const g = NB[p * 6 + d]; if (!b.cell[g]) return g; } return -1; }
// Score for the side to move.
function evaluate(b) {
  let s = 0, marked = false;
  const me = b.side;
  for (let c = 0; c < 2; c++) {
    const sign = c === me ? -1 : 1; // pressure on my pieces is bad for me
    for (const p of b.pcs[c]) {
      const n = b.occN(p);
      let v = n === 2 ? P.n2 : n === 3 ? P.n3 : n === 4 ? P.n4 : 0;
      if (n === 5) { if (!marked) { markOutside(b); marked = true; } v = outside[gapOf(b, p)] === ogen ? P.hot : P.n5; }
      s += sign * v;
    }
  }
  s += P.place * (b.pcs[me].length - b.pcs[me ^ 1].length);
  if (P.mob && b.ply >= 2) s += P.mob * (b.liftable(me).length - b.liftable(me ^ 1).length);
  if ((P.pspace || P.starve) && b.ply >= 2) {
    // room to place: cells touching only your own colour (a side with pieces in reserve and nowhere to put them is starved)
    const room = c => b.placeCount(c, 6);
    const rm = room(me), ro = room(me ^ 1);
    s += P.pspace * (Math.min(rm, 6) - Math.min(ro, 6));
    if (b.hand[me] > 0 && rm === 0) s -= P.starve;
    if (b.hand[me ^ 1] > 0 && ro === 0) s += P.starve;
  }
  return s;
}
// Can the side to move win at once? (slide one of its pieces into the last gap round an enemy piece)
function winNow(b) {
  const op = b.side ^ 1;
  let lift = null;
  for (const t of b.pcs[op]) {
    if (b.occN(t) !== 5) continue;
    const g = gapOf(b, t);
    lift = lift || b.liftable(b.side);
    for (const p of lift) {
      let adj = false; for (let d = 0; d < 6; d++) if (NB[t * 6 + d] === p) { adj = true; break; }
      if (adj) continue;
      if (b.dests(p).includes(g)) return mMove(p, g);
    }
  }
  return 0;
}

// ---------------- search ----------------
const TTN = 1 << 20, TTM = TTN - 1;
const tK = new Uint32Array(TTN), tV = new Int32Array(TTN), tD = new Int8Array(TTN), tF = new Int8Array(TTN), tM = new Int32Array(TTN);
const killers = new Int32Array(128 * 2), hist = new Int32Array(C * 2);
let nodes = 0, deadline = Infinity, rootPath = new Set(), rootSide = 0, contempt = 20;
const ABORT = { abort: true };

const cw = new Float32Array(C), cwg = new Int32Array(C); let cgen = 0, scBuf = new Float64Array(256);
function orderMoves(b, ms, ttMove, ply) {
  const op = b.side ^ 1, k1 = killers[ply * 2], k2 = killers[ply * 2 + 1];
  if (++cgen > 1e9) { cwg.fill(0); cgen = 1; }
  for (const x of b.pcs[op]) {
    const n = b.occN(x), w = n >= 4 ? 20 * n : n;
    for (let d = 0; d < 6; d++) { const c = NB[x * 6 + d]; if (cwg[c] !== cgen) { cwg[c] = cgen; cw[c] = 0; } cw[c] += w; }
  }
  const n = ms.length, sc = scBuf.length >= n ? scBuf : (scBuf = new Float64Array(n * 2));
  for (let i = 0; i < n; i++) {
    const m = ms[i];
    if (m === ttMove) sc[i] = 1e9;
    else if (m === k1 || m === k2) sc[i] = 1e6;
    else { const to = mTo(m), mv = mFrom(m) < 0 ? 0 : 1; sc[i] = (cwg[to] === cgen ? cw[to] : 0) + (mv ? 0 : 3) + (P.hist ? P.hist * Math.log2(1 + hist[to * 2 + mv]) : 0); }
  }
  // insertion sort (lists are short-ish and mostly need only the front right)
  const out = ms.slice();
  for (let i = 1; i < n; i++) {
    const v = sc[i], m = out[i]; let j = i - 1;
    while (j >= 0 && sc[j] < v) { sc[j + 1] = sc[j]; out[j + 1] = out[j]; j--; }
    sc[j + 1] = v; out[j + 1] = m;
  }
  return out;
}

function threatened(b) {
  for (const p of b.pcs[b.side]) if (b.occN(p) === 5) { markOutside(b); return outside[gapOf(b, p)] === ogen; }
  return false;
}
function search(b, depth, alpha, beta, ply, path, ext = 0, lastTo = -1, nullOk = true) {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  const t = lastTo === -2 ? null : lastTo >= 0 ? terminalAt(b, lastTo) : terminal(b); if (t !== null) return t;
  if (ply > 0 && (path.has(b.h1) || rootPath.has(b.h1))) return b.side === rootSide ? -contempt : contempt; // repetition: a draw, which the bot dislikes
  if (depth <= 0) {
    if (winNow(b)) return WIN - b.ply - 1;
    if (P.ext && ext < 2 && threatened(b)) { depth = 1; ext++; }
    else return evaluate(b);
  }
  const slot = b.h1 & TTM; let ttMove = 0;
  if (tK[slot] === b.h2) {
    ttMove = tM[slot];
    if (tD[slot] >= depth && ply > 0) {
      const v = tV[slot], f = tF[slot];
      if (f === 0) return v; if (f === 1 && v >= beta) return v; if (f === 2 && v <= alpha) return v;
    }
  }
  // null move: if passing still leaves us at or above beta, a real move surely does too
  if (P.nmp && nullOk && depth >= 3 && ply > 0 && beta < WIN / 2 && beta > -WIN / 2 && !threatened(b)) {
    b.make(PASS);
    const v = -search(b, depth - 1 - P.nmp, -beta, -beta + 1, ply + 1, path, ext, -2, false);
    b.unmake(PASS);
    if (v >= beta) return v;
  }
  let ms = b.moves(); if (!ms.length) ms = [PASS];
  ms = orderMoves(b, ms, ttMove, ply);
  const a0 = alpha; let best = -WIN * 2, bestM = ms[0];
  path.add(b.h1);
  const lmpN = P.lmp && depth <= 2 && ply > 0 && !threatened(b) ? P.lmp * depth : 1e9;
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (i >= lmpN && best > -WIN / 2) break; // late quiet moves near the leaves: skip
    b.make(m);
    let v;
    const lt = m === PASS ? -1 : mTo(m);
    if (i === 0) v = -search(b, depth - 1, -beta, -alpha, ply + 1, path, ext, lt);
    else {
      // late moves: a shallower null-window look first, the full search only if it might be better
      const r = P.lmr && depth >= 3 && i >= 4 && m !== ttMove ? (i >= 12 ? 2 : 1) : 0;
      v = -search(b, depth - 1 - r, -alpha - 1, -alpha, ply + 1, path, ext, lt);
      if (v > alpha && (r || v < beta)) v = -search(b, depth - 1, -beta, -alpha, ply + 1, path, ext, lt);
    }
    b.unmake(m);
    if (v > best) { best = v; bestM = m; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) {
      if (P.hist && m !== PASS && m !== ttMove) { const k = mTo(m) * 2 + (mFrom(m) < 0 ? 0 : 1); hist[k] += depth * depth; }
      if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; } break; }
  }
  path.delete(b.h1);
  tK[slot] = b.h2; tV[slot] = best; tD[slot] = depth; tM[slot] = bestM; tF[slot] = best <= a0 ? 2 : best >= beta ? 1 : 0;
  return best;
}

// Best move within `ms` milliseconds (and at most maxDepth plies). history: h1 hashes of earlier positions this game.
function think(b0, { ms = 1000, maxDepth = 20, noise = 0, history = [], drawScore = P.draw } = {}) {
  const b = Board.prototype.clone.call(b0); // our own copy: the search may stop part-way through a line
  rootSide = b.side; contempt = drawScore;
  let moves = b.moves(); if (!moves.length) return { move: PASS, depth: 0, score: 0 };
  if (moves.length === 1) return { move: moves[0], depth: 0, score: 0 };
  const w = winNow(b); if (w) return { move: w, depth: 1, score: WIN };
  const start = Date.now(); deadline = start + ms; nodes = 0; rootPath = new Set(history);
  killers.fill(0); for (let i = 0; i < hist.length; i++) hist[i] >>= 2;
  let best = moves[0], bestScore = 0, done = 0, partial = 0;
  let scored = moves.map(m => ({ m, v: 0 }));
  for (let d = 1; d <= maxDepth; d++) {
    try {
      let alpha = -WIN * 2;
      const path = new Set([b.h1]);
      partial = 0;
      for (const s of scored) {
        b.make(s.m);
        let v;
        if (rootPath.has(b.h1)) v = -contempt; else v = -search(b, d - 1, -WIN * 2, -(alpha - noise), 1, path, 0, mTo(s.m));
        b.unmake(s.m);
        s.v = v + (noise ? Math.random() * noise : 0);
        if (s.v > alpha) alpha = s.v;
        partial++;
      }
    } catch (e) {
      if (!e.abort) throw e;
      // the clock ran out part-way: a move that already beat the old best at this depth is still a better choice
      if (P.partial && partial > 1) { let bi = 0; for (let i = 1; i < partial; i++) if (scored[i].v > scored[bi].v) bi = i; if (bi) { best = scored[bi].m; bestScore = scored[bi].v; } }
      break;
    }
    scored.sort((x, y) => y.v - x.v); best = scored[0].m; bestScore = scored[0].v; done = d;
    if (Math.abs(bestScore) > WIN / 2) break;
    if (Date.now() - start > ms * 0.45) break;
  }
  return { move: best, depth: done, score: bestScore, nodes };
}

if (typeof module !== 'undefined') module.exports = { Board, think, PASS, mFrom, mTo, mPlace, mMove, ORIGIN, terminal, evaluate, P };
