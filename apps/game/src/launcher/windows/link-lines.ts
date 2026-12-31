import { sharedWords } from "@bibliothecadao/types";

import { COMMUNITY } from "@/shell/community";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import { windowKit } from "@/three/game-ui/window-kit";
import { column, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { REALMS_MARK } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const LINE_HEIGHT = 44;

const REALMS_WORLD = { word: "realms.world", to: "https://realms.world" };

type CommunityMark = (typeof COMMUNITY)[number]["icon"];
type Open = (address: string) => void;

const GROUP_OF = {
  "brand-discord": "talk",
  "brand-telegram": "talk",
  "brand-x": "talk",
  "brand-coingecko": "behind",
  "brand-github": "behind",
} as const satisfies Record<CommunityMark, "talk" | "behind">;
const MARKS = Object.keys(GROUP_OF) as CommunityMark[];

const QUIET_LINKS = [
  {
    get word() {
      return words.footer.short.terms;
    },
    to: SHELL_ROUTE_PATHS.terms,
  },
  {
    get word() {
      return words.footer.short.privacy;
    },
    to: SHELL_ROUTE_PATHS.privacy,
  },
  {
    get word() {
      return words.footer.short.credits;
    },
    to: SHELL_ROUTE_PATHS.credits,
  },
];

const linkRow = (lead: string, title: string, detail: string, to: string, open: Open): UiBox =>
  windowKit().paneLine({
    lead,
    title,
    detail,
    href: to,
    press: () => open(to),
    mark: text(words.news.open, windowKit().look.type.labelStrong, windowKit().look.tone.gold),
  });

const placeRows = (group: "talk" | "behind", open: Open): UiBox[] =>
  MARKS.filter((mark) => GROUP_OF[mark] === group).flatMap((mark) =>
    COMMUNITY.filter(({ icon }) => icon === mark).map(({ name, icon, href }) =>
      linkRow(
        courtIcon(icon),
        icon === "brand-coingecko" ? sharedWords.lords : name,
        words.footer.places[icon],
        href,
        open,
      ),
    ),
  );

const quietLine = (open: Open): UiBox =>
  row(
    QUIET_LINKS.map(({ word, to }) =>
      windowKit().panel({
        key: word,
        face: "bare",
        height: LINE_HEIGHT,
        align: "center",
        href: to,
        press: () => open(to),
        voice: "click",
        body: [text(word, windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 })],
      }),
    ),
    { justify: "between" },
  );

export const linkLines = (guide: string | null, open: Open): UiChildren => {
  const { learn, talk, behind, guide: guideWords } = words.footer;
  return [
    guide !== null &&
      windowKit().paneGroup(learn, [linkRow(courtIcon("book"), guideWords.word, guideWords.line, guide, open)]),
    windowKit().paneGroup(talk, placeRows("talk", open)),
    windowKit().paneGroup(behind, [
      ...placeRows("behind", open),
      linkRow(REALMS_MARK.small, REALMS_WORLD.word, words.footer.home, REALMS_WORLD.to, open),
    ]),
    column([windowKit().rule(), quietLine(open)], { key: "quiet" }),
  ];
};

export const openInNewTab = (address: string) => void window.open(address, "_blank", "noopener,noreferrer");
