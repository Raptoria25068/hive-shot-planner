/* Keeps the engine's workers busy: field maps in small pieces, coarse first, and the spot being
   looked at on a worker of its own. Workers live as long as the page. */
import { buildCtx, canStand, FIELD, IN, PER } from "../engine/index.js";

let failed = () => {};
export const onFail = fn => { failed = fn; };
let ids = 0;
/* One worker. ask() answers with a promise. */
function hire() {
  const w = new Worker(new URL("../engine/worker.js", import.meta.url), { type: "module" }), waiting = new Map();
  w.onerror = e => { e.preventDefault(); failed(e.message || "The shot engine didn't load"); };
  w.onmessage = ({ data }) => {
    const [ok, bad] = waiting.get(data.id) || [];
    waiting.delete(data.id);
    if (data.error) { failed(data.error); bad?.(new Error(data.error)); } else ok?.(data.out);
  };
  return { ask: m => new Promise((ok, bad) => { const id = ++ids; waiting.set(id, [ok, bad]); w.postMessage({ ...m, id }); }) };
}
export const CORES = navigator.hardwareConcurrency || 4;
const crew = Array.from({ length: Math.max(1, Math.min(12, CORES - 1)) }, hire), scout = hire();

/* ---------- maps ---------- */
/* Lines of spots across the field. A robot can't reach the edge, but the map goes a little past where
   it can stand so colors run clean to the line. */
function lattice(robotSize) {
  const gap = CORES >= 8 ? 3 : 4, from = robotSize / 2, n = Math.round((FIELD - robotSize) / gap);
  // A multiple of 3 steps, so every third line is a complete coarse map.
  const steps = Math.max(3, Math.round(n / 3) * 3);
  return Array.from({ length: steps + 1 }, (_, i) => from + (FIELD - robotSize) * i / steps);
}
const CHUNK = 24;
let run = 0, queue = [], idle = [...crew];

/* Every third line of a map, as a map of its own. */
function coarse({ xs, n, data, P }) {
  const m = (n - 1) / 3 + 1, out = new Float32Array(m * m * PER);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const at = 3 * (j * n + i) * PER; out.set(data.subarray(at, at + PER), (j * m + i) * PER); }
  return { xs: xs.filter((_, i) => i % 3 === 0), n: m, data: out, P };
}
/* Maps every pass ({ key, P }). onPart(maps, rough) runs once with every third line, then with the whole map. A newer call drops what this one still had to do. */
export function solveMaps(passes, onPart) {
  const my = ++run, t0 = performance.now(), xs = lattice(passes[0].P.robotSize), n = xs.length, maps = {};
  const c = buildCtx(passes[0].P), reach = (xs[1] - xs[0]) * 1.5 * IN;
  // Spots deep inside something solid never show.
  const shows = (x, y) => canStand({ half: 0 }, x * IN, y * IN) && (canStand(c, x * IN, y * IN) || canStand({ half: Math.max(c.half - reach, 0) }, x * IN, y * IN));
  queue = [];
  const jobs = { rough: [], fine: [] };
  for (const { key, P } of passes) {
    maps[key] = { xs, n, data: new Float32Array(n * n * PER).fill(NaN), P };
    const lists = { rough: [], fine: [] };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (shows(xs[i], xs[j])) lists[i % 3 || j % 3 ? "fine" : "rough"].push(j * n + i);
    for (const part of ["rough", "fine"]) for (let k = 0; k < lists[part].length; k += CHUNK) jobs[part].push({ key, P, at: lists[part].slice(k, k + CHUNK) });
  }
  let left = { rough: jobs.rough.length, fine: jobs.fine.length };
  const take = (part, job) => out => {
    if (my !== run) return;
    const { data } = maps[job.key];
    job.at.forEach((at, k) => data.set(out.subarray(k * PER, (k + 1) * PER), at * PER));
    left[part]--;
    if (part === "rough" && !left.rough) onPart(Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, coarse(m)])), true, performance.now() - t0);
    if (!left.rough && !left.fine) onPart(maps, false, performance.now() - t0);
  };
  for (const part of ["rough", "fine"]) for (const job of jobs[part]) {
    const pts = new Float32Array(job.at.length * 2);
    job.at.forEach((at, k) => { pts[2 * k] = xs[at % n]; pts[2 * k + 1] = xs[Math.floor(at / n)]; });
    queue.push({ m: { type: "map", P: job.P, pts }, done: take(part, job) });
  }
  pump();
}
/* Works through the queue: What if's first look, then maps, then the rest of What if. */
let soon = [], later = [], helping = false;
const trialJob = () => {
  const a = (soon.length ? soon : later).shift();
  a.sent = true;
  return { m: a.m, done: out => { asked.delete(a.key); keep(a.key, out); a.then.forEach(f => f(out)); }, lost: () => asked.delete(a.key) };
};
function pump() {
  while (idle.length && (soon.length || queue.length || later.length)) {
    const w = idle.pop(), job = !soon.length && queue.shift() || trialJob();
    w.ask(job.m).then(job.done, job.lost).finally(() => { idle.push(w); pump(); });
  }
  // The scout has nothing to do while What if is open, so it helps, one short job at a time.
  if (!helping && !asking && (soon.length || later.length)) {
    const job = trialJob();
    helping = true;
    scout.ask(job.m).then(job.done, job.lost).finally(() => { helping = false; pump(); });
  }
}

/* ---------- the spot, one at a time, newest first ---------- */
let asking = false, next = null;
export function solveSpot(m, done) {
  next = { m, done };
  if (!asking) follow();
}
function follow() {
  if (!next) return;
  const { m, done } = next;
  next = null; asking = true;
  Promise.all(Object.entries(m.P).map(([ball, P]) => scout.ask({ type: "spot", P, x: m.x, y: m.y }).then(d => [ball, d])))
    .then(list => done(Object.fromEntries(list)), () => {}).finally(() => { asking = false; follow(); });
}
export const askScout = m => scout.ask(m);

/* ---------- one setting at many values ---------- */
/* Answers are kept, so a setting that was open before, or a value many of them share, is there at once. */
const known = new Map(), asked = new Map(), PARTS = 12, GRID = 9;
function keep(key, out) { known.set(key, out); if (known.size > 8000) known.delete(known.keys().next().value); }
function want(key, m, list, done) {
  if (known.has(key)) { done(known.get(key)); return; }
  const a = asked.get(key) || { key, m, then: [], sent: false };
  a.then.push(done);
  asked.set(key, a);
  if (!a.sent) list.push(a);
}
/* Tries engine settings, in order. onField(i, share of the field at each level) and onSpot(i, chance at
   spot) run as answers come in. The field is worked out in parts, so every worker helps with each value.
   first: how many go ahead of maps. next puts these ahead of what's waiting, and keeps it. */
export function tryValues(jobs, spot, { onField, onSpot }, first = jobs.length, next = false) {
  if (!next) dropTrials();
  const now = [], rest = [], keys = jobs.map(P => JSON.stringify(P));
  const field = (P, i) => {
    const at = [0, 0, 0, 0];
    let left = PARTS;
    for (let part = 0; part < PARTS; part++) want(`${keys[i]} ${part}`, { type: "levels", P, step: GRID, part, of: PARTS }, i < first ? now : rest, out => {
      out.forEach((k, level) => { at[level] += k; });
      if (!--left) { const n = at.reduce((a, b) => a + b); onField(i, at.map(k => k / n)); }
    });
  };
  const here = (P, i) => want(`${keys[i]} ${spot.x} ${spot.y}`, { type: "chance", P, x: spot.x, y: spot.y }, now, out => onSpot(i, out));
  // The first value, then one spot for all of them, which is quick, then the field for the others.
  jobs.slice(0, 1).forEach(field); jobs.forEach(here); jobs.forEach((P, i) => i && field(P, i));
  const others = new Set([...now, ...rest]), wait = a => !others.has(a);
  soon = [...new Set(now), ...soon.filter(wait)]; later = [...new Set(rest), ...later.filter(wait)];
  pump();
}
/* Forgets what's waiting. What a worker has started still gets kept. */
export function dropTrials() {
  for (const a of [...soon, ...later]) asked.delete(a.key);
  for (const a of asked.values()) a.then = [];
  soon = []; later = [];
}
