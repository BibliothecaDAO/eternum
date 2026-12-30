export const buildingCopyMultiplier = (standing: number, increaseBps: number): number =>
  1 + standing * standing * (increaseBps / 10_000);

export const buildingCopyCost = (base: number, standing: number, increaseBps: number): number =>
  base * buildingCopyMultiplier(standing, increaseBps);

export const buildingCopiesCost = (base: number, standing: number, copies: number, increaseBps: number): number =>
  Array.from({ length: copies }, (_, copy) => buildingCopyCost(base, standing + copy, increaseBps)).reduce(
    (total, price) => total + price,
    0,
  );
