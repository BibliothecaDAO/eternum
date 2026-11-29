import { useEffect, useRef, useState } from "react";
import { configManager, DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import { MusicRouter } from "@/audio";
import type { FrontierSlot } from "@/audio/config/playlists";
import { AudioManager } from "@/audio/core/AudioManager";
import { useGame } from "@/hooks/context/game-context";
import { useCoarseNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useViewedDepth } from "@/hooks/helpers/use-viewed-depth";
import { useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useBaneToday } from "../day/bane-face";
import { useExpeditionRules, useFrontierRealm } from "../frontier-home";
import { dayClock } from "../hud/day-clock";
import { type FrontierMoment, frontierScreen, frontierSlot, stingersBetween } from "./frontier-slot";

const DAY_STEP_SECONDS = 5;
const SLOT_DWELL_MS = 8_000;

const useFrontierMoment = (): FrontierMoment => {
  const { setup } = useGame();
  const rules = useExpeditionRules();
  const realm = useFrontierRealm();
  const { isMapView } = useQuery();
  const layer = useViewedDepth();
  const now = useCoarseNowSeconds(DAY_STEP_SECONDS, rules !== null);
  const bane = useBaneToday(realm);
  const phase = useDayEndStore((state) => state.phase);
  useNativeRevision(DAILY_QUEST_MODELS);
  const clock = rules ? dayClock(rules, now) : undefined;
  const quest = realm
    ? readDailyQuest(setup.store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known
    : undefined;
  return {
    onMap: isMapView,
    layer,
    day: clock?.day,
    shareLeft: clock?.shareLeft,
    lastHour: clock?.tone === "ember",
    baneActive: bane !== null,
    questDone: quest === undefined ? null : quest.state !== "running",
    questProgress: quest === undefined ? null : safeInteger(quest.progress),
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
