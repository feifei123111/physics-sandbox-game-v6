[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/feifei123111/physics-sandbox-game-v6/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/feifei123111/physics-sandbox-game-v6/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# 💥 Boom Blocks v6

A bright, cheerful 2D physics sandbox that runs entirely in your browser — no
build step, no dependencies, no network. Stack a tower, park a car on a ramp,
pour sand over a little house, then blow it all up and watch the pieces fly.

**New in v6** — the presentation pass. Gameplay, physics, star thresholds and
win conditions are exactly v4's; what changed is the first ten seconds and
how every hit *feels*:

- **A front door.** The game opens on a title screen — the Boom Blocks logo,
  the BUILD · DROP · BLOW UP tagline, a preview card for each of the seven
  challenges, the sandbox pitch and a big Start button — over the live
  warm-up scene, which is already settling behind the card. One click and
  the how-to card takes over, then you play.
- **Hit-stop.** A hard impact freezes the world for 60 ms (75 ms when a
  blast shoves eight or more bodies) while the frame keeps drawing, so the
  hit lands as a held picture: flash hot, blocks mid-squash, shake peaking.
- **Hit flash + squash & stretch.** Bodies near an impact flash white for
  two frames and deform on a stiff spring — flattened by the blow, stretched
  on the rebound, wobbling once before they settle.
- **Floating score text.** When the score bank pays out, the exact points
  rise off the impact point in outlined gold. No invented numbers: the label
  is the real delta the Score just banked.
- **Bigger explosions.** Every blast now throws two shockwave rings — a fast
  white front and a slower orange one behind it — over the flash, the debris
  burst and the camera shake, and the bursts carry a few more flames.
- **Screenshots at the impact frame.** The dossier's four pictures were
  re-shot where the action peaks: a new *castle-blast* scene (two bombs,
  frozen seven frames after the second blast) is the cover; the wrecking
  ball is caught at contact; the sand-and-water panorama pours harder; and
  Tower Rescue's three-star settlement closes the set.

Still aboard from v4: **Tower Rescue is a three-star challenge** (bombs under
the tower's *heart* at 618/662 drop the golden ball to gap 0 — the replay,
the hint and a dedicated self-test check all prove it), and **every challenge
has its own backdrop** — layered ridges everywhere, a builder's crane for
Demolition, fairground bunting for Bullseye and Basket Toss, a river under
the Bridge Test, dusk for the siege, first light for the rescue.

Built for the [make.fun physics sandbox bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).

## Play it

Serve the `game/` folder with any static server and open `index.html`:

```sh
cd game && python3 -m http.server 8080
# open http://localhost:8080
```

It plays offline in desktop Chrome. Nothing is fetched from the network:
every script, style and image is a file in this repo.

## How it is put together

- `game/src/physics-engine.js` — a hand-rolled rigid-body engine: fixed
  1/60 s step, SAT collisions, distance constraints with positional *and*
  velocity-level solving, wind zones, blast impulses. It reports impacts
  and blasts through hooks; everything in v6 hangs off those reports.
- `game/src/renderer.js` — canvas renderer with per-challenge backdrop
  themes, and the owner of the feel marks: the hit flash, the squash
  springs and the floating score text are stamped, painted and aged here.
- `game/src/particle-system.js` — sand, water, blast debris and the
  shockwave rings (pure presentation; no body ever feels a ring).
- `game/src/config.js` — world and physics constants, the THEMES table,
  and JUICE, the feel layer's tuning (thresholds, freeze times, radii).
- `game/src/challenges.js` — the seven goal scenarios; the same manager
  drives the interactive game and the deterministic `?scene=` replays.
- `game/src/demo-scenes.js` — scripted scenes for screenshots and for the
  built-in self-test (`?selftest=1` runs 27 checks in-page: every tool,
  every challenge won end-to-end, Tower Rescue at three stars, every
  backdrop theme painted, every scene). The `castle-blast` scene exists
  only to be photographed at its worst moment.
- `game/main.js` — the entry point: title screen, the frame loop (with
  hit-stop and the floating-score watch), HUD, result overlay, and the
  three run modes.
- `main.ts` — the make.fun entry: a pre-flight that verifies the promised
  challenges, theme wiring, feel wiring, title screen, modules and
  screenshots are really in the tree, then builds the submission dossier.
