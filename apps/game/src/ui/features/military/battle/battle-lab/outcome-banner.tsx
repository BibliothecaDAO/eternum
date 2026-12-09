import { HudNotice } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

export type BattleOutcome = "Victory" | "Defeat" | "Draw";

const COPY: Record<BattleOutcome, { label: string; tone: "good" | "bad" | "warn" }> = {
  Victory: { label: words.battleOutcome.Victory, tone: "good" },
  Defeat: { label: words.battleOutcome.Defeat, tone: "bad" },
  Draw: { label: words.battleOutcome.Draw, tone: "warn" },
};

export const OutcomeBanner = ({ outcome }: { outcome: BattleOutcome }) => {
  const { label, tone } = COPY[outcome];
  return <HudNotice tone={tone} line={label} />;
};
