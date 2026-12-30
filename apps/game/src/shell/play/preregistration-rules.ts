import { formatCount, sharedWords } from "@bibliothecadao/types";
import { INVITE_CODE_DAYS } from "@realms-world/identity";

import { words } from "@/ui/design-system/kit/words";

import { PREREGISTRATION_TICKETS } from "../../../../../config/source/frontier/preregistration";
import { communityPlace } from "../community";
import { SHELL_ROUTE_PATHS } from "../shell-routes";
import { PREREGISTRATION, prizeText } from "./preregistration-prizes";

type RuleParts = readonly (string | { link: string; href: string })[];

interface PreregistrationRule {
  title: string;
  line: RuleParts;
  list?: readonly RuleParts[];
}

const { questsNeeded, questDays, own, mostForFriends } = PREREGISTRATION_TICKETS;
const SEASON = words.seasonNamed(PREREGISTRATION.season);
const contact = (name: "Discord" | "GitHub"): RuleParts => {
  const { href } = communityPlace(name);
  return [`${name}: `, { link: href.replace("https://", ""), href }];
};

export const PREREGISTRATION_RULES: readonly PreregistrationRule[] = [
  {
    title: "Who can enter",
    line: [
      `Any player who pre-registers before ${SEASON} opens can enter, with an existing or new Realms account. You do not need to buy anything. The `,
      {
        get link() {
          return words.footer.terms;
        },
        href: SHELL_ROUTE_PATHS.terms,
      },
      " apply: you must be at least 18. No country is excluded beyond what those terms say.",
    ],
  },
  {
    title: "How to pre-register",
    get line() {
      return [
        `Sign in before ${SEASON} opens, then pick your ${sharedWords.faction.one}. You can change it until the season opens. A pick made after the season opens does not count for the draw.`,
      ];
    },
  },
  {
    title: "How to earn a ticket",
    line: [
      `Pre-register before ${SEASON} opens, then finish at least ${questsNeeded} of the first ${questDays} daily quests in ${SEASON}. This earns ${formatCount(own, { one: "ticket", other: "tickets" })}.`,
    ],
  },
  {
    title: "Friends",
    line: [
      `Share your invite link. You earn 1 extra ticket for each friend who joins through your link after pre-registration opened, pre-registers, and earns their own ticket (up to ${mostForFriends} extra tickets from friends). Friends who joined before pre-registration opened do not count. An invite link works only for an account in its first ${INVITE_CODE_DAYS} days.`,
    ],
  },
  {
    title: "One account per person",
    line: [
      "Each person can enter with one account. Before the draw we check the list by hand. We compare the email address, browser and device of each account to find several accounts of one person, and we remove the extra accounts and their tickets.",
    ],
  },
  {
    title: "Prize levels",
    line: ["Each level opens when that many players earn a ticket. Each open level adds its prizes to the draw."],
    list: PREREGISTRATION.levels.map(({ players, prizes }) => [
      `${words.preseason.level(players)}: ${prizes.map(prizeText).join(", ")}`,
    ]),
  },
  {
    title: "The draw",
    line: [
      `We draw the winners by hand, 1 to 2 days after the first 72 hours of ${SEASON}. Each person can win one prize.`,
    ],
  },
  {
    title: "Winners",
    line: [
      "We tell each winner with a message in the game, and we post the winners on Discord. In-game prizes are sent to the winner's account. The winner of the Realms NFT has 14 days to answer. If they do not answer, a reserve is drawn.",
    ],
  },
  {
    title: "Questions",
    line: ["If you think we removed an account by mistake, write to us:"],
    list: [contact("Discord"), contact("GitHub")],
  },
  {
    title: "Data we keep",
    line: [
      "To check entries we use the time you pre-registered, your daily quests, the friends who joined through your link, and your email address, browser and device.",
    ],
  },
];
