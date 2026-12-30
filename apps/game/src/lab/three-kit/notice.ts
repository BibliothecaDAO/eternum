import { row } from "@/three/ui/ui-node";

import type { PartSamples } from "./gallery";

const FACES = [undefined, "boxed", "plain", "washed"] as const;
const TINTS = ["muted", "good", "warn", "bad"] as const;

export const noticeSamples: PartSamples = ({ kit, iconUrl, width }) =>
  FACES.flatMap((face) => [
    ...TINTS.map((tint) => kit.notice({ face, tint, iconUrl, line: "What the game says about this screen" })),
    kit.notice({
      face,
      tint: "bad",
      iconUrl,
      line: "Refused, with its way out",
      action: kit.button("Go there", () => {}, { kind: "quiet", size: "small" }),
      urgent: true,
    }),
    kit.notice({ face, tint: "gold", iconUrl, line: "Dense, over a scene", dense: true }),
    kit.notice({ face, tint: "muted", iconUrl, title: "What happened", line: "And where" }),
    kit.notice({
      face,
      tint: "good",
      iconUrl,
      eyebrow: "News",
      title: "What happened",
      line: "Gone soon",
      lastsMs: 8000,
    }),
  ]).map((notice) => row([{ ...notice, grow: 1 }], { width }));
