import type { SeasonCalendar } from "../../utils/days";
import type { NativeFactStore } from "../native-fact-store";

export function seasonCalendar(store: NativeFactStore, gameId: number): SeasonCalendar {
  const game = store.require("GameRegistry", { game_id: gameId });
  const clock = store.require("SliceRules", { game_id: gameId });
  return {
    seed: game.seed,
    startMainAt: Number(game.start_main_at),
    endAt: Number(game.end_at),
    scheduledEndAt: Number(game.scheduled_end_at),
    dayUnitSeconds: clock.day_unit_seconds,
  };
}
