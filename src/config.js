// ---------------------------------------------------------------------------
// Global tuning. Everything the game "feels" like lives here.
// ---------------------------------------------------------------------------

// Internal render resolution. The whole scene is rendered this small and then
// upscaled with nearest-neighbour filtering — that is what sells the pixel look.
//
// w/h are recomputed on every resize from the real window aspect so the game
// covers the whole viewport with no letterboxing, while `scale` stays a whole
// number of screen pixels per game pixel so they remain square and crisp.
// targetH is the virtual height we aim for: lower means chunkier pixels.
export const RES = { w: 480, h: 270, scale: 3, targetH: 270 };

export const FIELD = {
  length: 96, // along X, goal to goal
  width: 60, // along Z, touchline to touchline
  goalWidth: 13,
  goalHeight: 4.7,
  goalDepth: 3.6,
  boxLength: 14, // penalty area depth
  boxWidth: 32,
  sixLength: 5.5,
  sixWidth: 17,
  circleR: 8.5,
  cornerR: 1.2,
  lineW: 0.42,
};

export const BALL = {
  r: 0.55,
  gravity: 34,
  rollDrag: 1.15, // exponential decay per second while rolling
  airDrag: 0.28,
  bounce: 0.58,
  spinDecay: 0.9,
  maxSpeed: 60,
};

export const PLAY = {
  runSpeed: 12.5,
  sprintSpeed: 17.0,
  accel: 62,
  friction: 12, // stopping drag, applied when a player is not driving
  driveDrag: 1.6, // light drag while running, so top speed is what caps you
  height: 3.55,
  radius: 0.85,
  dribbleDist: 1.5,
  controlDist: 1.35,
  shootMin: 18,
  shootMax: 40,
  passMin: 14,
  passMax: 30,
  chargeRate: 1.55, // gauge units / sec
  staminaDrain: 0.22,
  staminaRegen: 0.14,
  tackleRange: 2.3,
  kickCooldown: 0.35,
};

// When disabled nobody moves on their own — you drive one player at a time and
// cycle through every player on both teams with Q. Toggle at runtime with I.
export const AI = { enabled: false };

export const MATCH = {
  halfMinutes: 45, // in-fiction minutes per half
  secondsPerHalf: 150, // real seconds per half
};

// ---------------------------------------------------------------------------

export const KITS = {
  bra: {
    id: 'bra',
    code: 'BRA',
    name: 'BRASIL',
    shirt: '#f4d21c',
    shirtDark: '#c9a405',
    trim: '#1f9e4b',
    shorts: '#1c46b8',
    shortsDark: '#12308a',
    socks: '#ffffff',
    socksDark: '#c8d2dc',
    stripes: false,
    flag: ['#1f9e4b', '#f4d21c', '#1c46b8'],
    accent: '#f4d21c',
    boot: '#22242c',
    gk: {
      shirt: '#3fd1e0',
      shirtDark: '#1c98ab',
      trim: '#0f4c5c',
      shorts: '#12303c',
      shortsDark: '#0b1f28',
      socks: '#3fd1e0',
      socksDark: '#1c98ab',
      stripes: false,
    },
  },
  arg: {
    id: 'arg',
    code: 'ARG',
    name: 'ARGENTINA',
    shirt: '#ffffff',
    shirtDark: '#d3dde6',
    trim: '#7fc4ea',
    shorts: '#1c2a4a',
    shortsDark: '#111a30',
    socks: '#ffffff',
    socksDark: '#c8d2dc',
    stripes: '#79c3ec',
    flag: ['#79c3ec', '#ffffff', '#79c3ec'],
    accent: '#79c3ec',
    boot: '#1b1d24',
    gk: {
      shirt: '#2c2f3a',
      shirtDark: '#1a1c24',
      trim: '#f4d21c',
      shorts: '#1a1c24',
      shortsDark: '#101218',
      socks: '#2c2f3a',
      socksDark: '#1a1c24',
      stripes: false,
    },
  },
};

// Skin / hair variation pools so the crowd of players is not clones.
export const SKINS = ['#f0b98a', '#d9975f', '#a86b3c', '#7a4a25', '#5a3418'];
export const HAIRS = ['#2a1d15', '#151015', '#6b3a1c', '#c9a14a', '#3b2a20'];

// pos: 0 = GK, 1 = DEF, 2 = MID, 3 = FW. x/z are normalised (-0.5..0.5) and
// mirrored per side; the team attacks toward +x in these coordinates.
export const FORMATION = [
  { n: 23, name: 'Emiliano', role: 'GK', pos: 0, x: -0.455, z: 0 },
  { n: 4, name: 'Nahuel', role: 'DF', pos: 1, x: -0.3, z: -0.32 },
  { n: 2, name: 'Cristian', role: 'DF', pos: 1, x: -0.33, z: 0 },
  { n: 3, name: 'Marcos', role: 'DF', pos: 1, x: -0.3, z: 0.32 },
  { n: 8, name: 'Rodrigo', role: 'MF', pos: 2, x: -0.08, z: -0.36 },
  { n: 5, name: 'Leandro', role: 'MF', pos: 2, x: -0.12, z: 0 },
  { n: 7, name: 'Alexis', role: 'MF', pos: 2, x: -0.08, z: 0.36 },
  { n: 20, name: 'Roberto', role: 'FW', pos: 3, x: 0.16, z: 0 },
];

export const NAMES_BRA = [
  'Alisson', 'Danilo', 'Marquinhos', 'Eder', 'Casemiro',
  'Lucas', 'Raphinha', 'Roberto',
];
export const NAMES_ARG = [
  'Emiliano', 'Nahuel', 'Cristian', 'Marcos', 'Rodrigo',
  'Leandro', 'Alexis', 'Julian',
];

export const COLORS = {
  grassA: '#1aa876',
  grassB: '#10905f',
  grassC: '#2cc189',
  line: '#f4fbff',
  surround: '#0e6f47',
  track: '#f3a3ab',
  trackDark: '#dd8a94',
  wall: '#eef7fc',
  sky: '#0c2f3a',
};

export const CAMERA = {
  // TV broadcast framing: straight across the pitch from the main stand, with
  // yaw = PI putting +x (team 0's attacking goal) on the right. The elevation
  // is steep (~42 degrees) so you look down onto the play and read positions,
  // without going so far overhead that you only see the tops of heads.
  yaw: Math.PI,
  dist: 48,
  height: 42,
  fov: 38,
  lookHeight: 2.4,
  // Broadcast cameras mostly pan along the pitch, but this has to track
  // across enough that play on the near touchline stays inside the frame.
  followZ: 0.3,
  // Bias the aim point toward the camera so the action sits above the HUD
  // strip along the bottom rather than behind the radar.
  lookBias: 2,
};
