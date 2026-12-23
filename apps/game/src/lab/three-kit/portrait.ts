import type { PartSamples } from "./gallery";

export const portraitSamples: PartSamples = ({ kit, iconUrl, pictureUrl }) => {
  const corner = { iconUrl, label: "In a corner", size: 20 } as const;
  return [
    kit.portrait(pictureUrl, false),
    kit.portrait(pictureUrl, true, 48),
    kit.portrait(null, false, 48),
    kit.portrait(null, false, 48, { initial: "R" }),
    kit.portrait(pictureUrl, false, 48, { border: "bad" }),
    kit.portrait(pictureUrl, false, 48, { border: "bad", faded: true }),
    kit.portrait(pictureUrl, false, 48, { marks: { bottomRight: corner } }),
    kit.portrait(pictureUrl, true, 48, {
      marks: { topLeft: corner, bottomRight: { ...corner, tint: "gold" } },
    }),
  ];
};
