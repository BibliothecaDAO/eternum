import type { Mood } from "./mood-sky";

const GOLD_GRADE: Mood["grade"] = {
  bloom: 0.5,
  threshold: 0.9,
  contrast: 1.12,
  saturation: 1.08,
  shadows: [0.9, 0.96, 1.14],
  lights: [1.06, 1.0, 0.92],
  vignette: 0.42,
};

const harbourIn = (hazeFrom: number) => ({
  sun: { turn: 206, height: 6, color: "#ffa858", power: 7.4, key: { turn: 240, height: 20 } },
  sky: { zenith: "#24407f", middle: "#7f8fc9", horizon: "#ffb27c", glow: "#ff9d3f", glowPower: 1.3 },
  clouds: { lit: "#ffe0ba", shade: "#8478b0", amount: 0.7, height: 0.12 },
  fill: { sky: "#a3a6f0", ground: "#8f7058", power: 1.5, ambient: "#b092c0", ambientPower: 0.65 },
  haze: { color: "#e8a574", warm: "#ffbe80", from: hazeFrom, density: 0.011, low: -0.2, lowDensity: 0.004 },
  water: { low: "#ffb27e", high: "#5a72b4", deep: "#3f9fae", power: 0.8 },
  grade: GOLD_GRADE,
});

export const MOODS = {
  gold: {
    sun: { turn: 206, height: 6, color: "#ffbf78", power: 6.4, key: { turn: 238, height: 24 } },
    sky: { zenith: "#1a4d9e", middle: "#6ea6d8", horizon: "#ffd29a", glow: "#ff9d3f", glowPower: 1.15 },
    clouds: { lit: "#fff0d2", shade: "#8089bd", amount: 0.7, height: 0.12 },
    fill: { sky: "#9dc0f5", ground: "#8f7a55", power: 1.6, ambient: "#a99cc6", ambientPower: 0.6 },
    haze: { color: "#8fa9d6", warm: "#efb176", from: 18, density: 0.0095, low: -0.2, lowDensity: 0.03 },
    peaks: { near: "#6f86a0", far: "#8d8fae", snow: "#ffeedd", tall: 46, from: 72 },
    water: { low: "#ffc98c", high: "#5a8fc8", deep: "#b5d2e0", power: 0.9 },
    grade: GOLD_GRADE,
  },
  harbour: {
    ...harbourIn(60),
    peaks: { near: "#6d7fb0", far: "#9a93c4", snow: "#ffeedd", tall: 40, from: 78 },
  },
  "harbour-phone": harbourIn(71),
  evening: {
    sun: { turn: 176, height: 7, color: "#ffb070", power: 6, key: { turn: 222, height: 26 } },
    sky: { zenith: "#24407f", middle: "#7f8fc9", horizon: "#ffb27c", glow: "#ff8a3c", glowPower: 1.35 },
    clouds: { lit: "#ffd9b0", shade: "#7a6ea6", amount: 0.75, height: 0.1 },
    fill: { sky: "#a6b7f2", ground: "#7a6a80", power: 1.8, ambient: "#a892c4", ambientPower: 0.7 },
    haze: { color: "#9a93c9", warm: "#f3ad80", from: 24, density: 0.019, low: -0.2, lowDensity: 0.006 },
    water: { low: "#eba07a", high: "#39589c", deep: "#6f9cc4", power: 1 },
    grade: { ...GOLD_GRADE, bloom: 0.55, saturation: 1.12 },
  },
  candle: {
    sun: { turn: 250, height: 30, color: "#ffc27a", power: 2.6, key: { turn: 248, height: 38 } },
    sky: { zenith: "#0d0a0b", middle: "#0d0a0b", horizon: "#0d0a0b", glow: "#000000", glowPower: 0 },
    clouds: { lit: "#000000", shade: "#000000", amount: 0, height: 0.1 },
    fill: { sky: "#93a0d8", ground: "#8a5a34", power: 0.75, ambient: "#7d6f9c", ambientPower: 0.45 },
    haze: { color: "#5d4a52", warm: "#8a6440", from: 9, density: 0.02, low: -2, lowDensity: 0.01 },
    grade: { ...GOLD_GRADE, bloom: 0.45, threshold: 1, contrast: 1.12, vignette: 0.6 },
  },
  blue: {
    sun: { turn: 150, height: 4, color: "#8fb4ff", power: 2.6, key: { turn: 215, height: 34 } },
    sky: { zenith: "#0f1f52", middle: "#2f4f9a", horizon: "#e89a7c", glow: "#ff8f5a", glowPower: 0.7 },
    clouds: { lit: "#e2a6a8", shade: "#33407e", amount: 0.75, height: 0.12 },
    fill: { sky: "#7c9bea", ground: "#4a4a70", power: 1.5, ambient: "#6d78b8", ambientPower: 0.7 },
    haze: { color: "#3f5596", warm: "#b57a86", from: 22, density: 0.014, low: -0.2, lowDensity: 0.01 },
    water: { low: "#b87f94", high: "#22376f", deep: "#4d6f9c", power: 1 },
    grade: { ...GOLD_GRADE, bloom: 0.75, contrast: 1.12, saturation: 1.12, vignette: 0.5 },
  },
  rift: {
    sun: { turn: 184, height: 6, color: "#ffb48a", power: 2, key: { turn: 300, height: 34 } },
    sky: { zenith: "#14123f", middle: "#4a3486", horizon: "#e08fa6", glow: "#ff9a7a", glowPower: 0.6 },
    clouds: { lit: "#dba3c4", shade: "#38296f", amount: 0.85, height: 0.16 },
    fill: { sky: "#8c93ec", ground: "#57456a", power: 1.5, ambient: "#8273bd", ambientPower: 0.7 },
    haze: { color: "#8a5fa8", warm: "#cf8aa8", from: 14, density: 0.04, low: 0, lowDensity: 0.02 },
    grade: { ...GOLD_GRADE, bloom: 0.6, contrast: 1.12, saturation: 1.1, vignette: 0.5, lights: [1.04, 1, 0.97] },
  },
  night: {
    sun: { turn: 200, height: 6, color: "#86a4ff", power: 2, key: { turn: 140, height: 40 } },
    sky: { zenith: "#0a1335", middle: "#23397c", horizon: "#b97a78", glow: "#ff9a5f", glowPower: 0.5 },
    clouds: { lit: "#9c8dbb", shade: "#1b2856", amount: 0.7, height: 0.14 },
    fill: { sky: "#7690e4", ground: "#3d4a5c", power: 1.2, ambient: "#5f6db0", ambientPower: 0.6 },
    haze: { color: "#33478a", warm: "#8f6583", from: 18, density: 0.014, low: -0.2, lowDensity: 0.03 },
    peaks: { near: "#31467c", far: "#43528c", snow: "#b9c3ee", tall: 46, from: 72 },
    water: { low: "#8f6f92", high: "#1c2d62", deep: "#41608c", power: 1 },
    grade: { ...GOLD_GRADE, bloom: 0.6, contrast: 1.12, saturation: 1.1, vignette: 0.55 },
  },
} as const satisfies Record<string, Mood>;
export type MoodName = keyof typeof MOODS;
