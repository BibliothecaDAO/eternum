import "./aspect-burst.css";

import type { AspectId } from "@bibliothecadao/types";
import type { CSSProperties } from "react";

import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";

const SPARKS = 12;

export const AspectBurst = ({ aspect, size }: { aspect: AspectId; size: number }) => (
  <span
    className="aspect-burst"
    style={{ ...aspectVariables(aspect), "--burst-size": `${size}px` } as CSSProperties}
    data-aspect-burst={aspect}
    aria-hidden
  >
    <span className="aspect-burst__ring" />
    {Array.from({ length: SPARKS }, (_, index) => (
      <span
        key={index}
        className="aspect-burst__spark"
        style={{ "--spark-turn": `${(index * 360) / SPARKS}deg` } as CSSProperties}
      />
    ))}
    <span className="aspect-burst__mark">
      <AspectMark aspect={aspect} size={size} decorative />
    </span>
  </span>
);
