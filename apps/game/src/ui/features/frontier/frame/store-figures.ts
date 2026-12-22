import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { Tone } from "@/ui/design-system/kit/tone";

import type { StoreKind } from "../stores";
import type { BaneCut } from "./bane-cut";
import type { Landing } from "./landings";

export interface StoreFigure {
  kind: StoreKind;
  icon: IconMeaning;
  value: string;
  line: string;
  tone: Tone;
  flyTarget: string;
  rate?: string;
  cut?: BaneCut;
  landing?: Landing;
}
