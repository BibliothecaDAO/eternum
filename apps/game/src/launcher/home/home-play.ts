import { words } from "@/ui/design-system/kit/words";

import { NEXT_SEASON_PATH } from "../places-route";

interface SeasonAhead {
  season: number;
  secondsLeft: number;
  isRegistered: boolean;
}

export const preregistrationPlay = ({ season, secondsLeft, isRegistered }: SeasonAhead) => {
  const name = words.seasonNamed(season);
  return {
    word: isRegistered ? name : words.preseason.register,
    note: isRegistered ? words.preseason.opensIn(secondsLeft) : words.preseason.seasonOpensIn(season, secondsLeft),
    href: NEXT_SEASON_PATH,
  };
};
