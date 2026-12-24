// Settings, undo, share links and files. Anything from outside is cleaned before it's used.
import test from "node:test";
import assert from "node:assert/strict";
import { buildCtx, evalCell, IN, KEEP_OUTS } from "../engine/index.js";

const kept = new Map();
globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
globalThis.location = { origin: "https://example.test", pathname: "/hive/" };
const S = await import("../js/settings.js"), T = await import("../js/store.js"), { fromOld, fromOldSaved } = await import("../js/legacy.js");
const { state } = T, fresh = () => { T.setAll({}); T.change(s => { s.spot = { x: 60, y: 24 }; }); T.endRun(); };
const oldLink = (cfg, part = "cfg") => `#${part}=` + Buffer.from(JSON.stringify(cfg)).toString("base64url");

test("every number has limits, a step and a default inside them", () => {
  for (const f of Object.values(S.FIELDS)) if (f.kind === "number") {
    assert.ok(f.lo < f.hi && f.step > 0, f.k);
    assert.ok(f.def === null ? f.auto : f.def >= f.lo && f.def <= f.hi, f.k);
    assert.ok(f.label && f.label.length <= 28, f.label);
  }
});
test("a choice that isn't listed falls back to the default", () => {
  const v = S.cleanAll({ hive: "red */ static {} /*", raised: "far", lead: "yes" });
  assert.deepEqual(v, { hive: "red", raised: "far", lead: true });
});
test("numbers outside the limits stop at them, and junk becomes the default", () => {
  const v = S.cleanAll({ burstN: "1000000000", wheelD: 0, launchH: -5, inertia: "1e99", cd: "abc", eff: NaN, rot: Infinity, rpmTop: null, gear: [2], motors: 2.4 });
  assert.deepEqual(v, { burstN: 4, wheelD: 2, launchH: 4, inertia: 100, cd: 0.45, eff: 85, rot: 0, rpmTop: null, gear: 1, motors: 2 });
});
test("unknown names and things that aren't settings are left out", () => {
  for (const bad of [5, null, "cfg", ["x"], JSON.parse('{"__proto__": {"hive": "blue"}, "constructor": 1, "nope": 1}')]) assert.deepEqual(S.cleanAll(bad), {});
});
test("every value that can be set works in the engine", () => {
  const spot = { x: 60 * IN, y: 24 * IN };
  for (const f of Object.values(S.FIELDS)) for (const x of f.kind === "pick" ? f.options.map(o => o[0]) : [f.lo, f.hi]) for (const P of Object.values(S.engineSettings({ ...S.defaults(), speed: 20, [f.k]: x }))) {
    const { chance } = evalCell(buildCtx(P), spot.x, spot.y);
    assert.ok(chance >= 0 && chance <= 1, `${f.k} ${x}: ${chance}`);
  }
});
test("spin goes either way, and as hard as the second wheel makes it", () => {
  const roll = change => buildCtx(S.engineSettings({ ...S.defaults(), ...change }).pollen).roll;
  assert.ok(roll({}) > 0 && roll({ spinDir: "top" }) < 0);
  assert.ok(roll({ topRatio: -40 }) > 2 * roll({}) && roll({ topRatio: -40, spinDir: "top" }) < 2 * roll({ spinDir: "top" }));
  assert.deepEqual(S.cleanAll({ topRatio: -80, mu: 3, spinDir: "side" }), { topRatio: -50, mu: 1, spinDir: "back" });
});

test("the lowest and highest hood angles work either way round", () => {
  assert.deepEqual(S.engineSettings({ ...S.defaults(), hoodLo: 70, hoodHi: 40 }).pollen.hood, { mode: "range", lo: 40, hi: 70 });
});

test("a step lands on round numbers, in inches and in centimeters", () => {
  const f = S.FIELDS.launchH;
  assert.equal(S.nudge(f, 14.2, 1, false), 14.5); assert.equal(S.nudge(f, 14.2, -1, false), 14);
  assert.equal(S.show(f, S.nudge(f, 14, 1, true), true), "36"); assert.equal(S.nudge(f, 29, 1, false), 29);
  assert.ok(Math.abs(S.read(f, "35,56", true) - 14) < 1e-9);
});

test("undo puts back exactly what was there, and redo what came after", () => {
  fresh();
  const seen = [JSON.stringify(state)];
  for (const go of [() => T.set("launchH", 17), () => T.set("ball", "both"), () => T.tipHive(), () => T.change(s => { s.spot = { x: 100.5, y: 30 }; }), () => T.change(s => { s.shots[0].measured = 90; }), () => T.setAll({ hoodMode: "fixed" }), () => T.set("robotSize", 12)]) { T.endRun(); go(); seen.push(JSON.stringify(state)); }
  for (let i = seen.length - 2; i >= 0; i--) { T.undo(); assert.equal(JSON.stringify(state), seen[i]); }
  for (let i = 1; i < seen.length; i++) { T.redo(); assert.equal(JSON.stringify(state), seen[i]); }
});
test("one drag is one undo, and a change that changes nothing isn't one", () => {
  fresh();
  const before = JSON.stringify(state);
  for (let x = 61; x < 80; x++) T.change(s => { s.spot = { x, y: 24 }; }, "spot");
  T.endRun(); T.set("launchH", 14);
  T.undo(); assert.equal(JSON.stringify(state), before);
});
test("a drag that stops for a while and goes on is still one undo", t => {
  fresh();
  const before = JSON.stringify(state);
  let now = Date.now(); t.mock.method(Date, "now", () => now);
  T.startRun();
  for (let x = 61; x < 70; x++) { now += 2000; T.change(s => { s.spot = { x, y: 24 }; }, "spot"); }
  T.endRun(); T.undo(); assert.equal(JSON.stringify(state), before);
});
test("tipping twice changes nothing, and the other HIVE stays put", () => {
  const v = S.defaults(), once = S.tipped(v), other = q => S.engineSettings(q).pollen, up = q => (q.otherRaised === "same" ? q.raised : q.raised === "far" ? "aud" : "far");
  assert.deepEqual(S.tipped(once), v); assert.notEqual(other(once).raised, other(v).raised); assert.equal(up(once), up(v));
});

test("the robot is always somewhere it fits, even after it grows", () => {
  const inside = (p, size) => p.x < size / 2 - 0.01 || p.y < size / 2 - 0.01 || p.x > 144 - size / 2 + 0.01 || p.y > 144 - size / 2 + 0.01 || KEEP_OUTS.some(([x, y, w, d]) => Math.abs(p.x - x) < (w + size) / 2 - 0.01 && Math.abs(p.y - y) < (d + size) / 2 - 0.01);
  for (const size of [10, 14, 18]) for (let x = -20; x <= 170; x += 5) for (let y = -20; y <= 170; y += 5) assert.ok(!inside(T.fits(x, y, size), size), `${x}, ${y} at ${size}`);
  fresh(); T.set("robotSize", 10); T.change(s => { s.spot = { x: 5, y: 60 }; }); T.set("robotSize", 18);
  assert.ok(!inside(state.spot, 18), JSON.stringify(state.spot)); T.undo(); assert.deepEqual(state.spot, { x: 5, y: 60 });
});

test("a share link opens the same settings and spot", () => {
  T.setAll({ launchH: 17.5, hive: "blue", rpmTop: 4000, ball: "both" }); T.change(s => { s.spot = { x: 100.25, y: 30 }; });
  const link = T.shareLink(), got = T.readLink(link.slice(link.indexOf("#")));
  assert.deepEqual(got.vals, state.vals); assert.deepEqual(got.spot, state.spot); assert.deepEqual(got.lost, []);
});
test("a settings file opens the same plan", () => {
  T.setAll({ launchH: 12, ballD: 3 }); T.change(s => { s.shots = [{ hood: 50, rpm: 2500, kind: "wall", dist: 48, measured: 40 }]; });
  const got = T.readFile(T.settingsFile());
  assert.deepEqual({ vals: got.vals, spot: got.spot, shots: got.shots }, JSON.parse(JSON.stringify(state)));
});
test("damaged links and other people's files are turned away", () => {
  for (const bad of ["", "#plan=", "#plan=abc", "#plan=" + "A".repeat(5000), "#other=eyJ9", "#plan=bnVsbA", undefined]) assert.equal(T.readLink(bad), null, String(bad).slice(0, 20));
  for (const bad of ['{"a":1}', "[]", "5", "null"]) assert.throws(() => T.readFile(bad));
  assert.deepEqual(T.readLink(oldLink({ set: { hive: "<img>", nope: 1 }, at: ["x", 5] }, "plan")), { vals: S.defaults(), spot: null, ask: null, lost: [] });
});

test("links from the old page still open", () => {
  const read = cfg => T.readLink(oldLink(cfg));
  // Nothing changed meant the old page's own defaults: NECTAR, three in a row, far CELL.
  let v = read({}).vals; assert.equal(v.ball, "nectar"); assert.equal(v.burstN, 3); assert.equal(v.raised, "far"); assert.equal(v.rpmTop, null);
  v = read({ hood: "55", rpm: "2500-4000", raised: "aud", ballType: "mixed", topRatio: 0.5, burstGap: 400, burstN: 6 }).vals;
  assert.deepEqual([v.hoodMode, v.hoodAt, v.rpmMode, v.rpmTop, v.raised, v.ball, v.topRatio, v.burstGap, v.burstN], ["fixed", 55, "range", 4000, "aud", "both", 50, 0.4, 4]);
  v = read({ hood: "40-70", rpm: "3000" }).vals; assert.deepEqual([v.hoodLo, v.hoodHi, v.rpmMode, v.rpmAt], [40, 70, "fixed", 3000]);
});
test("old ± settings keep their meaning when the old page counted three spreads", () => {
  const { vals } = fromOld({ kSigma: 3, eHood: 1.5, eRpm: 30 });
  assert.equal(vals.eHood, 1); assert.equal(vals.eRpm, 20);
});
test("old air density goes into drag and lift", () => {
  const { vals } = fromOld({ rhoAir: 1.0, cd: 0.6 }); assert.ok(Math.abs(vals.cd - 0.5) < 1e-9); assert.ok(Math.abs(vals.lift - 1 / 1.2) < 1e-3);
});
test("an old opening height becomes how much higher the HIVE sits", () => assert.equal(fromOld({ mouthZ: 55 }).vals.hiveUp, 1.5));
test("an old \"find it for me\" opens What if, and settings that are gone are named", () => {
  assert.equal(fromOld({ launchH: "" }).ask, "launchH"); assert.equal(fromOld({ launchH: "10-20" }).ask, "launchH"); assert.equal(fromOld({}).ask, null);
  assert.deepEqual(fromOld({ recover: 900, tilt: 25 }).lost.sort(), ["HIVE tilt", "flywheel recovery"]);
});
test("junk in an old link does no harm", () => {
  for (const bad of [5, null, [], "x", { launchH: {}, hood: [1], rpm: "9e99", hive: "green", __proto__: { a: 1 } }]) { const { vals } = fromOld(bad); assert.deepEqual(vals, { ...S.defaults(), ...S.cleanAll(vals) }); }
});
test("what this browser saved on the old page carries over, and untouched settings take the new defaults", () => {
  assert.deepEqual(fromOldSaved({ launchH: 14, ballType: "nectar", cd: 0.5 }), S.defaults());
  const v = fromOldSaved({ launchH: "11", cd: 0.5, ballType: "nectar" }); assert.equal(v.launchH, 11); assert.equal(v.cd, 0.45); assert.equal(v.ball, "pollen");
});
test("presets save what was changed", () => {
  T.setAll({ launchH: 16, motor: "rev" }); T.savePreset("Comp bot"); assert.deepEqual(T.presets(), { "Comp bot": { launchH: 16, motor: "rev" } });
  T.deletePreset("Comp bot"); assert.deepEqual(T.presets(), {});
  for (const [name, set] of Object.entries(S.PRESETS)) assert.deepEqual(S.cleanAll(set), set, name);
});
