import { AudioCategory } from "../types";

export const AMBIENT_CATEGORIES = [AudioCategory.AMBIENT, AudioCategory.ENVIRONMENT];

const GAIN_AT_HALF: Record<AudioCategory, number> = {
  [AudioCategory.MUSIC]: 0.44,
  [AudioCategory.UI]: 0.6,
  [AudioCategory.RESOURCE]: 0.64,
  [AudioCategory.BUILDING]: 0.6,
  [AudioCategory.COMBAT]: 0.48,
  [AudioCategory.AMBIENT]: 0.54,
  [AudioCategory.ENVIRONMENT]: 0.6,
};

const PREVIOUS_HALF: Record<AudioCategory, number> = {
  [AudioCategory.MUSIC]: 0.08,
  [AudioCategory.UI]: 0.2,
  [AudioCategory.RESOURCE]: 0.25,
  [AudioCategory.BUILDING]: 0.2,
  [AudioCategory.COMBAT]: 0.1,
  [AudioCategory.AMBIENT]: 0.15,
  [AudioCategory.ENVIRONMENT]: 0.2,
};

const HALF = 0.5;

const forEachCategory = (volumeOf: (category: AudioCategory) => number): Record<AudioCategory, number> =>
  Object.fromEntries(Object.values(AudioCategory).map((category) => [category, volumeOf(category)])) as Record<
    AudioCategory,
    number
  >;

const bendOf = (category: AudioCategory): number => Math.log(GAIN_AT_HALF[category]) / Math.log(HALF);

export const DEFAULT_VOLUMES = forEachCategory(() => HALF);

export const gainOf = (category: AudioCategory, volume: number): number => volume ** bendOf(category);

export const volumesOfGains = (gains: Partial<Record<AudioCategory, number>>): Record<AudioCategory, number> =>
  forEachCategory((category) => (gains[category] ?? GAIN_AT_HALF[category]) ** (1 / bendOf(category)));

export const previousVolumes = (saved: Partial<Record<AudioCategory, number>>) =>
  forEachCategory((category) =>
    saved[category] === undefined
      ? HALF
      : saved[category] ** (Math.log(PREVIOUS_HALF[category]) / Math.log(GAIN_AT_HALF[category])),
  );
