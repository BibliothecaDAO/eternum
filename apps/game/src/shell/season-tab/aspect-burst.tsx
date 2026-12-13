import "./aspect-burst.css";

import type { AspectId } from "@bibliothecadao/types";
import type { CSSProperties } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";

const RINGS = { theirs: 1, own: 3 } as const;
const SPARKS = { theirs: 12, own: 24 } as const;

export const AspectBurst = ({ aspect, size, player }: { aspect: AspectId; size: number; player: AspectId | null }) => {
  const won = player === aspect ? "own" : "theirs";
  return (
    <span
      className="aspect-burst"
      style={{ ...aspectVariables(aspect), "--burst-size": `${size}px` } as CSSProperties}
      data-aspect-burst={aspect}
      data-won={won}
      aria-hidden
    >
      {won === "own" && <span className="aspect-burst__light" />}
      {Array.from({ length: RINGS[won] }, (_, index) => (
        <span key={index} className="aspect-burst__ring" style={{ "--ring": index } as CSSProperties} />
      ))}
      {Array.from({ length: SPARKS[won] }, (_, index) => (
        <span
          key={index}
          className="aspect-burst__spark"
          style={{ "--spark-turn": `${(index * 360) / SPARKS[won]}deg` } as CSSProperties}
        />
      ))}
      <span className="aspect-burst__mark">
        <AspectMark aspect={aspect} size={size} decorative />
      </span>
    </span>
  );
};
