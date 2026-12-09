import "./frontier-bar.css";

import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { Icon } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { baneBroken, DAILY_QUEST_MODELS, readDailyQuest, UNROLLED_WORLD_DAY } from "@bibliothecadao/eternum";
import { sharedWords, questLine } from "@bibliothecadao/types";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";

import { baneFace, useBaneToday } from "../day/bane-face";
import { dayQuestFace } from "../day/day-quest-face";
import { toggleQuestDock, useQuestDockOpen } from "../day/quest-dock";
import { QUEST_STANDINGS, questStanding, standingStyle, type QuestStanding } from "../day/quest-standing";
import { ProgressRing } from "./progress-ring";
import { useCallback } from "react";

const readQuestChip = (store: NativeFactStore, realm: NativeRows["Structure"], now: number) => {
  const today = readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now);
  if (!today) return null;
  const bane = today.reading.known?.bane;
  return {
    today,
    bane: bane ? baneFace(bane, store, realm.game_id) : null,
  };
};

export const DailyQuestChip = ({ realm }: { realm: NativeRows["Structure"] }) => {
  const now = useNowSeconds();
  const open = useQuestDockOpen();
  const desktop = useHudLayout() === "desktop";
  const baneToday = useBaneToday(realm);
  const select = useCallback((store: NativeFactStore) => readQuestChip(store, realm, now), [realm, now]);
  const chip = useNativeSelection(DAILY_QUEST_MODELS, select);
  if (!chip) return null;
  const { today, bane } = chip;
  const reading = today.reading.known;
  const face = reading ? dayQuestFace(reading.quest.id) : null;
  const progress = reading ? safeInteger(reading.progress) : 0;
  const target = reading ? safeInteger(reading.target) : 0;
  const standing = reading ? questStanding(reading, now) : "running";
  const look = QUEST_STANDINGS[standing];
  const count = reading ? words.dayBanner.fraction(progress, target) : sharedWords.unknown;
  const baneLifted = reading?.bane ? baneBroken(reading.bane, now) : false;
  const undrawn = today.reading.unknown === UNROLLED_WORLD_DAY;
  const icon = bane ? bane.icon : (face?.icon ?? "hourglass");
  const personalShare = target > 0 ? Math.min(1, progress / target) : 0;
  const done = reading !== undefined && reading.state !== "running";
  const ringShare = standing === "bane-held" && reading?.bane ? breakShare(reading.bane) : done ? 1 : personalShare;

  return (
    <div className="frontier-quest-wrap pointer-events-auto">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-daily-quest-chip=""
        data-hud-part=""
        data-standing={standing}
        data-waits={look.waits || undefined}
        data-undrawn={undrawn || undefined}
        style={standingStyle(standing)}
        data-tip={baneToday?.line ?? (bane ? words.dayBanner.baneLifted : undefined)}
        aria-label={
          bane
            ? `${words.dayBanner.bane}: ${bane.name}`
            : face
              ? `${face.name} ${count}`
              : undrawn
                ? `${words.dayBanner.undrawnTitle}: ${words.dayBanner.undrawnPill}`
                : words.dayBanner.today
        }
        className={desktop ? "ui-popover frontier-quest-orb" : "frontier-quest-orb"}
        onClick={toggleQuestDock}
      >
        <ProgressRing size="lg" share={ringShare} tone="calm">
          <Icon name={icon} size={36} />
        </ProgressRing>
        <span className="frontier-quest-orb__badges">
          <StandingBadge
            badge={look.badge}
            count={undrawn ? words.dayBanner.undrawnTag : reading ? count : null}
            quorum={reading?.bane ? words.dayBanner.fraction(reading.bane.completed, reading.bane.required) : null}
          />
        </span>
        {bane ? (
          <span className="frontier-quest-orb__words" data-stacked="">
            <span className="frontier-quest-orb__kicker">
              {baneLifted ? words.dayBanner.baneLiftedKicker : words.dayBanner.bane}
            </span>
            <span className="frontier-quest-orb__name">{bane.name}</span>
          </span>
        ) : undrawn ? (
          <span className="frontier-quest-orb__words" data-stacked="">
            <span className="frontier-quest-orb__kicker">{words.dayBanner.quest}</span>
            <span className="frontier-quest-orb__name">{words.dayBanner.undrawnPill}</span>
          </span>
        ) : (
          face &&
          reading && (
            <span className="frontier-quest-orb__words">
              <span className="frontier-quest-orb__name">{face.name}</span>
              <span className="frontier-quest-orb__objective">{questLine(face, target)}</span>
            </span>
          )
        )}
        {reading && (
          <span className="frontier-quest-orb__share" aria-hidden="true">
            <i style={{ width: `${Math.round((done ? 1 : personalShare) * 100)}%` }} />
          </span>
        )}
      </button>
    </div>
  );
};

const StandingBadge = ({
  badge,
  count,
  quorum,
}: {
  badge: (typeof QUEST_STANDINGS)[QuestStanding]["badge"];
  count: string | null;
  quorum: string | null;
}) => {
  if (badge === "count") return count ? <span className="frontier-quest-orb__count">{count}</span> : null;
  if (badge === "quorum")
    return (
      <span className="frontier-quest-orb__count" data-quorum="">
        <Icon name="people" size={12} />
        {quorum}
      </span>
    );
  return (
    <span className="frontier-quest-orb__count" data-settled="">
      <Icon name={badge} size={12} />
    </span>
  );
};

const breakShare = ({ completed, required }: { completed: number; required: number }) =>
  required > 0 ? Math.min(1, completed / required) : 1;
