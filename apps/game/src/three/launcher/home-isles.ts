export type Isle = readonly [x: number, z: number, size: number];
export type HomeIsles = Readonly<Record<"castle" | "spire" | "shop" | "season", Isle>>;

export const HOME_ISLES = {
  desktop: { castle: [0.3, 0.6, 5.5], spire: [-7.4, -5.6, 3], shop: [-8.6, 4.6, 1.8], season: [8.2, -6.4, 2.7] },
  phone: { castle: [0, 1.4, 4.5], spire: [-3.5, -7.9, 2.9], shop: [-2.4, 9.2, 1.9], season: [4.1, -7.6, 2.5] },
} as const satisfies Record<"desktop" | "phone", HomeIsles>;

const BARE_SHORE = 1.5;

export const outOfIsle = (x: number, z: number, [atX, atZ, size]: Isle): number => Math.hypot(x - atX, z - atZ) - size;

export const isIsleClear = (x: number, z: number, { castle, ...others }: HomeIsles): boolean =>
  Math.hypot(x - castle[0], (z - castle[1]) * 0.9) < castle[2] - BARE_SHORE ||
  Object.values(others).some((isle) => outOfIsle(x, z, isle) < 1);
