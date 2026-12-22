import type { PartSamples } from "./gallery";

const LINES = Array.from({ length: 12 }, (_, index) => `Line ${index + 1} of what the window holds.`);
const press = () => {};

export const frameSamples: PartSamples = ({ kit, iconUrl, width }) => {
  const closing = { label: "Shut it", iconUrl, close: press };
  return [
    kit.frame({ title: "A window", body: [kit.read(LINES[0]!)], width, maxHeight: 320 }),
    kit.frame({
      title: "A full window",
      iconUrl,
      cue: [kit.chip("Cue")],
      closing,
      body: LINES.map((line) => kit.read(line)),
      note: kit.read("A note"),
      actions: [kit.button("Act", press, { kind: "primary" })],
      width,
      maxHeight: 320,
    }),
  ];
};
