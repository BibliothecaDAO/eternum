import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { raceTowersOf } from "@/shell/aspect-cards";
import { entryHref } from "@/shell/game-links";
import { usePlayFacts } from "@/shell/play/play-facts";
import { aspectRaceStandings, directoryDay, seasonDayLabel, seasonDaysOf, seasonTitle } from "@/shell/season";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { keepPressedFaction } from "@/shell/sign-in/pressed-faction";
import { words } from "@/ui/design-system/kit/words";

import { useKeptOrder } from "../aspects/use-kept-order";
import { gateInviteOf, offerOf } from "../invite/invite-facts";
import { useInvitedSeason } from "../invite/use-invited-season";
import type { BeforeFacts } from "./before-screen";

export const useRunningFacts = () => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const { now, signedIn } = usePlayFacts();
  const { invited } = useInvitedSeason();
  const offer = invited && offerOf(invited.shared);
  const faction = useKeptOrder(offer, null);
  if (!invited) return null;

  const { season, shared } = invited;
  const chosen = faction.chosen ?? offer?.aspect ?? null;
  const members = season.aspect_members;
  const race = aspectRaceStandings(season.aspect_race, members ?? null);
  const home = entryHref(season, chosen, faction.own !== null && chosen !== faction.own);
  const play = () => {
    if (!signedIn) {
      if (chosen !== null) keepPressedFaction(chosen);
      return requestSignIn(home);
    }
    primeGameEntry();
    navigate(home);
  };
  const facts: BeforeFacts = {
    title: seasonTitle(season),
    countdown: null,
    opens: seasonDayLabel(directoryDay(season, now).day, seasonDaysOf(season)),
    registered: null,
    chosen,
    own: null,
    members: members ? (aspect) => members[aspect] ?? 0 : null,
    refusal: null,
    friendTicket: null,
    invite: gateInviteOf(offer, shared),
    isLinkUnknown: false,
    failure: null,
    lead: {
      word: words.app.play,
      note: words.countdown.free,
      href: signedIn ? home : undefined,
      press: play,
      disabled: chosen === null,
    },
    hasPrizes: false,
    hasCodes: false,
    arePrizesOpen: false,
    rehearsals: [],
    towers: raceTowersOf(race.byAspect, { running: true, ownAspect: chosen }),
    finishHeight: race.finishHeight,
  };
  return { known: true, facts, doors: { pick: faction.pick, signIn: signedIn ? null : () => requestSignIn() } };
};
