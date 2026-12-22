import type { PartSamples } from "./gallery";

const press = () => {};

export const menuSamples: PartSamples = ({ kit }) => [
  kit.menu({
    id: "gallery-names",
    label: "Suggestions",
    active: 1,
    choices: [
      { label: "First name", press },
      { label: "Lit name", press },
    ],
  }),
];
