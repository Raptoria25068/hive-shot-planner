/* BIOBUZZ facts. Inches from the red, audience-side corner: +x toward blue, +y away from the audience.
   Sizes are from the Competition Manual, Section 9 (TU06), unless a line says otherwise. */
export const IN = 0.0254, DEG = Math.PI / 180, GRAV = 9.80665;

export const FIELD = 144;

export const HIVE = {
  pivotZ: 43.95,          // Figure 9-8
  tilt: 30,               // Figure 9-10
  mouthZ: 53.5,           // bottom of the raised opening, Figure 9-10
  openW: 20, openShoulder: 7.61, openPeak: 14,   // Figure 9-11
  cellGap: 18.84, cellDepth: 12.04,              // Figure 9-9
  hiveSep: 25.5,          // Figure 9-10
  frameW: 49.46, frameD: 38.95,                  // Figure 9-8
  // The manual gives no number for these; read off its scale drawings (Figures 9-10 and 9-11).
  rim: 0.5, crossbarZ: 40, tubeR: 0.75,
  hubR: 0.8,              // the tube and hub under each CELL, from its floor down to twice this
};

/* AndyMark am-5852 and am-5851: 0.091 lb and 0.055 lb. */
export const BALLS = {
  pollen: { ballD: 2.8, ballM: 24.9 },
  nectar: { ballD: 3.6, ballM: 41.3 },
};

/* What a robot up to 18 in tall can't drive into: [x, y, width, depth] about a center. The same boxes
   as RaptDash and raptcore's BiobuzzSeason. The frame's sides stand on a bar, so nothing straddles them. */
export const KEEP_OUTS = [
  [49.5, 72, 5.5, 40], [94.5, 72, 5.5, 40],
  [48, 140.75, 7, 6.5], [140.75, 96, 6.5, 7], [96, 3.25, 7, 6.5], [3.25, 48, 6.5, 7],
];

/* How tall the robot is taken to be, from how high its shooter is: just under the ball, and 18 in at most. */
export const robotTop = launchH => Math.max(4, Math.min(launchH - 1, 18));

/* Centers of the LOADING ZONES, 23 by 11 in (Figure 9-3). */
export const LOADING = { red: [5.5, 108], blue: [138.5, 36] };

/* At the start of a MATCH red's audience CELL is up, and blue's far one (Section 10.3.1). */
export const START_UP = { red: "aud", blue: "far" };

/* Table 10-2. */
export const TIP_POINTS = 20, TIP_RP = [4, 7], MATCH_S = 150, STAGED_NECTAR = 3;
export const MAX_BALLS = 4;   // G407

/* Event Field Setup Guide, Section 12: 8 POLLEN tip a HIVE and 7 don't; 3 NECTAR with 3 POLLEN tip it
   and with 2 don't. By weight that is between 175 g and 199 g, so the middle is used. */
export const TIP_GRAMS = 187;
export const ballsToTip = (ballM, already = 0) => Math.max(1, Math.ceil((TIP_GRAMS - already) / ballM));
