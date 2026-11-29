// Boom Blocks — world constants and tool definitions.
// Everything the rest of the game agrees on lives here: the size of the
// playfield, how hard gravity pulls, what each toolbar tool does, and the
// tuning for the fan, the slow-motion switch and the challenge mode.
// v6: constants unchanged — the feel pass reads its tuning from JUICE
// below, and the physics numbers are the ones every star was measured
// against, so they do not move.

export const WORLD = {
  width: 1280,
  height: 800,
  // The ground is a strip along the bottom of the canvas.
  groundHeight: 64,
  groundTop: 800 - 64,
  // Gravity in pixels per second squared; tuned so a dropped box feels
  // weighty but a bomb can still throw a car into the air.
  gravity: 900,
  // The physics step is fixed so a replayed scene always lands the same way.
  step: 1 / 60,
  // Keep the sandbox from ever choking on too many bodies.
  maxBodies: 260,
};

export const TOOLS = [
  { id: 'box', label: 'Box', key: '1', hint: 'Click to drop a box' },
  { id: 'ball', label: 'Ball', key: '2', hint: 'Click to drop a ball' },
  { id: 'plank', label: 'Plank', key: '3', hint: 'Click to drop a plank' },
  { id: 'wheel', label: 'Wheel', key: '4', hint: 'Click to drop a wheel' },
  { id: 'bomb', label: 'Bomb', key: '5', hint: 'Click to place a bomb' },
  { id: 'sand', label: 'Sand', key: '6', hint: 'Hold to pour sand' },
  { id: 'water', label: 'Water', key: '7', hint: 'Hold to spray water' },
  { id: 'fan', label: 'Fan', key: '9', hint: 'Click to place a fan — click it again to flip the wind' },
  { id: 'eraser', label: 'Eraser', key: '8', hint: 'Click a body to remove it' },
  { id: 'wreck', label: 'Wrecking Ball', key: '0', hint: 'Click to hang a wrecking ball — then grab the ball, pull it back and let go' },
];

export const PALETTE = {
  skyTop: '#7ec8f7',
  skyBottom: '#dff3ff',
  sun: '#ffd93b',
  cloud: '#ffffff',
  grass: '#7ec850',
  dirt: '#8a5a3b',
  dirtDark: '#6f4527',
  box: ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa', '#f783ac'],
  ball: ['#e64980', '#fab005', '#15aabf', '#40c057', '#7950f2'],
  plank: '#c98f4e',
  plankEdge: '#a06a2c',
  wheel: '#343a40',
  wheelHub: '#ffd43b',
  bomb: '#2b2d42',
  fuse: '#ff922b',
  sand: '#f2c14e',
  water: '#4dabf7',
  fan: '#495057',
  fanBlade: '#dee2e6',
  fanAccent: '#15aabf',
  target: '#ffd43b',
  targetEdge: '#e8590c',
  weight: '#868e96',
  weightEdge: '#495057',
  cliff: '#9775fa',
  bin: '#748ffc',
  wind: 'rgba(255, 255, 255, 0.5)',
  star: '#ffd43b',
  ridgeFar: '#b7e4c7',
  ridgeNear: '#74c69d',
  river: '#3f9be0',
  crane: 'rgba(69, 76, 84, 0.5)',
};

// Backdrop themes (v4): every challenge gets its own sky, ridge colours and
// a piece of scene dressing, so the seven levels stop sharing one backdrop.
// The castle scenes set the standard — dusk light and layered hills — and
// the rest now dress to match: a builder's crane for Demolition, fairground
// bunting for Bullseye and Basket Toss, a river under the Bridge Test gap,
// first light for Tower Rescue. `decor` names the dressing the renderer
// paints; everything else is colours.
export const THEMES = {
  default: {
    skyTop: '#7ec8f7', skyBottom: '#dff3ff', horizon: '#fff7d6',
    ridgeFar: '#b7e4c7', ridgeNear: '#74c69d', decor: null,
  },
  demolition: {
    skyTop: '#7ec8f7', skyBottom: '#dff3ff', horizon: '#fff7d6',
    ridgeFar: '#b7e4c7', ridgeNear: '#74c69d', decor: 'crane',
  },
  targets: {
    skyTop: '#6ec1f5', skyBottom: '#e3f6ff', horizon: '#fff7d6',
    ridgeFar: '#b7e4c7', ridgeNear: '#74c69d', decor: 'bunting',
  },
  bridge: {
    skyTop: '#5fb6ef', skyBottom: '#dcf2ff', horizon: '#fdf6d8',
    ridgeFar: '#a3d9b1', ridgeNear: '#5fb878', decor: 'river',
  },
  siege: {
    skyTop: '#f2a65a', skyBottom: '#ffe3ba', horizon: '#ffd9a0',
    ridgeFar: '#e0aa6e', ridgeNear: '#b9793f', decor: null,
  },
  rescue: {
    skyTop: '#63b3d6', skyBottom: '#e8f9f0', horizon: '#fdf6d8',
    ridgeFar: '#a9dcc0', ridgeNear: '#66bb8a', decor: null,
  },
  basket: {
    skyTop: '#7ec8f7', skyBottom: '#dff3ff', horizon: '#fff7d6',
    ridgeFar: '#b7e4c7', ridgeNear: '#74c69d', decor: 'bunting',
  },
};

export const PHYSICS = {
  // How bouncy a body is by default (0 = dead drop, 1 = perfect bounce).
  restitution: 0.22,
  // Surface friction used in contact impulses.
  friction: 0.75,
  // A little air drag so nothing slides forever.
  linearDamping: 0.12,
  angularDamping: 0.5,
  // Iterations for the distance-constraint solver (car axles).
  constraintIterations: 6,
  // Slop allowed before positional correction kicks in.
  slop: 0.5,
  // Bomb blast reach and kick, shared by the engine and the demo scenes.
  blastRadius: 220,
  blastPower: 950,
  // A fan's wind: acceleration in px/s^2 inside its reach.
  fanStrength: 460,
  fanRadius: 280,
  // Slow motion plays the world at this fraction of real time.
  slowmoScale: 0.35,
};

// Game feel (v6): the presentation layer's tuning, and nothing else. These
// numbers steer the renderer's hit flash, squash springs and floating
// score text, and the main loop's hit-stop — how the game *shows* an
// impact, never how the impact itself resolves.
export const JUICE = {
  // An impact at or above this strength (0..1) freezes the world briefly.
  hitStopStrength: 0.8,
  // How long the freeze lasts, in milliseconds (impacts and big blasts).
  hitStopMs: 60,
  blastHitStopMs: 75,
  // A blast catching at least this many bodies also earns a hit-stop.
  blastHitStopBodies: 8,
  // Bodies within this radius of an impact point flash and squash.
  impactRadius: 95,
  // How many rendered frames a hit flash stays up.
  flashFrames: 2,
  // The deepest squash an impact can stamp onto a body (0.32 = 32%).
  squashMax: 0.32,
  // Floating score text: seconds aloft, and how far it rises in that time.
  floatLife: 0.95,
  floatRise: 52,
};

// Challenge tuning: what counts as "moved", "knocked down" or "filled".
export const CHALLENGE = {
  // A body counts as displaced once it has moved this far from its start.
  moveDistance: 70,
  // A target counts as hit once it has moved this far from its post.
  targetDistance: 100,
  // A plank counts as fallen once it drops to near the ground (736 is the
  // ground line; 60 px above it means it is no longer part of a bridge).
  bridgeFallY: 736 - 60,
  // Sand + water grains needed inside the bin to fill it.
  fillTarget: 100,
  // Build-phase time limits (seconds); 0 means no limit.
  timeLimit: { demolition: 90, targets: 120, bridge: 120, fill: 60, siege: 75, rescue: 90, basket: 90 },
};
