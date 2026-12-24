/* Puts the page together: the parts, what each section shows, and what runs when something changes. */
import { buildCtx, canStand, geometry, IN } from "../engine/index.js";
import { $, BASICS, button, canAct, closeFloat, dropdown, float, fold, GROUPS, h, icon, iconButton, onFold, paintRows, row, segmented, toast } from "./controls.js";
import { compare, comparing, currentMaps, redraw, showBall, showGeometry, showLayer, showMaps, showSpot } from "./field.js";
import { LAYERS, SECTION_LAYERS } from "./layers.js";
import { changed, defaults, engineSettings, PRESETS, tipped } from "./settings.js";
import { fresh, freshBall, initShot, pickHarder, shownBall, shownSpot, showShot, waiting } from "./shot.js";
import { drawSide, replay, sideGeometry, sideSpot, watchBall } from "./side.js";
import { askScout, onFail, solveMaps, solveSpot } from "./solver.js";
import { canRedo, canUndo, deletePreset, onChange, open, prefs, presets, readFile, readLink, redo, savePrefs, savePreset, setAll, settingsFile, shareLink, state, tipHive, undo } from "./store.js";
import { matchInputs, matchPlan } from "./match.js";
import * as whatIf from "./whatif.js";
import * as tests from "./tests.js";
import { download, javaName, toCsv, toJava, toJson } from "./export.js";

const SECTIONS = [["plan", "Plan"], ["whatif", "What if"], ["match", "Match"], ["shots", "Test shots"]];
let done = false, layerBtn = null, compareBtn = null, undoBtn = null, redoBtn = null;

/* ---------- working things out ---------- */
function passes() {
  const now = engineSettings(state.vals), list = Object.entries(now).map(([key, P]) => ({ key, P }));
  if (prefs.section === "match") for (const [key, P] of Object.entries(engineSettings(tipped(state.vals)))) list.push({ key: key + "+", P });
  return list;
}
let queued = 0, solvedFor = "";
/* One map run per frame at most, however fast a setting is changing. */
function solve() {
  const list = passes(), key = JSON.stringify(list);
  if (key === solvedFor) return;
  solvedFor = key; done = false;
  if (prefs.section === "match") waiting();
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => solveMaps(list, (maps, rough, ms) => {
    done = !rough;
    showMaps(maps, rough);
    if (done) { document.documentElement.dataset.mapMs = ms.toFixed(0); if (prefs.section === "match") plan(); }
  }));
}
let geomKey = "";
function shape() {
  const P = Object.values(engineSettings(state.vals))[0], key = [P.hive, P.raised, P.otherRaised, P.hiveUp].join();
  if (key === geomKey) return;
  geomKey = key;
  const g = geometry(buildCtx(P));
  shape.now = g; showGeometry(g); sideGeometry(g);
}
function aim() {
  if (prefs.section === "plan") waiting();
  solveSpot({ P: engineSettings(state.vals), ...state.spot }, all => {
    if (Object.keys(engineSettings(state.vals)).some(ball => !all[ball])) return;     // asked before the ball was changed
    pickHarder(all); lastSpots = all; spotShown();
  });
}
let lastSpots = null;
function spotShown() {
  if (!lastSpots || !lastSpots[shownBall()]) return;
  const d = lastSpots[shownBall()];
  showSpot(d); sideSpot(d);
  if (prefs.section === "plan") showShot(lastSpots);
}
function plan() {
  const m = currentMaps();
  if (!m || !Object.keys(m).some(k => k.endsWith("+"))) return;
  fresh();
  $("right").replaceChildren(h("div", { class: "part-head" }, h("h2", {}, "Plan")), matchPlan(m, stands(m)));
  showLayer(prefs.matchLayer);
}
/* Whether a robot fits at a spot, for these maps. */
const stands = maps => { const c = buildCtx(Object.values(maps)[0].P); return (x, y) => canStand(c, x * IN, y * IN); };

/* ---------- actions ---------- */
async function doReplay() {
  const d = shownSpot();
  if (!d?.path) return;
  const P = engineSettings(state.vals)[shownBall()];
  replay((await fired(d)).balls[0], d.time, P.ballD / 2);
}
/* Every ball in the row, from the shooter to where it comes to rest. */
const fired = d => askScout({ type: "row", P: engineSettings(state.vals)[shownBall()], x: d.x, y: d.y });
async function open3d() {
  const d = shownSpot(), [m, row] = await Promise.all([import("./view3d.js"), d?.path ? fired(d) : null]);
  m.open3d($("view3d"), shape.now, d, row);
}
async function share() {
  const link = shareLink();
  try { await navigator.clipboard.writeText(link); toast("Link copied. It opens with these settings and this spot."); }
  catch { float(shareBtn, "tip", [h("div", { style: "margin-bottom:6px" }, "Copy this link:"), h("input", { value: link, readonly: true, style: "width:240px", onfocus: e => e.target.select() })]); }
}
function toggleCompare() {
  if (!comparing() && !done) { toast("Wait for the map to finish"); return; }
  compare(!comparing());
  compareBtn.setAttribute("aria-pressed", String(comparing()));
  if (comparing()) toast("Now change a setting. The map shows what gets better or worse.");
}
const save = (name, text, type) => { download(name, text, type); toast(`Saved ${name}`); };
function exportItems() {
  const maps = currentMaps();
  const each = make => () => { if (!done) { toast("Wait for the map to finish"); return; } for (const b of Object.keys(engineSettings(state.vals))) make(maps[b], b); };
  const name = (m, b) => `hive-shots-${m.P.hive}-${m.P.raised === "far" ? "far" : "audience"}-${b}`;
  return [{ head: "The whole map, for robot code" }, { label: "Java class", run: each((m, b) => save(javaName(m, b) + ".java", toJava(m, stands(maps), b))) }, { label: "CSV table", run: each((m, b) => save(name(m, b) + ".csv", toCsv(m, stands(maps)), "text/csv")) }, { label: "JSON", run: each((m, b) => save(name(m, b) + ".json", toJson(m, stands(maps), changed(state.vals), b), "application/json")) },
    { head: "This plan" }, { label: "Settings file", run: () => save("hive-planner-settings.json", settingsFile(), "application/json") }];
}
function presetItems() {
  const mine = presets(), load = vals => { setAll(vals); toast("Loaded. Undo brings your settings back."); };
  const name = h("input", { placeholder: "Name", "aria-label": "Preset name", maxlength: 40 }), saveIt = () => { const n = name.value.trim(); if (n) { savePreset(n); closeFloat(); toast(`Saved "${n}"`); } };
  name.addEventListener("keydown", e => { if (e.key === "Enter") saveIt(); });
  return [{ head: "Start from" }, { label: "Defaults", run: () => load({}) }, ...Object.entries(PRESETS).map(([label, v]) => ({ label, run: () => load(v) })),
    Object.keys(mine).length ? { head: "Yours" } : null, ...Object.entries(mine).map(([label, v]) => h("div", { style: "display:flex" }, h("button", { type: "button", role: "menuitem", onclick: () => { closeFloat(); load(v); } }, label), h("button", { type: "button", role: "menuitem", style: "width:30px", title: `Delete "${label}"`, "aria-label": `Delete ${label}`, onclick: () => { deletePreset(label); closeFloat(); toast(`Deleted "${label}"`); } }, icon("close", 14)))),
    { head: "Save these settings" }, h("div", { class: "askname" }, name, button("Save", saveIt)), { label: "Open a settings file", run: () => $("file").click() }];
}
function opened(got, what) {
  open(got);
  if (got.ask) { whatIf.ask(got.ask); go("whatif"); }
  toast(got.lost?.length ? `${what} It's from an older version, so this didn't carry over: ${got.lost.join(", ")}.` : what);
}
$("file").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try { opened(readFile(await f.text()), "Settings opened."); } catch { toast("That isn't a planner settings file"); }
});

/* ---------- top bar and rail ---------- */
let shareBtn = null, themeBtn = null;
function setTheme(t) {
  prefs.theme = t; savePrefs(); document.documentElement.className = t;
  document.querySelector("meta[name=theme-color]").content = t === "dark" ? "#0f172a" : "#ffffff";
  themeBtn.replaceChildren(icon(t === "dark" ? "sun" : "moon")); themeBtn.title = themeBtn.dataset.title = t === "dark" ? "Light theme" : "Dark theme"; themeBtn.setAttribute("aria-label", themeBtn.title);
  redraw(); drawSide(); if (prefs.section === "whatif") whatIf.draw(); if (prefs.section === "shots") tests.draw();
}
/* Words on a wide screen, a picture on a phone. */
const named = (pic, label) => [h("span", { class: "words" }, label), h("span", { class: "pic" }, icon(pic))];
function buildTop() {
  undoBtn = iconButton("undo", "Undo (Ctrl+Z)", undo); redoBtn = iconButton("redo", "Redo (Ctrl+Shift+Z)", redo);
  shareBtn = button(named("share", "Share"), share, { title: "Copy a link to this plan", "aria-label": "Share", "aria-expanded": "false" });
  themeBtn = iconButton("sun", "Light theme", () => setTheme(prefs.theme === "dark" ? "light" : "dark"));
  const keys = iconButton("keys", "Keys", () => float(keys, "keys", h("dl", {}, [["← → ↑ ↓", "Move the robot 1 in, or 6 with Shift"], ["T", "Tip the HIVE"], ["C", "Compare"], ["R", "Replay the shot"], ["1 to 4", "Go to a section"], ["Ctrl Z", "Undo"], ["Ctrl Shift Z", "Redo"], ["↑ ↓ in a box", "Step the number, or scroll over it"]].map(([k, t]) => [h("dt", {}, h("kbd", {}, k)), h("dd", {}, t)]))));
  keys.classList.add("long");
  const gear = iconButton("gear", "Units", () => float(gear, "tip", [h("div", { class: "row" }, h("span", { class: "name" }, "Lengths"), h("div", { class: "ctl" }, unitSeg)), h("div", { class: "row" }, h("span", { class: "name" }, "Measured from"), h("div", { class: "ctl" }, fromSeg))]));
  const flip = (k, seg) => v => { prefs[k] = v; savePrefs(); seg().paint(v); paintRows(); drawSide(); redraw(); spotShown(); if (prefs.section === "match") plan(); if (prefs.section === "whatif") whatIf.draw(); if (prefs.section === "shots") tests.draw(); };
  const unitSeg = segmented("Lengths", [[false, "in"], [true, "cm"]], prefs.cm, flip("cm", () => unitSeg)), fromSeg = segmented("Measured from", [[false, "Corner"], [true, "Center"]], prefs.center, flip("center", () => fromSeg));
  $("top").append(h("h1", {}, "HIVE Shot Planner"), dropdown(named("presets", "Presets"), presetItems, { "aria-label": "Presets" }), h("span", { class: "gap" }), undoBtn, redoBtn, shareBtn, dropdown(named("export", "Export"), exportItems, { "aria-label": "Export" }), keys, gear, themeBtn);
  $("rail").append(...SECTIONS.map(([id, label]) => h("button", { type: "button", "data-s": id, onclick: () => go(id) }, icon(id, 20), label)));
}

/* ---------- sections ---------- */
function buildField() {
  layerBtn = dropdown(h("span"), () => SECTION_LAYERS[prefs.section].map(id => ({ label: LAYERS[id].label, on: id === layerNow(), run: () => { prefs[prefs.section === "match" ? "matchLayer" : "layer"] = id; savePrefs(); layerShown(); } })), { "aria-label": "What the map shows" });
  compareBtn = button("Compare", toggleCompare, { title: "See what a change does to the map", "aria-pressed": "false" });
  $("field-head").append(h("h2", {}, "Field"), h("span", { class: "gap" }), layerBtn, compareBtn, button("Tip the HIVE", tipHive, { title: "Swap which CELL is up" }));
}
const layerNow = () => { const k = prefs.section === "match" ? "matchLayer" : "layer", ok = SECTION_LAYERS[prefs.section] || SECTION_LAYERS.plan; return ok.includes(prefs[k]) ? prefs[k] : ok[0]; };
function layerShown() { layerBtn.firstChild.textContent = LAYERS[layerNow()].label; showLayer(layerNow()); }
function robot() {
  const all = h("div", { class: "body" }, h("div", { class: "basics" }, BASICS.map(row)), GROUPS.filter(g => !g.hidden).map(g => {
    const el = fold(g.id, g.title, () => [g.note ? h("p", {}, g.note) : null, ...g.fields.map(row)], () => { const d = defaults(); return g.fields.filter(f => state.vals[f.k] !== d[f.k]).length; });
    el.dataset.g = g.id;
    return el;
  }));
  return [h("div", { class: "part-head" }, h("h2", {}, "Robot")), all];
}
function go(id) {
  if (comparing()) toggleCompare();
  prefs.section = id; savePrefs(); closeFloat();
  for (const b of $("rail").children) b.dataset.s === id ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  const wide = id === "whatif" || id === "shots";
  for (const k of ["left", "field", "right"]) $(k).hidden = wide;
  $("wide").hidden = !wide; $("main").scrollTop = 0;
  if (id !== "whatif") whatIf.closeWhatIf();
  if (id !== "shots") tests.closeTests();
  if (wide) { $("wide").replaceChildren(); $("wide").setAttribute("aria-label", id === "shots" ? "Test shots" : "What if"); (id === "shots" ? tests.openTests : whatIf.openWhatIf)($("wide")); return; }
  $("left").setAttribute("aria-label", id === "match" ? "Match" : "Robot"); $("right").setAttribute("aria-label", id === "match" ? "Plan" : "Shot");
  if (id === "plan") {
    $("left").replaceChildren(...robot()); $("right").replaceChildren(h("div", { class: "part-head" }, h("h2", {}, "Shot")));
    paintRows(); if (lastSpots) spotShown();
  } else {
    $("left").replaceChildren(h("div", { class: "part-head" }, h("h2", {}, "Match")), matchInputs());
    $("right").replaceChildren(h("div", { class: "part-head" }, h("h2", {}, "Plan")), h("div", { class: "body mute" }, "Working out both CELLS…"));
  }
  layerShown(); solve(); if (id === "match" && done) plan();
}

/* ---------- keys ---------- */
document.addEventListener("keydown", e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== "checkbox", mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && (k === "z" || k === "y") && !e.altKey) { e.preventDefault(); if (typing) e.target.blur(); (k === "y" || e.shiftKey ? redo : undo)(); return; }
  if (typing || mod || e.altKey || $("view3d").open) return;
  if (SECTIONS[+k - 1]) go(SECTIONS[+k - 1][0]);
  else if (k === "t") tipHive();
  else if (k === "r" && prefs.section === "plan") doReplay();
  else if (k === "c" && !$("field").hidden) toggleCompare();
  else if (k.startsWith("arrow") && !$("field").hidden && !e.target.closest("[role=radiogroup], .float, #over")) { $("over").focus({ focusVisible: false }); $("over").dispatchEvent(new KeyboardEvent("keydown", { key: e.key, shiftKey: e.shiftKey, cancelable: true })); e.preventDefault(); }
});

/* ---------- start ---------- */
onFail(msg => { console.error(msg); toast("Something went wrong working that out. Reload the page to try again."); });
onChange(what => {
  canAct(undoBtn, canUndo() ? "" : "Nothing to undo"); canAct(redoBtn, canRedo() ? "" : "Nothing to redo");
  if (what.vals) { freshBall(); paintRows(); shape(); if (!$("field").hidden) solve(); }
  if (what.vals || what.spot) { showSpotMoved(); aim(); }
  if (prefs.section === "match" && what.vals && done) plan();
  if (prefs.section === "whatif" && (what.vals || what.whole)) whatIf.refresh();
  if (prefs.section === "shots") tests.refreshTests();
});
/* The robot moves right away; its shot follows a moment later. */
function showSpotMoved() { showSpot(lastSpots?.[shownBall()] && lastSpots[shownBall()].x === state.spot.x && lastSpots[shownBall()].y === state.spot.y ? lastSpots[shownBall()] : { heading: lastSpots?.[shownBall()]?.heading }); }
onFold(savePrefs);
initShot($("right"), {
  replay: doReplay, open3d, ball: spotShown,
  ask: k => { whatIf.ask(k); go("whatif"); },
});
watchBall(showBall);
buildTop(); buildField();
canAct(undoBtn, "Nothing to undo"); canAct(redoBtn, "Nothing to redo");
const linked = readLink(location.hash);
setTheme(prefs.theme); shape(); go(linked ? "plan" : prefs.section); aim();
if (linked) { history.replaceState(null, "", location.pathname + location.search); opened(linked, "Opened the plan from that link."); }
else if (/#(plan|cfg)=/.test(location.hash)) toast("That link is damaged, so nothing was loaded.");
addEventListener("hashchange", () => { const l = readLink(location.hash); if (l) { history.replaceState(null, "", location.pathname + location.search); opened(l, "Opened the plan from that link."); } });
