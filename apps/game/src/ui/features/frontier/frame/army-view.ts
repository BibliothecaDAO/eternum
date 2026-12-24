import type { EtherealLayer } from "@bibliothecadao/eternum";

import type { TroopSide } from "@/three/ui/parts/map-label";
import type { UiNode } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";

import type { BaneCut } from "./bane-cut";

export interface NamedMark {
  icon: IconMeaning;
  label: string;
  tip: string;
}

export interface DrainView {
  line: string;
  short: string;
  figure: string;
  share: number;
}

export interface ArmyView {
  kind: "army";
  id: number;
  label: string;
  number: number | undefined;
  icon: IconMeaning | undefined;
  stamina: StaminaBar | undefined;
  staminaText: string;
  staminaCut?: BaneCut;
  troops: string;
  drain?: DrainView;
  ethereal?: EtherealLayer;
  side: TroopSide;
  selected: boolean;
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
  deploy: () => void;
}

export type SlotView = ArmyView | OpenSlotView;

export interface PickedArmyView {
  army: ArmyView;
  oaths?: UiNode;
  verbs: readonly UiNode[];
  details: () => void;
  close: () => void;
}
