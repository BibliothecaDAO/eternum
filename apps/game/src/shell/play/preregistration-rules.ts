import { words } from "@/ui/design-system/kit/words";

import { communityPlace } from "../community";
import { SHELL_ROUTE_PATHS } from "../shell-routes";
import { PREREGISTRATION, prizeText } from "./preregistration-prizes";

export type RuleParts = readonly (string | { link: string; href: string })[];

interface PreregistrationRule {
  title: string;
  line: RuleParts;
  list?: readonly RuleParts[];
}

const SEASON = words.seasonNamed(PREREGISTRATION.season);
const contact = (name: "Discord" | "GitHub"): RuleParts => {
  const { href } = communityPlace(name);
  return [`${name}: `, { link: href.replace("https://", ""), href }];
};

export const PREREGISTRATION_RULES: readonly PreregistrationRule[] = [
  {
    title: "Who can enter",
    line: [
      "Any player can enter, with an old or a new Realms account. You do not need to buy anything. The ",
      { link: words.footer.terms, href: SHELL_ROUTE_PATHS.terms },
      " apply: you must be at least 18. No country is excluded beyond what those terms say.",
    ],
  },
  {
    title: "How to pre-register",
    line: [
      `Sign in on Play before ${SEASON} opens, then pick your Aspect and Order. You can change them until the season opens. We keep the time you first pre-registered.`,
    ],
  },
  {
    title: "How to earn a ticket",
    line: [`Play ${SEASON} and finish at least 3 of the first 4 daily quests. This earns 1 ticket.`],
  },
  {
    title: "Friends",
    line: [
      "Share your invite link. You earn 1 more ticket for each friend who joins through it and also finishes 3 of the first 4 daily quests. The link counts only for an account in its first 7 days. You can earn up to 10 tickets from friends.",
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
    line: ["A level opens when that many players earn a ticket. Each open level adds its prizes to the draw."],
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
