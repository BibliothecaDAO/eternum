import { useAsBeforeTheBlow } from "@/hooks/use-as-before-the-blow";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { configManager, DAILY_QUEST_MODELS, readDailyQuest } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { AudioManager } from "@/audio/core/AudioManager";
import type { FrontierSoundPhase } from "@/audio/types";
import { usePlayerAspect } from "@/hooks/use-player-aspect";
import { useIsWatching } from "@/utils/can-issue-orders";
import { FrontierDayEndSound } from "./frontier-day-end-sound";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useViewedDepth } from "@/hooks/helpers/use-viewed-depth";
import { useDayEndStore } from "@/hooks/store/use-day-end-store";
import { useFrontierAmbience } from "../ambience/use-frontier-ambience";
import { useBoonsToday } from "../day/boon-face";
import { useExpeditionRules, useFrontierRealm } from "../frontier-home";
import { dayClock, dayHour } from "../hud/day-clock";
import { type FrontierMoment, layerSound, stingersBetween } from "./frontier-pool";
import { FrontierPoolMusic } from "./frontier-pool-music";

type QuestReading = NonNullable<ReturnType<typeof readDailyQuest>>["reading"]["known"];

const questMoodOf = (quest: QuestReading | undefined) =>
  quest === undefined ? null : { done: quest.state !== "running", progress: safeInteger(quest.progress) };

const useFrontierMoment = (): FrontierMoment => {
  const rules = useExpeditionRules();
  const realm = useFrontierRealm();
  const { isMapView } = useQuery();
  const layer = useViewedDepth();
  const now = useNowSeconds(rules !== null);
  const bane = useBoonsToday(realm);
  const phase = useDayEndStore((state) => state.phase);
  const watching = useIsWatching();
  const aspect = usePlayerAspect(realm?.owner);
  const player = Boolean(realm) && !watching;
  const endsAt = rules ? dayClock(rules, now).endsAt : undefined;
  const final = endsAt !== undefined && endsAt === rules?.endAt;
  const winner = useNativeSelection(["RaceResult"], () => configManager.raceWinner());
  const over =
    useNativeSelection(["GameRegistry"], () => configManager.isGameOver()) || (rules !== null && now >= rules.endAt);
  const [{ sound, through }, setSound] = useState<{ sound: FrontierSoundPhase; through: number }>({
    sound: "day",
    through: 0,
  });
  const [transition] = useState(() => new FrontierDayEndSound((sound, through) => setSound({ sound, through })));
  useLayoutEffect(() => {
    return transition.listen();
  }, [transition]);
  useLayoutEffect(() => {
    transition.observe({ head: now, endsAt, final, player, aspect, winner, over });
  }, [transition, now, endsAt, final, player, aspect, winner, over]);
  const musicNow = Math.max(through, now);
  const select = useCallback(
    (store: NativeFactStore) =>
      realm
        ? questMoodOf(readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known)
        : null,
    [realm, now],
  );
  const quest = useAsBeforeTheBlow(useNativeSelection(DAILY_QUEST_MODELS, select));
  const day = rules ? dayClock(rules, musicNow).day : undefined;
  return {
    onMap: isMapView,
    layer,
    day,
    hour: rules ? dayHour(rules, musicNow) : null,
    baneActive: bane.some(({ effect }) => effect === "bane"),
    questDone: quest?.done ?? null,
    questProgress: quest?.progress ?? null,
    phase,
    sound,
  };
};

const useFrontierStingers = (moment: FrontierMoment) => {
  const previous = useRef(moment);
  useEffect(() => {
    const layer = layerSound(previous.current, moment);
    if (layer) void AudioManager.getInstance().play(layer);
    stingersBetween(previous.current, moment).forEach((stinger) => {
      void AudioManager.getInstance().playStinger(stinger);
    });
    previous.current = moment;
  }, [moment]);
};

export const FrontierMusic = () => {
  useLayoutEffect(() => {
    return AudioManager.getInstance().mountFrontier();
  }, []);
  const moment = useFrontierMoment();
  useFrontierStingers(moment);
  useFrontierAmbience(moment);
  return <FrontierPoolMusic moment={moment} />;
};
