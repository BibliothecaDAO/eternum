import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { useFactView } from "@/hooks/use-fact-view";
import { Icon } from "@/ui/design-system/icon";
import { HudMedallion, HudPill } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { blitzStanding } from "@bibliothecadao/eternum";
import { formatOrdinal, formatPoints, formatShort } from "@bibliothecadao/types";

import { blitzRaceView, pointsToWin } from "./blitz-points";

export const PointsChip = ({ open, onOpen }: { open: boolean; onOpen: () => void }) => {
  const race = useFactView(blitzRaceView);
  const viewer = useAccountAddress();
  const now = useNowSeconds();
  const desktop = useHudLayout() === "desktop";
  if (viewer === null) return null;
  const standing = blitzStanding(race, BigInt(viewer), BigInt(now));
  const toWin = pointsToWin(race);
  const points = formatPoints(standing.points);
  const place = formatOrdinal(standing.place);
  const goal = toWin === null ? "" : `, ${words.blitzStandings.toWin(formatPoints(toWin))}`;
  const label = `${words.standings}: ${place}, ${points}${goal}`;
  return (
    <div data-points-chip="" className="pointer-events-auto">
      {desktop ? (
        <HudPill label={label} aria-expanded={open} data-hud-part="" data-tip={label} onPress={onOpen}>
          {[
            <span key="points" className="inline-flex items-center gap-1.5 tabular-nums">
              <Icon name="victory" size={18} />
              {toWin === null ? points : formatShort(standing.points)}
              {toWin !== null && <span className="text-hud-muted">/{formatShort(toWin)}</span>}
            </span>,
            <span key="place" className="tabular-nums">
              {place}
            </span>,
          ]}
        </HudPill>
      ) : (
        <HudMedallion
          icon="victory"
          label={label}
          tone="calm"
          share={toWin === null ? undefined : standing.points / toWin}
          badge={formatShort(standing.points)}
          expanded={open}
          onClick={onOpen}
        />
      )}
    </div>
  );
};
