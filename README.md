# HIVE Shot Planner

Put your robot on the BIOBUZZ field (FIRST Tech Challenge, 2026-27) and get the hood angle, flywheel speed and heading that score, and how often they will.

**Open it: https://raptoria25068.github.io/hive-shot-planner/**

![The planner: a field map colored by how often a shot goes in, with the shot for the robot's spot beside it](og.jpg)

Made by FTC team [Raptoria 25068](https://raptoriaftc.com/).

## What it does

- Plan: drag the robot around. The map shows how often a shot goes in from every spot, and the Shot part shows what to set, how far off you can be, and what throws it off most.
- What if: try one setting across its range and see how much more of the field it opens up.
- Match: the quickest spots to TIP the HIVE from, and how many TIPS that makes.
- Test shots: shoot a few balls, measure where they go, and the planner matches your shooter.

You can also watch a shot in 3D, with every ball bouncing around inside the CELL until it settles, compare two setups on the map, share a plan as a link, and save the whole map as CSV, JSON or a Java class for your robot code.

Green spots are Guaranteed: at least 99.7% of shots go in. Yellow is Likely (70% or more) and orange is Possible (20% or more).

## How it works

The ball flies in 3D with gravity, drag and lift from its spin, in steps of 8 ms. Pick backspin or topspin. A second wheel turning backward adds more of either, up to three times as much. Each ball slows the flywheel, and the motor brings it back up before the next one.

The HIVES, the frame and the keep-outs come from Section 9 of the Competition Manual (TU06). The ball has to miss both HIVES and the frame, go through the opening of your raised CELL, and stay in after it bounces. Spin matters there: when a ball touches a panel, friction trades some of its spin for speed. Backspin tends to pull it back toward the opening, and topspin sends it deeper. Close to the HIVE, the planner aims to one side of the opening so the ball doesn't clip a CELL on its way up.

The chance comes from how far off things get: hood, aim, flywheel, ball to ball, position, drag. Every ± covers 19 shots in 20. The planner works out where those errors send the ball, and how much of that spread fits through the opening. Then it flies and bounces a few hundred of those balls to count how many stay in.

## How far to trust it

The tests fly thousands of shots with random errors in a second simulator, written separately from the first. We compared the two at 234 spots, with backspin, topspin, heavy spin, no spin, both balls and a moving robot. Where the planner says Guaranteed, at least 99% of the shots went in. Elsewhere it was usually within 3 points, and never more than 7 off.

The search for the best hood angle isn't perfect either. Where balls bounce back out, another angle can be up to about 4 points better than the one shown, or 8 with heavy backspin. The Java class blends the shots around your robot, and between them its chance can be up to about 12 points off.

Both simulators share the same guesses about the real world. Nobody has published drag or lift for POLLEN and NECTAR, so those start from wind-tunnel numbers for pickleballs. The sizes of the rim and the frame's tubes are read off the manual's drawings. Nobody has published how these balls bounce or grip on a CELL either. Bounce (0.5) and Grip (0.25) are our guesses, and they decide how many balls come back out. The help beside each one shows how to measure yours. Take test shots before you count on it.

## Run it yourself

It's a static site with no build step:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/. Opening `index.html` straight from disk doesn't work, because browsers block web workers there.

## Visit counts

Our page counts visits with Cloudflare Web Analytics. It uses no cookies and never gets your plan or settings. Copies you run yourself count nothing.

## Tests

With Node.js 22 or newer:

```
node --test test/*.test.mjs
```

One test compiles the Java class, and is skipped if you don't have `javac`.

## What's where

| Path | What it is |
|------|----------|
| `engine/` | The shot model. No page code, so it runs in a web worker and in Node |
| `engine/hive.js`, `engine/tumble.js` | The HIVES and bounces inside a CELL, and whole rows of balls to watch in 3D |
| `engine/season.js` | Everything from the manual: sizes, places, balls, points |
| `js/app.js` | Puts the page together |
| `js/settings.js` | Every setting, its limits and its presets |
| `js/store.js`, `js/legacy.js` | What the page remembers, undo, and links, including old ones |
| `js/field.js`, `js/side.js`, `js/view3d.js` | The map, the side view and 3D |
| `js/shot.js`, `js/whatif.js`, `js/match.js`, `js/tests.js` | The parts beside them and the other sections |
| `js/export.js` | CSV, JSON and Java |
| `test/reference.mjs` | The second simulator |
| `vendor/` | three.js r170, loaded when 3D opens |

## License

MIT, see [LICENSE](LICENSE). three.js is MIT-licensed by its authors ([vendor/three.LICENSE](vendor/three.LICENSE)). The Roboto font ([fonts/ROBOTO-LICENSE.txt](fonts/ROBOTO-LICENSE.txt)) and the Material icons are by Google, under Apache 2.0.

BIOBUZZ and FIRST Tech Challenge are trademarks of FIRST. This is a team-made tool, not affiliated with or endorsed by FIRST.
