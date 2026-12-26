import type { PartSamples } from "./gallery";

export const priceSamples: PartSamples = ({ kit, iconUrl }) => {
  const add = { word: "Store", href: "/", iconUrl, press: () => {} };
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
    kit.price({ value: "$4.99", tag: { width: 150, height: 46 } }),
    kit.price({ value: "1,500", iconUrl, tag: { width: 104, height: 38 } }),
    kit.price({ value: "$4.99", tag: { width: 130, height: 34 } }),
    kit.price({ value: "Kept", state: "owned", tag: { width: 104, height: 38 } }),
    kit.price({ value: "$4.99", state: "off", tag: { width: 104, height: 38 } }),
    ...[true, false].flatMap((phone) => [
      kit.price({ holdings: [held], phone }),
      kit.price({ holdings: [held, { ...held, label: "of the second", add }], phone }),
    ]),
  ];
};
