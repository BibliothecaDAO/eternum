import type { AspectId, TroopSkin, TroopType } from "@bibliothecadao/types";

interface StagedArmy {
  id: number;
  category: TroopType;
  skin: TroopSkin | undefined;
  tired: boolean;
  selected: boolean;
}

export interface HudStageView {
  slots: readonly (StagedArmy | null)[];
  aspect: AspectId | null;
  order?: number;
  dayShare: number;
  finished: boolean;
  quest: boolean;
  onMap: boolean;
}

export const HUD_SEATS = {
  dial: { radius: 44, at: [0, 60] },
  quest: [96, 38],
  hex: { radius: 124, at: [148, 136] },
  shield: { wide: 80, tall: 80, pitch: 96, rise: 8, foot: 56 },
} as const;
