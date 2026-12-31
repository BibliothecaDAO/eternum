import { column, image, row } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const LINES = Array.from({ length: 12 }, (_, index) => `Line ${index + 1} of what the window holds.`);
const press = () => {};

export const frameSamples: PartSamples = ({ kit, iconUrl, width, phone }) => {
  const closing = { label: "Shut it", iconUrl, close: press };
  return [
    kit.frame({
      phone,
      title: "A window",
      body: [kit.read(LINES[0]!)],
      width,
      maxHeight: 320,
    }),
    kit.frame({
      title: "A full window",
      phone,
      over: [kit.chip("Cue")],
      closing,
      body: LINES.map((line) => kit.read(line)),
      note: kit.read("A note"),
      actions: [kit.button("Act", press, { kind: "primary" })],
      width,
      maxHeight: 320,
    }),
  ];
};

export const confirmSamples: PartSamples = ({ kit, width }) => {
  const question = { title: "Do it?", lines: [LINES[0]!], verb: "Do it", keepWord: "Keep", keep: press, act: press };
  const inPanel = Math.min(width, 380);
  return [
    column([kit.confirm({ ...question, kind: "danger", lines: LINES.slice(0, 2) })], { width: inPanel }),
    column([kit.confirm({ ...question, kind: "primary" })], { width: inPanel }),
    column([kit.confirm({ ...question, kind: "danger", busy: "Doing it" })], { width: inPanel }),
    kit.confirm({
      ...question,
      kind: "secondary",
      window: { width, maxHeight: 320 },
    }),
  ];
};

export const messageCardSamples: PartSamples = ({ kit, width, phone, iconUrl }) => {
  const page = { width, height: 700, phone };
  const said = {
    closing: { label: "Shut it", iconUrl, close: press },
  };
  return [
    kit.messageCard(
      { ...said, title: "A message", lines: [{ text: LINES[0]! }], action: { label: "Act", press } },
      page,
    ),
    kit.messageCard(
      {
        ...said,
        title: "A message with rows",
        lines: [{ text: "What it says first", strong: true }, { text: LINES[0]! }],
        rows: [kit.bar({ value: 2, max: 5 }), kit.notice({ tint: "muted", line: "A row", iconUrl })],
        action: { label: "Act", press, busy: "Working" },
      },
      page,
    ),
  ];
};

export const chatFrameSamples: PartSamples = ({ kit, width, phone }) => [
  kit.chatFrame({
    phone,
    label: "A chat panel",
    head: [kit.read("Its head")],
    closing: { label: "Shut it", close: press },
    body: () => [kit.read(LINES[0]!)],
    width,
    height: 200,
  }),
];

export const eventStageSamples: PartSamples = ({ kit, width, phone }) => {
  const stage = kit.eventStage(
    { width, height: 220, headInset: 0, footInset: 0 },
    (size) => kit.frame({ ...size, phone, title: "A choice", body: [kit.read(LINES[0]!)] }),
    { close: press },
  );
  return [{ ...stage, element: undefined }];
};

export const offerBannerSamples: PartSamples = ({ kit, width, phone }) => {
  const { glass, silk } = phone
    ? kit.offerBanner(width, 136, true, 48)
    : kit.offerBanner(Math.floor((width - 12) / 2), 280, false, 94);
  return [glass, silk];
};

export const revealSamples: PartSamples = ({ kit, pictureUrl }) => [
  row(
    [0.25, 0.5, 1].map((share) =>
      column(
        [
          column([image(pictureUrl, 60)], {
            height: 92,
            view: () => kit.revealAt({ isStill: () => false, shown: () => share }, 0, 60, 60),
          }),
          kit.read(`${share * 100}%`),
        ],
        { align: "center" },
      ),
    ),
    { gap: 16 },
  ),
];
