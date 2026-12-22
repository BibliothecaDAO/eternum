import { stack } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const EMBLEM = { size: 18, y: -10 } as const;
const ACROSS = 80;

export const mapMarkSamples: PartSamples = ({ kit, look, iconUrl }) => {
  const { tone } = look;
  const mark = { radius: 30, iconUrl, emblem: EMBLEM } as const;
  const marks = [
    kit.mapMark({ ...mark, at: [40, 36], tint: tone.good, shape: "circle", value: "••" }),
    kit.mapMark({ ...mark, at: [40 + ACROSS, 36], tint: tone.line, shape: "square", value: "3" }),
    kit.mapMark({ ...mark, at: [40 + ACROSS * 2, 36], tint: tone.bad, shape: "triangle", value: "•••", dashed: true }),
    kit.mapMark({ ...mark, at: [40 + ACROSS * 3, 36], tint: tone.muted, shape: "diamond" }),
  ];
  return [stack(marks, { width: ACROSS * 4, height: 72 })];
};
