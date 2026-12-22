/* Tables for robot code, from the finished map: CSV, JSON, and a Java class that looks up any spot. */
import { AT, PER, WHYS } from "../engine/index.js";
import { LEVEL_NAMES, levelOf } from "./layers.js";

/* map: one ball's { xs, n, data, P }. stands(x, y): whether a robot fits there. */
function table(map, stands) {
  const { xs, n, data, P } = map, rows = [], at = (i, j, k) => data[(j * n + i) * PER + k];
  const aim = [P.hive === "red" ? 72 - 12.75 : 72 + 12.75, 72 + (P.raised === "far" ? 1 : -1) * 18.58];   // over the open end of the CELL
  const deg = r => r * 180 / Math.PI, turn = d => ((d + 540) % 360) - 180;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const chance = at(i, j, AT.chance), hit = chance >= 0.2, heading = deg(at(i, j, AT.heading));
    if (!(chance === chance)) continue;
    rows.push({ i, j, x: xs[i], y: xs[j], fits: stands(xs[i], xs[j]), chance, score: hit ? chance : NaN, hood: hit ? at(i, j, AT.hood) : NaN, rpm: hit ? at(i, j, AT.rpm) : NaN, heading: hit ? (heading + 360) % 360 : NaN,
      lead: hit ? turn(heading - deg(Math.atan2(aim[1] - xs[j], aim[0] - xs[i]))) : NaN, time: hit ? at(i, j, AT.time) : NaN, why: hit ? "" : WHYS[at(i, j, AT.why)] });
  }
  return { xs, n, P, rows, aim };
}
const num = (v, d) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null), text = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : "");
const stamp = () => new Date().toISOString().slice(0, 10);
const SIDE = { far: "far", aud: "audience" };

export function toCsv(map, stands) {
  const { rows } = table(map, stands);
  return ["x_in,y_in,chance,level,hood_deg,flywheel_rpm,heading_deg,flight_s", ...rows.filter(r => r.fits).map(r => [text(r.x, 2), text(r.y, 2), text(r.chance, 4), LEVEL_NAMES[levelOf(r.chance)].toLowerCase(), text(r.hood, 2), text(r.rpm, 0), text(r.heading, 2), text(r.time, 3)].join(","))].join("\n") + "\n";
}
export function toJson(map, stands, settings, ball) {
  const { rows, P } = table(map, stands);
  return JSON.stringify({
    tool: "HIVE Shot Planner", made: stamp(), hive: P.hive, raisedCell: SIDE[P.raised], ball, settings,
    about: "Robot-center spots in inches from the red, audience-side corner: x toward blue, y away from the audience. Heading 0 faces blue, 90 faces away from the audience. chance is the share of balls that go in. No hood, rpm or heading where that is under 0.2.",
    spots: rows.filter(r => r.fits).map(r => ({ x: num(r.x, 2), y: num(r.y, 2), chance: num(r.chance, 4), hood: num(r.hood, 2), rpm: num(r.rpm, 0), heading: num(r.heading, 2), flight: num(r.time, 3) })),
  }, null, 1);
}
export const javaName = (map, ball) => `HiveShots${map.P.hive === "red" ? "Red" : "Blue"}${map.P.raised === "far" ? "Far" : "Audience"}${ball === "nectar" ? "Nectar" : "Pollen"}`;
export function toJava(map, stands, ball) {
  const { xs, n, P, rows, aim } = table(map, stands), name = javaName(map, ball);
  const grid = (k, d) => { const g = Array.from({ length: n }, () => Array(n).fill("NaN")); for (const r of rows) if (Number.isFinite(r[k])) g[r.j][r.i] = r[k].toFixed(d); return "{\n" + g.map(q => "    {" + q.join(", ") + "}").join(",\n") + "\n  }"; };
  return `/**
 * Hood, flywheel and heading for shots into the ${P.hive} HIVE with its ${SIDE[P.raised]} CELL up, shooting ${ball.toUpperCase()}.
 * Made ${stamp()} with the HIVE Shot Planner: https://raptoria25068.github.io/hive-shot-planner/
 *
 * Positions are the robot's center in inches from the red, audience-side corner: x toward blue, y away
 * from the audience. Every method returns NaN where fewer than 20 shots in 100 would go in.
 * Check chance() before you shoot.${P.speed || P.rot ? `\n * Only for a robot driving at ${P.speed} in/s and turning at ${P.rot} degrees a second, the way it was set.` : ""}
 */
public final class ${name} {
  private ${name}() {}

  private static final double NaN = Double.NaN;
  private static final double FIRST = ${xs[0].toFixed(4)}, STEP = ${(xs[1] - xs[0]).toFixed(6)};
  private static final double AIM_X = ${aim[0].toFixed(2)}, AIM_Y = ${aim[1].toFixed(2)};

  /** Hood angle, in degrees above flat. */
  public static double hood(double x, double y) { return look(Hood.TABLE, x, y); }

  /** Flywheel speed to be at before the ball goes in, in rpm. */
  public static double rpm(double x, double y) { return look(Rpm.TABLE, x, y); }

  /** Heading for the shooter, in degrees: 0 faces blue, 90 faces away from the audience. */
  public static double heading(double x, double y) {
    return Math.toDegrees(Math.atan2(AIM_Y - y, AIM_X - x)) + look(Lead.TABLE, x, y);
  }

  /** Share of shots that should go in, 0 to 1. */
  public static double chance(double x, double y) { return look(Chance.TABLE, x, y); }

  /** Reads a table between its points. */
  private static double look(double[][] table, double x, double y) {
    double u = (x - FIRST) / STEP, v = (y - FIRST) / STEP;
    if (!(u >= -0.5 && v >= -0.5 && u <= table.length - 0.5 && v <= table.length - 0.5)) return NaN;
    u = Math.max(0, Math.min(table.length - 1, u));
    v = Math.max(0, Math.min(table.length - 1, v));
    int i = Math.min((int) u, table.length - 2), j = Math.min((int) v, table.length - 2);
    double a = u - i, b = v - j;
    double low = mix(table[j][i], table[j][i + 1], a), high = mix(table[j + 1][i], table[j + 1][i + 1], a);
    return mix(low, high, b);
  }
  private static double mix(double p, double q, double f) { return f == 0 ? p : f == 1 ? q : p + f * (q - p); }

  // Rows go up the field, away from the audience. Columns go toward blue. Each table is in a class of its
  // own because Java limits how much one class can set up.
  private static final class Hood { static final double[][] TABLE = ${grid("hood", 2)}; }

  private static final class Rpm { static final double[][] TABLE = ${grid("rpm", 0)}; }

  // Degrees to add to the direction of the open end of the CELL.
  private static final class Lead { static final double[][] TABLE = ${grid("lead", 2)}; }

  private static final class Chance { static final double[][] TABLE = ${grid("score", 3)}; }
}
`;
}

export function download(name, content, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
