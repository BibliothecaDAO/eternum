import type { PartSamples } from "./gallery";

export const priceSamples: PartSamples = ({ kit, iconUrl }) => {
  const opens = { word: "Store", href: "/", press: () => {} };
  const held = { iconUrl, value: "300", label: "of the first" };
  return [
    kit.price({ amounts: [held] }),
    kit.price({
      label: "What it asks",
      amounts: [held, { iconUrl, value: "1,500", label: "of the second", short: "too little" }],
    }),
    {
      ...kit.price({ wraps: true, amounts: [held, { iconUrl, value: "1,500", label: "of the second" }] }),
      width: 70,
    },
    ...[true, false].flatMap((phone) => [
      kit.price({ ...held, opens, overScene: { phone } }),
      kit.price({ ...held, opens, overScene: { phone }, addIconUrl: iconUrl }),
    ]),
  ];
};
