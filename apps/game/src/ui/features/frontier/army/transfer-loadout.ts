import type { HudLook } from "@/three/ui/hud-look";
import type { UiParagraphPart } from "@/three/ui/parts/paragraph";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { type Rank, words } from "@/ui/design-system/kit/words";
import { hasTransferLoadout, heldOaths, type TransferLoadout } from "@bibliothecadao/eternum";
import { formatDuration, type RankedWords } from "@bibliothecadao/types";

import { relicRankedName } from "../relics/relic-catalog";
import { rankGem } from "./army-parts";
import { oathName } from "./oath-details";

const GEM = 20;

export const transferLoadout = (loadout: TransferLoadout, way: "enters" | "ends", look: HudLook): UiBox | undefined => {
  if (!hasTransferLoadout(loadout)) return undefined;
  const { paragraph } = kitOf(look);
  return column(
    [
      way === "enters"
        ? text(words.deep.enters, look.type.labelStrong, look.tone.good)
        : text(words.transferTroops.ends, look.type.labelStrong, look.tone.muted),
      ...heldLines(loadout, look).map((parts) => paragraph({ parts })),
    ],
    { gap: 4, element: { tag: "div", attributes: { "data-transfer-loadout": way } } },
  );
};

export const lossLine = (loadout: TransferLoadout, look: HudLook): UiBox | undefined => {
  if (!hasTransferLoadout(loadout)) return undefined;
  const told = heldLines(loadout, look).flatMap((parts): UiParagraphPart[] => [" · ", ...parts]);
  const parts: UiParagraphPart[] = [{ bold: words.transferTroops.ends, tint: "muted" }, ...told];
  return row([kitOf(look).paragraph({ role: "label", parts })], {
    justify: "center",
    element: { tag: "div", attributes: { "data-transfer-loadout": "ends" } },
  });
};

const heldLines = ({ oaths, active, unused, staminaLevel, oathSlots }: TransferLoadout, look: HudLook) => {
  const lines: UiParagraphPart[][] = [];
  if (oaths !== 0) lines.push([words.transferTroops.oaths(heldOaths(oaths).map(oathName).join(", "))]);
  for (const relic of active) {
    const left = words.relic.timeLeft(formatDuration(relic.secondsLeft, { days: false }));
    lines.push([...rankedParts(relicRankedName(relic), look), ` · ${left}`]);
  }
  for (const relic of unused) lines.push([...rankedParts(relicRankedName(relic), look), ` · ${words.relic.unused}`]);
  if (staminaLevel) lines.push([words.transferTroops.stamina(staminaLevel)]);
  if (oathSlots) lines.push([words.researchTree.oathSlots(oathSlots)]);
  return lines;
};

const rankedParts = (ranked: RankedWords, look: HudLook): UiParagraphPart[] =>
  ranked.map((part) =>
    typeof part === "string" ? part : { drawn: rankGem(look, part.rank as Exclude<Rank, 0>, GEM) },
  );
