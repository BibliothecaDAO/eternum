import type { PartSamples } from "./gallery";

const press = () => {};

export const menuSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.menu({
    id: "gallery-actions",
    label: "What to do",
    head: { title: "What it acts on", place: "12, 8" },
    choices: [
      { label: "With an icon", iconUrl, press },
      { label: "With a hint", hint: "Hint", press },
      { label: "Out", iconUrl, press, disabled: true },
    ],
  }),
  kit.menu({
    id: "gallery-choice",
    label: "A choice",
    choices: [
      { label: "Standing", press, chosen: true },
      { label: "Another", press, chosen: false },
    ],
  }),
  kit.menu({
    id: "gallery-names",
    label: "Suggestions",
    active: 1,
    choices: [
      { label: "First name", iconUrl, press },
      { label: "Lit name", iconUrl, press },
    ],
  }),
];
