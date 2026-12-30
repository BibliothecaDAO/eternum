import { LANGUAGE, message, sharedWords } from "@bibliothecadao/types";
import { INVITE_CODE_DAYS } from "@realms-world/identity";

import { words } from "@/ui/design-system/kit/words";

import { PREREGISTRATION_TICKETS } from "../../../../../config/source/frontier/preregistration";
import { communityPlace } from "../community";
import { SHELL_ROUTE_PATHS } from "../shell-routes";
import { PREREGISTRATION, prizeText } from "./preregistration-prizes";

import type { LegalLine, LegalSection } from "../legal";

const { questsNeeded, questDays, mostForFriends } = PREREGISTRATION_TICKETS;

const contact = (name: "Discord" | "GitHub"): LegalLine => {
  const { href } = communityPlace(name);
  return [`${name}: `, { link: href.replace("https://", ""), href }];
};

function eligibility(season: string): LegalLine {
  const terms = "{terms}";
  const [before, after] = message("prereg.eligibility.body", { season, terms }).split(terms);
  return [before!, { link: words.footer.terms, href: SHELL_ROUTE_PATHS.terms }, after!];
}

export function preregistrationSections(): readonly LegalSection[] {
  const season = words.seasonNamed(PREREGISTRATION.season);
  const list = new Intl.ListFormat(LANGUAGE, { type: "unit" });
  return [
    { title: message("prereg.eligibility.heading"), blocks: [{ line: eligibility(season) }] },
    {
      title: message("prereg.register.heading"),
      blocks: [{ line: [message("prereg.register.body", { season, faction: sharedWords.faction.one })] }],
    },
    {
      title: message("prereg.ticket.heading"),
      blocks: [
        {
          line: [
            message("prereg.ticket.body", { season, questsNeeded, questDays, tickets: words.preseason.earnedTickets }),
          ],
        },
      ],
    },
    {
      title: message("prereg.friends.heading"),
      blocks: [{ line: [message("prereg.friends.body", { mostForFriends, inviteDays: INVITE_CODE_DAYS })] }],
    },
    { title: message("prereg.accounts.heading"), blocks: [{ line: [message("prereg.accounts.body")] }] },
    {
      title: message("prereg.levels.heading"),
      blocks: [
        { line: [message("prereg.levels.body")] },
        {
          list: PREREGISTRATION.levels.map(({ players, prizes }) => [
            message("prereg.prizeLevel", {
              level: words.preseason.level(players),
              prizes: list.format(prizes.map(prizeText)),
            }),
          ]),
        },
      ],
    },
    { title: message("prereg.draw.heading"), blocks: [{ line: [message("prereg.draw.body", { season })] }] },
    { title: message("prereg.winners.heading"), blocks: [{ line: [message("prereg.winners.body")] }] },
    {
      title: message("prereg.questions.heading"),
      blocks: [{ line: [message("prereg.questions.body")] }, { list: [contact("Discord"), contact("GitHub")] }],
    },
    { title: message("prereg.data.heading"), blocks: [{ line: [message("prereg.data.body")] }] },
  ];
}
