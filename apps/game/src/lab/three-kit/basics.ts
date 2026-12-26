import type { UiButtonKind } from "@/three/ui/ui-look";
import { column, text } from "@/three/ui/ui-node";
import { MIST_TINTS } from "@/three/ui/ui-mist-look";
import type { PartSamples } from "./gallery";

const KINDS = ["primary", "secondary", "quiet", "bare", "danger"] as const satisfies readonly UiButtonKind[];
const SIZES = ["price", "small", "regular", "large", "largeOnPhone"] as const;
const LINE = "One line that says what this is, long enough to fold on a phone.";
const press = () => {};

export const readSamples: PartSamples = ({ kit, look, width }) => [
  column([kit.read(LINE)], { width }),
  ...Object.entries(look.type).map(([role, style]) => text(role, style, look.tone.ink)),
];

export const buttonSamples: PartSamples = ({ kit, iconUrl }) => [
  ...KINDS.flatMap((kind) => [
    kit.button(kind, press, { kind }),
    kit.button(kind, press, { kind, iconUrl }),
    kit.button("Refused", press, { kind, disabled: true }),
    kit.button("Busy", press, { kind, busy: "Working" }),
  ]),
  ...SIZES.map((size) => kit.button(size, press, { size, kind: "primary" })),
  kit.button("With an end", press, {
    kind: "primary",
    end: kit.chip("+20", { iconUrl }),
  }),
  kit.button("With a picture", press, { picture: { url: iconUrl, size: 52 }, tint: "gold" }),
  kit.button("Sends", () => new Promise((settle) => setTimeout(settle, 1500))),
  kit.button("An address", press, { href: "#gallery" }),
];

export const iconButtonSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.iconButton("Regular", iconUrl, press),
  kit.iconButton("Lit", iconUrl, press, { lit: true }),
  kit.iconButton("Small", iconUrl, press, { size: "small" }),
  kit.iconButton("Gold", iconUrl, press, { size: "small", kind: "primary" }),
  kit.iconButton("Quiet", iconUrl, press, { size: "small", kind: "quiet" }),
  kit.iconButton("Close", iconUrl, press, { kind: "close" }),
  kit.iconButton("Off", iconUrl, press, { size: "small", disabled: true }),
  kit.iconButton("Worded", iconUrl, press, { withWord: true, href: "/" }),
];

export const ruleSamples: PartSamples = ({ kit, width }) => [
  column([kit.rule()], { width }),
  column([kit.rule({ word: "or" })], { width }),
  kit.rule({ height: 20 }),
  kit.rule({ height: 20, width: 3, tint: "gold" }),
];

export const panelSamples: PartSamples = ({ kit, iconUrl, width, hold }) => [
  ...[...MIST_TINTS.entries()].map(([index, mist]) => {
    const [open, setOpen] = hold(`mist-${mist}`, true);
    return column(
      [
        kit.button(open ? "Close it" : "Open it", () => setOpen(!open), {
          kind: index % 2 ? "secondary" : "primary",
        }),
        open && kit.frame({ title: `In mist: ${mist}`, mist, width, maxHeight: 180, body: [kit.read(LINE)] }),
      ],
      { width, height: 240, gap: 12 },
    );
  }),
  column([kit.panel({ body: [kit.read(LINE)] })], { width }),
  column([kit.panel({ title: "A panel", iconUrl, cue: kit.chip("Cue"), body: [kit.read(LINE)] })], { width }),
  column([kit.panel({ label: "The chosen panel", chosen: true, body: [kit.read(LINE)] })], { width }),
  ...(["panel", "pane", "strip", "well", "quiet", "own", "foe"] as const).map((face) =>
    column([kit.panel({ face, pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  ),
  column([kit.panel({ face: "well", edge: "good", pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  column([kit.panel({ face: "well", chosen: true, press, pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  column([kit.panel({ face: "quiet", press, pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  column([kit.panel({ face: "button", pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  kit.panel({ face: "button", width: 120, height: 40, badge: { word: "12" }, body: [] }),
  ...[false, true].map((chosen) =>
    column(
      [kit.panel({ face: "block", chosen, press, height: 54, pad: [6, 12, 6, 12], body: [kit.read("A place")] })],
      {
        width: 160,
      },
    ),
  ),
  ...(["bare", "lit", "fold"] as const).map((face) =>
    column([kit.panel({ face, press, pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  ),
  column([kit.panel({ face: "quiet", press, disabled: true, pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], { width }),
  column([kit.panel({ face: "quiet", edge: "gold", edgeWidth: 2, pad: [8, 12, 8, 12], body: [kit.read(LINE)] })], {
    width,
  }),
];

export const tipSamples: PartSamples = ({ kit }) => [
  kit.viewStyle.tip("Plain words"),
  kit.tip({ title: "A tip" }),
  kit.tip({ title: "A tip", aside: "+20%" }),
  kit.tip({ title: "A tip", lines: [kit.read(LINE), kit.rule(), kit.read(LINE)] }),
];

export const loadingRowsSamples: PartSamples = ({ kit, width }) => [
  column([kit.loadingRows("Loading")], { width }),
  kit.loadingRows("Loading on a scene", "ring"),
];

export const emptyStateSamples: PartSamples = ({ kit, iconUrl, width }) => [
  column([kit.emptyState(iconUrl, "Nothing here yet.", kit.button("Do it", press))], { width }),
];
