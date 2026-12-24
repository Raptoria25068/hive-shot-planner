// The tables for robot code: what they hold, and that the Java class compiles and gives the planner's own shots.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answer } from "../engine/worker.js";
import { buildCtx, canStand, DEG, evalCell, IN } from "../engine/index.js";
import { defaults, engineSettings, changed } from "../js/settings.js";
import { asFired } from "./helpers.mjs";
import { simulate } from "./reference.mjs";
import { javaName, toCsv, toJava, toJson } from "../js/export.js";

const N = 34, xs = Array.from({ length: N }, (_, i) => 9 + 126 * i / (N - 1));
function mapOf(set) {
  const P = Object.values(engineSettings({ ...defaults(), ...set }))[0], pts = new Float32Array(N * N * 2);
  xs.forEach((y, j) => xs.forEach((x, i) => { pts[2 * (j * N + i)] = x; pts[2 * (j * N + i) + 1] = y; }));
  return { xs, n: N, P, data: answer.map({ P, pts }) };
}
const map = mapOf({ exitFwd: 4 }), c = buildCtx(map.P), stands = (x, y) => canStand(c, x * IN, y * IN);

test("CSV: one line for each spot a robot fits, with no shot where none scores", () => {
  const [head, ...lines] = toCsv(map, stands).trim().split("\n"), rows = lines.map(l => l.split(","));
  assert.equal(head, "x_in,y_in,chance,level,hood_deg,flywheel_rpm,heading_deg,flight_s");
  assert.equal(rows.length, xs.flatMap(y => xs.filter(x => stands(x, y))).length);
  for (const r of rows) { assert.equal(r.length, 8); const hit = +r[2] >= 0.2; assert.equal(r[4] !== "", hit); assert.equal(r[3] === "too unlikely", !hit); if (hit) assert.ok(+r[6] >= 0 && +r[6] <= 360); }
});
test("JSON: says what it's for and matches the engine", () => {
  const d = JSON.parse(toJson(map, stands, changed({ ...defaults(), exitFwd: 4 }), "pollen"));
  assert.deepEqual([d.hive, d.raisedCell, d.ball, d.settings], ["red", "audience", "pollen", { exitFwd: 4 }]);
  for (const s of d.spots.filter((_, i) => i % 97 === 0)) { const e = evalCell(c, s.x * IN, s.y * IN); assert.ok(Math.abs(e.chance - s.chance) < 0.02, `${s.x}, ${s.y}`); }
});

const bin = p => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", p) : p);
let java = true; try { execFileSync(bin("javac"), ["-version"], { stdio: "ignore" }); } catch { java = false; }
test("Java: compiles, and the shots it gives between table points go in as often as it says", { skip: java ? false : "needs javac, on the PATH or in JAVA_HOME" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-java-")), name = javaName(map, "pollen");
  try {
    const spots = []; for (let y = 10.3; y < 134; y += 9.7) for (let x = 11.1; x < 134; x += 10.9) if (stands(x, y)) spots.push([x, y]);
    writeFileSync(join(dir, name + ".java"), toJava(map, stands, "pollen"));
    writeFileSync(join(dir, "Ask.java"), `class Ask { public static void main(String[] a) { double[][] at = {${spots.map(s => `{${s}}`)},{-50,20},{Double.NaN,20}};
      for (double[] p : at) System.out.println(${name}.chance(p[0], p[1]) + "," + ${name}.hood(p[0], p[1]) + "," + ${name}.rpm(p[0], p[1]) + "," + ${name}.heading(p[0], p[1])); } }`);
    execFileSync(bin("javac"), ["-Xlint:all", "-Werror", "--release", "8", "-Xlint:-options", "-d", dir, join(dir, name + ".java"), join(dir, "Ask.java")]);
    const out = execFileSync(bin("java"), ["-Xshare:auto", "-cp", dir, "Ask"]).toString().trim().split("\n").map(l => l.split(",").map(Number));
    assert.ok(out.at(-1).every(Number.isNaN) && out.at(-2).every(Number.isNaN), "off the field is NaN");
    // The spots it answers for, flown with random errors by the separate simulator in reference.mjs.
    const got = spots.map((p, i) => [...p, ...out[i]]).filter(r => !Number.isNaN(r[2]));
    assert.ok(got.length > 40, `${got.length} spots`);
    for (const [x, y, chance, hood, rpm, heading] of got.filter((_, i) => i % 4 === 0)) {
      const own = asFired(c, evalCell(c, x * IN, y * IN), x, y), { share } = simulate(map.P, { ...own, hood: hood * DEG, rpm, heading: heading * DEG }, 400, x + y);
      assert.ok(Math.abs(share - chance) < 0.12, `(${x}, ${y}): says ${chance}, really ${share}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
