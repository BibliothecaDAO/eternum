import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { Tone } from "@/ui/design-system/kit/tone";

import type { StoreKind } from "../stores";
import type { BaneCut } from "./bane-cut";

export interface StoreFigure {
  kind: StoreKind;
  icon: IconMeaning;
  value: string;
  line: string;
  tone: Tone;
  flyTarget: string;
  jolt?: number;
  rate?: string;
  cut?: BaneCut;
}
