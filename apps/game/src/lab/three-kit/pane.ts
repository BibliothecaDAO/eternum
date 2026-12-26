import { column } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const press = () => {};

export const paneLineSamples: PartSamples = ({ kit, iconUrl, width, hold }) => {
  const [open, setOpen] = hold("pane-line", true);
  return [
    column(
      [
        kit.paneLine({ lead: iconUrl, title: "A line that opens", detail: "What it is for", press }),
        kit.paneLine({
          lead: iconUrl,
          title: "A line that unfolds",
          fold: {
            open,
            toggle: () => setOpen(!open),
            body: () => [kit.paneLine({ lead: iconUrl, title: "Inside", danger: true })],
          },
        }),
      ],
      { width },
    ),
  ];
};

export const paneGroupSamples: PartSamples = ({ kit, iconUrl, width }) => [
  column(
    [
      kit.paneGroup("A group", [
        kit.paneLine({ lead: iconUrl, title: "First" }),
        kit.paneLine({ lead: iconUrl, title: "Second" }),
      ]),
    ],
    { width },
  ),
];
