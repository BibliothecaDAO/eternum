import "./frontier-bar.css";

import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { DAY_BANNER_WORDS } from "@/ui/design-system/kit/words";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { DAILY_QUEST_MODELS, readDailyQuest, realmAspect, UNROLLED_WORLD_DAY } from "@bibliothecadao/eternum";
import { catalogAspectId, questLine, UNKNOWN } from "@bibliothecadao/types";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";

import { baneBroken, baneFace, useBaneToday } from "../day/bane-face";
import { dayQuestFace } from "../day/day-quest-face";
import { questSpeaker, toggleQuestDock, useQuestDockOpen } from "../day/quest-dock";
import { resolveAspectEmissary } from "../tutorial/aspect-emissaries";
import { ProgressRing } from "./progress-ring";
import { useCallback } from "react";

const readQuestChip = (store: NativeFactStore, realm: NativeRows["Structure"], now: number) => {
  const today = readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now);
  if (!today) return null;
  const bane = today.reading.known?.bane;
  return {
    today,
    bane: bane ? baneFace(bane, store, realm.game_id) : null,
    ownAspect: realmAspect(store, realm),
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
  const { today, bane, ownAspect } = chip;
  const reading = today.reading.known;
  const face = reading ? dayQuestFace(reading.quest.id) : null;
  const progress = reading ? safeInteger(reading.progress) : 0;
  const target = reading ? safeInteger(reading.target) : 0;
  const ready = reading?.state === "done" || reading?.state === "again";
  const cleared = ready || reading?.state === "collected";
  const count = reading ? DAY_BANNER_WORDS.fraction(progress, target) : UNKNOWN;
  const baneLifted = reading?.bane ? baneBroken(reading.bane, now) : false;
  const undrawn = today.reading.unknown === UNROLLED_WORLD_DAY;
  const icon = bane
    ? bane.icon
    : undrawn
      ? "hourglass"
      : resolveAspectEmissary(questSpeaker(reading, ownAspect)).portrait;
  const personalShare = target > 0 ? Math.min(1, progress / target) : 0;
  const ringShare = reading?.bane ? breakShare(reading.bane) : personalShare;
  const showCount = undrawn ? DAY_BANNER_WORDS.undrawnTag : reading && !cleared ? count : null;
  const showQuorum = Boolean(reading?.bane && cleared && !baneLifted);
  const barTone = bane && cleared && baneLifted ? "both" : cleared ? "good" : bane ? "bane" : "quest";

  return (
    <div className="frontier-quest-wrap pointer-events-auto">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-daily-quest-chip=""
        data-hud-part=""
        data-ready={ready || undefined}
        data-cleared={cleared || undefined}
        data-lifted={baneLifted || undefined}
        data-tone={bane ? "bane" : undefined}
        data-undrawn={undrawn || undefined}
        data-tip={baneToday?.line ?? (bane ? DAY_BANNER_WORDS.baneLifted : undefined)}
        aria-label={
          bane
            ? `${DAY_BANNER_WORDS.bane}: ${bane.name}`
            : face
              ? `${face.name} ${count}`
              : undrawn
                ? `${DAY_BANNER_WORDS.undrawnTitle}: ${DAY_BANNER_WORDS.undrawnPill}`
                : DAY_BANNER_WORDS.today
        }
        className={desktop ? "ui-popover frontier-quest-orb" : "frontier-quest-orb"}
        onClick={toggleQuestDock}
      >
        <ProgressRing size="lg" share={ringShare} tone={bane ? (baneLifted ? "calm" : "ember") : "calm"}>
          <Icon name={icon} size={36} />
        </ProgressRing>
        <span className="frontier-quest-orb__badges">
          {showCount && <span className="frontier-quest-orb__count">{showCount}</span>}
          {cleared && (
            <span className="frontier-quest-orb__count" data-cleared="">
              <Icon name="check" size={12} />
            </span>
          )}
          {showQuorum && reading?.bane && (
            <span className="frontier-quest-orb__quorum">
              <AspectMark aspect={catalogAspectId(reading.bane.aspect)} size={12} decorative />
              {DAY_BANNER_WORDS.fraction(reading.bane.completed, reading.bane.required)}
            </span>
          )}
          {baneLifted && (
            <span className="frontier-quest-orb__count" data-lifted="">
              <Icon name="check" size={12} />
            </span>
          )}
        </span>
        {bane ? (
          <span className="frontier-quest-orb__words" data-stacked="">
            <span className="frontier-quest-orb__kicker">
              {baneLifted ? DAY_BANNER_WORDS.baneLiftedKicker : DAY_BANNER_WORDS.bane}
            </span>
            <span className="frontier-quest-orb__name">{bane.name}</span>
          </span>
        ) : undrawn ? (
          <span className="frontier-quest-orb__words" data-stacked="">
            <span className="frontier-quest-orb__kicker">{DAY_BANNER_WORDS.quest}</span>
            <span className="frontier-quest-orb__name">{DAY_BANNER_WORDS.undrawnPill}</span>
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
          <span className="frontier-quest-orb__share" data-share-tone={barTone} aria-hidden="true">
            <i style={{ width: `${Math.round((cleared ? 1 : personalShare) * 100)}%` }} />
          </span>
        )}
      </button>
    </div>
  );
};

const breakShare = ({ completed, required }: { completed: number; required: number }) =>
  required > 0 ? Math.min(1, completed / required) : 1;
