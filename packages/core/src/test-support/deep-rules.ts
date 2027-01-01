import release from "../../../../contracts/l3/world-native/schema/release-definition.json";

const { deep, deep_rings } = release.definition.economy;

const { altar_progress, ...rules } = deep.Some;
export const DEEP_RULES = rules;
export const DEEP_PROGRESS = { altar_progress };

export const deepRingRows = (game_id: number) =>
  deep_rings.flatMap((rings, index) => rings.map((rates, ring) => ({ game_id, size: index + 1, ring, ...rates })));

export const deepRingRates = (size: number, ring: number) => {
  const rates = deep_rings[size - 1]?.[ring];
  if (!rates) throw new Error(`No ring ${ring} at size ${size} of the shared board`);
  return rates;
};

export const deepBoardKinds = (size: number, layout: readonly { ring: number }[]): number[] => {
  const left = deep_rings[size - 1]!.map(({ sites }) => [...sites]);
  return layout.map(({ ring }) => left[ring]!.shift()!);
};
