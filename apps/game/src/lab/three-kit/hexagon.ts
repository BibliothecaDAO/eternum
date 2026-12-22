import { image, stack } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const RADIUS = 14;
const ACROSS = RADIUS * Math.sqrt(3);
const HALVES = [0, 1, 2, 3, 4] as const;

export const hexagonSamples: PartSamples = ({ kit, look, iconUrl, hold }) => {
  const { tone, radius } = look;
  const [held, setHeld] = hold("hexagons", { x: 100, y: 60, scale: 1.5 });
  const tiles = HALVES.flatMap((down) =>
    HALVES.map((across) =>
      kit.hexagon({
        at: [(across - 2 + (down % 2) / 2) * ACROSS, (down - 2) * RADIUS * 1.5],
        radius: RADIUS,
        fill: (across + down) % 2 ? tone.well : tone.raised,
        line: tone.lineStrong,
        lineWidth: 0.6,
      }),
    ),
  );
  const marked = { radius: RADIUS, fill: tone.surface, line: tone.good, lineWidth: 1.4 };
  return [
    stack(
      [
        ...tiles,
        kit.hexagon({ ...marked, at: [0, 0] }),
        kit.hexagon({ ...marked, at: [ACROSS, 0], line: tone.bad, dash: [3.4, 2.2] }),
        image(iconUrl, 18, { offset: [-9, -9] }),
      ],
      {
        width: 200,
        height: 120,
        paint: { fill: tone.well, radius: radius.panel },
        view: () => held,
        clipped: true,
        element: {
          tag: "div",
          label: "Drag it, and turn the wheel",
          drag: () => (across, down) => setHeld({ ...held, x: held.x + across, y: held.y + down }),
          wheel: (down) => setHeld({ ...held, scale: Math.min(3, Math.max(0.5, held.scale - Math.sign(down) / 4)) }),
        },
      },
    ),
  ];
};
