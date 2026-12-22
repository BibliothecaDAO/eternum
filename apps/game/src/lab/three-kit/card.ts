import type { PartSamples } from "./gallery";

const STATES = ["plain", "own", "locked"] as const;
const press = () => {};

export const cardSamples: PartSamples = ({ kit, iconUrl, pictureUrl, width }) => [
  ...STATES.map((state) =>
    kit.card({ title: state, line: "Its detail", pictureUrl: iconUrl, state, press, width: 160 }),
  ),
  ...(["plain", "locked"] as const).map((state) =>
    kit.card({ title: "chosen", line: state, pictureUrl: iconUrl, state, chosen: true, press, width: 160 }),
  ),
  kit.card({
    title: "A colour and a corner",
    pictureUrl: iconUrl,
    tint: "good",
    corner: kit.badge({ iconUrl, size: "large" }),
    press,
    width: 160,
  }),
  ...[false, true].map((vivid) =>
    kit.card({
      title: "A corner on its picture",
      line: vivid ? "locked, vivid" : "locked",
      pictureUrl: iconUrl,
      state: "locked",
      vivid,
      corner: kit.badge({ iconUrl }),
      press,
      width: 160,
    }),
  ),
  ...(["plain", "locked"] as const).map((state) =>
    kit.card({
      title: "Over its picture",
      line: state,
      pictureUrl,
      pictureAt: "behind",
      state,
      foot: kit.button("Go in", press, { kind: "primary" }),
      width,
    }),
  ),
  kit.card({ title: "In a panel", pictureUrl: iconUrl, inPanel: true, press, width: 160 }),
  ...(["plain", "locked"] as const).map((state) =>
    kit.card({ title: "A plaque", line: state, pictureUrl: iconUrl, pictureAt: "plaque", state }),
  ),
  kit.card({ title: "Its pick", line: "chosen", pictureUrl: iconUrl, pictureAt: "plaque", chosen: true, press }),
  kit.card({ title: "Beside its picture", line: "Its detail", pictureUrl, pictureAt: "side", width }),
  ...(["gold", "good", "bad"] as const).map((tint) =>
    kit.card({
      kicker: "Who says it",
      title: "In a colour",
      line: "What it asks",
      pictureUrl,
      pictureAt: "side",
      pictureMark: kit.mark({ iconUrl, label: "On its picture", size: 24, tint }),
      tint,
      corner: kit.button("Skip", press, { href: "#gallery", kind: "quiet", size: "small" }),
      foot: kit.button("Claim", press, { kind: "primary", size: "small" }),
      width,
    }),
  ),
];

export const cardGridSamples: PartSamples = ({ kit, iconUrl, width }) => [
  kit.cardGrid(
    [
      kit.card({ title: "With a picture", line: "The tallest of its row", pictureUrl: iconUrl, press }),
      kit.card({ title: "Without", press }),
      kit.card({ title: "A row of its own", press }),
    ],
    { width, across: 2, gap: 10 },
  ),
];
