import { formatOrdinal } from "@bibliothecadao/types";

import { orderSign } from "@/three/constants/kit-pictures";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import {
  bigButton,
  button,
  iconButton,
  name,
  notice,
  outlined,
  placeBar,
  type PlaceDoor,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { heldFragments, purseLine } from "../place-frame";
import type { Purse } from "../use-purse";
import type { HomeNews } from "./home-news";

export interface HomeFacts {
  player: { name: string; portraitUrl: string | null; rank: number | null } | null;
  order: number | null;
  purse: Purse | null;
  signIn: (() => void) | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { word: string; note: string | null; href?: string; press: () => void };
  doors: Record<"skins" | "season" | "shop" | "chat", PlaceDoor> | null;
  settings: PlaceDoor;
  profileHref: string;
  follow: (href: string) => void;
}

const PHONE = { side: 8, top: 10, headHeight: 52, foot: 10, noteAbove: 28 } as const;
const DESKTOP = { side: 22, top: 16, headHeight: 64, foot: 18, noteAbove: 26 } as const;
const STACK_GAP = 8;
const HEAD_GAP = 12;
const PLATE = { phone: 176, desktop: 250 } as const;
const SETTINGS = { width: 130, height: 40, gear: 26 } as const;
const NEWS = { least: 250, most: 340 } as const;
const INVITE_WIDTH = 380;
const FOOT_ALONE = 24;

const measuresOf = (phone: boolean) => (phone ? PHONE : DESKTOP);

export const underHomeHead = (phone: boolean): { side: number; top: number } => {
  const { side, top, headHeight } = measuresOf(phone);
  return { side, top: top + headHeight + STACK_GAP };
};

const whoStands = (facts: HomeFacts, width: number, phone: boolean): UiBox | null => {
  const { player, signIn, profileHref, follow } = facts;
  if (player)
    return name({
      name: player.name,
      portraitUrl: player.portraitUrl,
      line: words.hall.title,
      plate: { width, phone },
      href: profileHref,
      press: () => follow(profileHref),
    });
  return signIn && button(words.app.signIn, signIn, { iconUrl: iconUrl("person") });
};

const newsPlate = ({ iconUrl: pictureUrl, title, line, danger, action }: HomeNews): UiBox =>
  notice({
    tint: danger ? "bad" : "gold",
    urgent: danger,
    dense: true,
    iconUrl: pictureUrl,
    title,
    line: line ?? undefined,
    action:
      action &&
      button(action.word, action.press, {
        kind: "primary",
        size: "small",
        busy: action.busy ? action.word : undefined,
      }),
  });

const desktopNews = (news: HomeNews): UiBox => {
  const plate = newsPlate(news);
  const wanted = Math.ceil(sizeWithin(plate, Infinity).width);
  return { ...plate, width: Math.min(NEWS.most, Math.max(NEWS.least, wanted)) };
};

const linkCard = ({ isLinkUnknown, invite }: HomeFacts, width: number): UiBox | null => {
  if (isLinkUnknown) return { ...unknownLinkNotice(), width };
  return invite && row([inviteCard(invite, width)]);
};

const settingsBlock = ({ settings, follow }: HomeFacts): UiBox =>
  iconButton(settings.word, settings.iconUrl, () => follow(settings.href), { withWord: true, href: settings.href });

const phoneHead = (facts: HomeFacts, { width }: PlaceScreen): UiBox => {
  const inside = width - PHONE.side * 2;
  const held = facts.purse && heldFragments(facts.purse, facts.follow, true);
  const atRight = row([held, settingsBlock(facts)], { gap: HEAD_GAP, align: "center" });
  const room = inside - sizeWithin(atRight, inside).width - HEAD_GAP;
  const waits = facts.news?.action ? { ...newsPlate(facts.news), width: inside } : null;
  return column(
    [
      row([whoStands(facts, Math.min(PLATE.phone, room), true) ?? row([]), atRight], {
        width: inside,
        height: PHONE.headHeight,
        align: "center",
        justify: "between",
      }),
      waits,
      linkCard(facts, inside),
      facts.failure && failurePlate(facts.failure),
    ],
    { gap: STACK_GAP, offset: [PHONE.side, PHONE.top] },
  );
};

const desktopHead = (facts: HomeFacts, { width }: PlaceScreen): UiBox => {
  const { settings, follow, purse } = facts;
  const atLeft = column(
    [
      whoStands(facts, PLATE.desktop, false),
      facts.news && desktopNews(facts.news),
      linkCard(facts, facts.isLinkUnknown ? NEWS.most : INVITE_WIDTH),
      facts.failure && failurePlate(facts.failure),
    ],
    { gap: STACK_GAP, align: "start" },
  );
  const gear = button(settings.word, () => follow(settings.href), {
    href: settings.href,
    picture: { url: settings.iconUrl, size: SETTINGS.gear },
  });
  const atRight = row(
    [purse && purseLine(purse, follow, false), { ...gear, width: SETTINGS.width, height: SETTINGS.height }],
    { gap: HEAD_GAP * 2, align: "center" },
  );
  return row([atLeft, atRight], {
    width: width - DESKTOP.side * 2,
    offset: [DESKTOP.side, DESKTOP.top],
    align: "start",
    justify: "between",
  });
};

const homeBar = (
  { doors, play, order, player, follow }: HomeFacts & { doors: NonNullable<HomeFacts["doors"]> },
  screen: PlaceScreen,
): UiBox =>
  placeBar(
    {
      label: words.app.play,
      play: {
        ...play,
        spoken: [play.word, play.note].filter(Boolean).join(", "),
        signUrl: order === null ? undefined : orderSign(orderMeaning(order)),
      },
      before: [doors.skins, { ...doors.season, line: player?.rank ? formatOrdinal(player.rank) : undefined }],
      after: [doors.shop, doors.chat],
      chosen: null,
      open: follow,
    },
    screen,
  );

const atTheFoot = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { doors, play } = facts;
  const { foot, noteAbove } = measuresOf(screen.phone);
  const note = play.note !== null && text(play.note, outlined(TYPE.strong), TONE.ink, { lines: 1, align: "center" });
  const shown = doors
    ? column([note, homeBar({ ...facts, doors }, screen)], { gap: noteAbove, align: "center" })
    : bigButton(play, screen);
  return stack([shown], {
    width: screen.width,
    height: screen.height,
    pad: [0, 0, doors ? foot : FOOT_ALONE, 0],
    align: "end",
    justify: "center",
  });
};

export const homeScreen = (facts: HomeFacts, screen: PlaceScreen): UiBox =>
  stack([screen.phone ? phoneHead(facts, screen) : desktopHead(facts, screen), atTheFoot(facts, screen)], {
    width: screen.width,
    height: screen.height,
  });
