import type { GloryTier } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, name, notice, outlined, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import {
  HEAD_GAP,
  heldFragments,
  type PlaceDoors,
  placeDoorsBar,
  placeMeasures,
  purseLine,
  settingsDoor,
  STACK_GAP,
} from "../place-frame";
import type { Purse } from "../use-purse";
import type { HomeNews } from "./home-news";

export interface HomeFacts extends Omit<PlaceDoors, "doors"> {
  player: { name: string; portraitUrl: string | null; tier: GloryTier | undefined } | null;
  purse: Purse | null;
  signIn: (() => void) | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { word: string; note: string | null; href?: string; press: () => void };
  doors: PlaceDoors["doors"] | null;
  profileHref: string;
}

const NOTE_ABOVE = 6;
const NEWS = { least: 250, most: 340, press: { phone: 96, desktop: 80 } } as const;
const INVITE_WIDTH = 380;
const FOOT_ALONE = 24;
const NARROW_HEAD = { under: 390, gap: 8 } as const;

const whoStands = (
  facts: HomeFacts,
  plate: { width: number; most: number; phone: boolean; narrow?: boolean },
): UiBox | null => {
  const { player, signIn, profileHref, follow } = facts;
  if (player)
    return name({
      name: player.name,
      portraitUrl: player.portraitUrl,
      tier: player.tier,
      line: words.hall.title,
      plate,
      href: profileHref,
      press: () => follow(profileHref),
    });
  return signIn && button(words.app.signIn, signIn, { iconUrl: iconUrl("person") });
};

const newsPlate = ({ iconUrl: pictureUrl, title, line, danger, action }: HomeNews, pressWidth: number): UiBox =>
  notice({
    face: "boxed",
    tint: danger ? "bad" : "gold",
    urgent: danger,
    dense: true,
    iconUrl: pictureUrl,
    title,
    line: line ?? undefined,
    action: action && {
      ...button(action.word, action.press, {
        kind: "primary",
        size: "small",
        busy: action.busy ? action.word : undefined,
      }),
      width: pressWidth,
    },
  });

const desktopNews = (news: HomeNews): UiBox => {
  const plate = newsPlate(news, NEWS.press.desktop);
  const wanted = Math.ceil(sizeWithin(plate, Infinity).width);
  return { ...plate, width: Math.min(NEWS.most, Math.max(NEWS.least, wanted)) };
};

const linkCard = ({ isLinkUnknown, invite }: HomeFacts, width: number): UiBox | null => {
  if (isLinkUnknown) return { ...unknownLinkNotice(), width };
  return invite && row([inviteCard(invite, width)]);
};

const phoneHead = (facts: HomeFacts, { width }: PlaceScreen): UiBox => {
  const { side, top, headHeight, plateWidth } = placeMeasures(true);
  const inside = width - side * 2;
  const narrow = width < NARROW_HEAD.under;
  const gap = narrow ? NARROW_HEAD.gap : HEAD_GAP;
  const held = facts.purse && heldFragments(facts.purse, facts.follow, { phone: true, narrow });
  const atRight = row([held, settingsDoor(facts, true)], { gap, align: "center" });
  const room = inside - sizeWithin(atRight, inside).width - gap;
  const waits = facts.news?.action ? { ...newsPlate(facts.news, NEWS.press.phone), width: inside } : null;
  return column(
    [
      row(
        [whoStands(facts, { width: Math.min(plateWidth, room), most: room, phone: true, narrow }) ?? row([]), atRight],
        {
          height: headHeight,
          align: "center",
          justify: "between",
        },
      ),
      waits,
      linkCard(facts, inside),
      facts.failure && failurePlate(facts.failure),
    ],
    { width: inside, gap: STACK_GAP, offset: [side, top] },
  );
};

const desktopHead = (facts: HomeFacts, { width }: PlaceScreen): UiBox => {
  const { side, top, plateWidth } = placeMeasures(false);
  const inside = width - side * 2;
  const atRight = row([facts.purse && purseLine(facts.purse, facts.follow), settingsDoor(facts, false)], {
    gap: HEAD_GAP * 2,
    align: "center",
  });
  const most = inside - sizeWithin(atRight, inside).width - HEAD_GAP;
  const atLeft = column(
    [
      whoStands(facts, { width: plateWidth, most, phone: false }),
      facts.news && desktopNews(facts.news),
      linkCard(facts, facts.isLinkUnknown ? NEWS.most : INVITE_WIDTH),
      facts.failure && failurePlate(facts.failure),
    ],
    { gap: STACK_GAP, align: "start" },
  );
  return row([atLeft, atRight], {
    width: inside,
    offset: [side, top],
    align: "start",
    justify: "between",
  });
};

const atTheFoot = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { doors, play } = facts;
  const { foot } = placeMeasures(screen.phone);
  const note = play.note !== null && text(play.note, outlined(TYPE.strong), TONE.ink, { lines: 1, align: "center" });
  const shown = doors
    ? column(
        [
          note,
          placeDoorsBar(
            { ...facts, doors },
            { play: { ...play, spoken: [play.word, play.note].filter(Boolean).join(", ") } },
            screen,
          ),
        ],
        { gap: NOTE_ABOVE, align: "center" },
      )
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
