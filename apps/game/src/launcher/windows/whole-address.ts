import { windowKit } from "@/three/game-ui/window-kit";
import { row, stack, text, type UiBox, unseen } from "@/three/ui/ui-node";

const GROUP_GAP = 6;

const drawnGroups = (address: string): string[] => ["0x", ...address.slice(2).split(/(?=(?:.{4})+$)/)];

export const wholeAddress = (address: string): UiBox =>
  stack([
    unseen(address, windowKit().look.type.body),
    row(
      drawnGroups(address).map((group) =>
        text(group, windowKit().look.type.body, windowKit().look.tone.ink, { lines: 1 }),
      ),
      { gap: GROUP_GAP, wrap: true, silent: true },
    ),
  ]);
