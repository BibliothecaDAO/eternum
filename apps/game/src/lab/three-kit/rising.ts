import type { PartSamples } from "./gallery";

export const risingSamples: PartSamples = ({ kit, iconUrl }) =>
  [0.05, 0.5, 0.9].map((share) => kit.rising(kit.chip("690", { iconUrl }), "+240", share));
