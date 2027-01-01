import { words } from "@/ui/design-system/kit/words";

import type { PlaceName } from "./standing";

export const PLACE_TITLES: Record<PlaceName, string> = {
  get home() {
    return words.launcherVictory.home;
  },
  get games() {
    return words.launcherHome.games;
  },
  get gate() {
    return words.doorway.entering;
  },
  get before() {
    return words.app.season;
  },
  get creation() {
    return words.homeStep.title;
  },
  get victory() {
    return words.app.results;
  },
  get shop() {
    return words.app.shop;
  },
  get skins() {
    return words.launcherHome.skins;
  },
  get hall() {
    return words.hall.title;
  },
  get season() {
    return words.app.season;
  },
};
