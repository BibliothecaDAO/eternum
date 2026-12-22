import { seatSide, SIDE_COLOURS } from "@/tokens";
import { SvgIcon } from "./icon";
import type { IconMeaning } from "./icon-meaning";
import { markerEmblem, type MarkerOwner, markerShape, markerSide } from "./marker-owner";
const markerColor = (owner: MarkerOwner): string => {
  const side = markerSide(owner);
  return typeof side === "string" ? SIDE_COLOURS[side] : seatSide(side.seat).colour;
};
const SHAPES = {
  circle: <circle r={2.3} />,
  square: <rect x={-2.2} y={-2.2} width={4.4} height={4.4} />,
  triangle: <path d="M0 -3 L3 2 L-3 2 Z" />,
  diamond: <path d="M0 -3 L3 0 L0 3 L-3 0 Z" />,
};
const hexMarkerPoints = (radius: number, x = 0, y = 0) =>
  Array.from({ length: 6 }, (_, index) => {
    const angle = ((60 * index - 30) * Math.PI) / 180;
    return `${x + Math.cos(angle) * radius},${y + Math.sin(angle) * radius}`;
  }).join(" ");
export function HexMarker({
  name,
  owner,
  value,
  undefended = false,
  x = 0,
  y = 0,
  radius = 15,
}: {
  name: IconMeaning;
  owner: MarkerOwner;
  value?: string;
  undefended?: boolean;
  x?: number;
  y?: number;
  radius?: number;
}) {
  const color = markerColor(owner);
  const emblem = markerEmblem(name);
  return (
    <g transform={`translate(${x} ${y}) scale(${radius / 15})`} data-marker={name} data-owner={owner}>
      <polygon
        points={hexMarkerPoints(14)}
        style={{ fill: "var(--hud-surface-to)", stroke: color }}
        strokeWidth={1.4}
        strokeDasharray={undefended ? "3.4 2.2" : undefined}
      />
      <SvgIcon name={name} x={-emblem.size / 2} y={emblem.y} size={emblem.size} />
      <g transform="translate(-7 8)" style={{ fill: color, stroke: "var(--hud-surface-to)" }} strokeWidth={0.5}>
        {SHAPES[markerShape(owner)]}
      </g>
      {value !== undefined && (
        <g>
          <rect x={-2} y={5} width={12} height={7} rx={2} style={{ fill: "var(--hud-surface-to)" }} />
          <text
            x={4}
            y={10.6}
            textAnchor="middle"
            style={{ fill: "rgb(var(--hud-ink))" }}
            fontSize={6}
            fontWeight={700}
          >
            {value}
          </text>
        </g>
      )}
    </g>
  );
}
