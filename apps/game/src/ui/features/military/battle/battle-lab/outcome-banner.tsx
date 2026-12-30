import { HudNotice } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export type BattleOutcome = "Victory" | "Defeat" | "Draw";

const COPY: Record<BattleOutcome, { label: string; tone: "good" | "bad" | "warn" }> = {
  Victory: {
    get label() {
      return words.battleOutcome.Victory;
    },
    tone: "good",
  },
  Defeat: {
    get label() {
      return words.battleOutcome.Defeat;
    },
    tone: "bad",
  },
  Draw: {
    get label() {
      return words.battleOutcome.Draw;
    },
    tone: "warn",
  },
};

export const OutcomeBanner = ({ outcome }: { outcome: BattleOutcome }) => {
  const { label, tone } = COPY[outcome];
  return <HudNotice tone={tone} line={label} />;
};
