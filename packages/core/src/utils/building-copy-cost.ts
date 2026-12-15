export const buildingCopyMultiplier = (standing: number, increaseBps: number): number =>
  1 + standing * standing * (increaseBps / 10_000);

export const buildingCopyCost = (base: number, standing: number, increaseBps: number): number =>
  base * buildingCopyMultiplier(standing, increaseBps);
