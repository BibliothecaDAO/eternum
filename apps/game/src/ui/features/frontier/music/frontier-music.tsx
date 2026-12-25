import { useCallback, useEffect, useRef, useState } from "react";
import { useAsBeforeTheBlow } from "@/hooks/use-as-before-the-blow";
import { configManager, DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { MusicRouter } from "@/audio";
import type { FrontierSlot } from "@/audio/config/playlists";
import { AudioManager } from "@/audio/core/AudioManager";
import { useCoarseNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useViewedDepth } from "@/hooks/helpers/use-viewed-depth";
import { useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useBoonsToday } from "../day/boon-face";
import { useExpeditionRules, useFrontierRealm } from "../frontier-home";
import { dayClock } from "../hud/day-clock";
import { type FrontierMoment, frontierScreen, frontierSlot, stingersBetween } from "./frontier-slot";

const DAY_STEP_SECONDS = 5;
const SLOT_DWELL_MS = 8_000;

type QuestReading = NonNullable<ReturnType<typeof readDailyQuest>>["reading"]["known"];

const questMoodOf = (quest: QuestReading | undefined) =>
  quest === undefined ? null : { done: quest.state !== "running", progress: safeInteger(quest.progress) };

const useFrontierMoment = (): FrontierMoment => {
  const rules = useExpeditionRules();
  const realm = useFrontierRealm();
  const { isMapView } = useQuery();
  const layer = useViewedDepth();
  const now = useCoarseNowSeconds(DAY_STEP_SECONDS, rules !== null);
  const baned = useBoonsToday(realm).some(({ effect }) => effect === "bane");
  const phase = useDayEndStore((state) => state.phase);
  const select = useCallback(
    (store: NativeFactStore) =>
      realm
        ? questMoodOf(readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known)
        : null,
    [realm, now],
  );
  const quest = useAsBeforeTheBlow(useNativeSelection(DAILY_QUEST_MODELS, select));
  const clock = rules ? dayClock(rules, now) : undefined;
  return {
    onMap: isMapView,
    layer,
    day: clock?.day,
    shareLeft: clock?.shareLeft,
    lastHour: clock?.tone === "ember",
    baneActive: baned,
    questDone: quest?.done ?? null,
    questProgress: quest?.progress ?? null,
    phase,
    seasonOver: configManager.isGameOver(),
  };
};

const useSettledSlot = (slot: FrontierSlot): FrontierSlot => {
  const [settled, setSettled] = useState(slot);
  const changesScreen = frontierScreen(slot) !== frontierScreen(settled);
  useEffect(() => {
    if (slot === settled) return;
    const timer = setTimeout(() => setSettled(slot), changesScreen ? 0 : SLOT_DWELL_MS);
    return () => clearTimeout(timer);
  }, [slot, settled, changesScreen]);
  return changesScreen ? slot : settled;
};

const useFrontierStingers = (moment: FrontierMoment) => {
  const previous = useRef(moment);
  useEffect(() => {
    stingersBetween(previous.current, moment).forEach((stinger) => {
      void AudioManager.getInstance().playStinger(stinger);
    });
    previous.current = moment;
  }, [moment]);
};

export const FrontierMusic = () => {
  const moment = useFrontierMoment();
  const slot = useSettledSlot(frontierSlot(moment));
  useFrontierStingers(moment);
  return <MusicRouter playlist={slot} waitsForWorld />;
};
