import type { PartSamples } from "./gallery";

const SIZES = ["small", "regular", "large"] as const;
const press = () => {};

export const nameSamples: PartSamples = ({ kit, iconUrl, pictureUrl }) => [
  ...SIZES.map((size) => kit.name({ size, name: "Aldric", portraitUrl: pictureUrl, tint: "gold" })),
  kit.name({ name: "You", own: true, portraitUrl: pictureUrl, tint: "accent", press }),
  kit.name({ name: "Aldric", portraitUrl: null, seal: { iconUrl, label: "Seal" }, crest: { iconUrl, name: "Power" } }),
  kit.name({ name: "Aldric", size: "large", portraitUrl: pictureUrl, line: "12th", framed: true, href: "/", press }),
  kit.name({ name: "Aldric", crest: { iconUrl, name: "Power", wordless: true } }),
  kit.name({ name: "", portraitUrl: null, state: "waiting", stateLabel: "Waiting" }),
  kit.name({ name: "?", portraitUrl: null, state: "unavailable", stateLabel: "Missing" }),
];
