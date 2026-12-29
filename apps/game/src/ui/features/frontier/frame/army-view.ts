import type { EtherealLayer } from "@bibliothecadao/eternum";

import type { TroopSide } from "@/three/ui/parts/map-label";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";

export interface NamedMark {
  icon: IconMeaning;
  label: string;
  tip: string;
}

export interface DrainView {
  line: string;
  fullestFirst: readonly [string, ...string[]];
}

export interface ArmyView {
  kind: "army";
  id: number;
  label: string;
  number: number;
  name: string;
  portrait: string;
  icon: IconMeaning | undefined;
  stamina: StaminaBar | undefined;
  troops: string;
  drain?: DrainView;
  ethereal?: EtherealLayer;
  side: TroopSide;
  selected: boolean;
  expanded?: boolean;
  oathWaiting: boolean;
  pick?: () => void;
}

export interface OpenSlotView {
  kind: "open";
  key: string;
  filling?: string;
  tip?: string;
  stamina?: StaminaBar;
  oaths: readonly NamedMark[];
  keptOaths: number;
  lit: boolean;
  expanded?: boolean;
  deploy: () => void;
}

export type SlotView = ArmyView | OpenSlotView;
