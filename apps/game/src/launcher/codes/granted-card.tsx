import type { RedeemCodeKind } from "@realms-world/identity";

import { useDirectory } from "@/shell/herald";
import { questBonusOf } from "@/shell/season";
import { chooseSeason } from "@/shell/season-pick";

import { RedeemedCard } from "../windows/reward-card";

export const GrantedCard = ({ granted, onCollect }: { granted: RedeemCodeKind; onCollect: () => void }) => {
  const season = chooseSeason(useDirectory().data?.games ?? [], true);
  return (
    <RedeemedCard granted={granted} questBonusPercent={questBonusOf(season)?.full ?? null} onCollect={onCollect} />
  );
};
