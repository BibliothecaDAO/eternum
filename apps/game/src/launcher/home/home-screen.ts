import { words } from "@/ui/design-system/kit/words";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, notice, outlined, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { barFoot, type PlaceDoors, placeDoorsBar, placeHead, placeMeasures, underHead } from "../place-frame";
import type { Purse } from "../use-purse";
import type { HomeNews } from "./home-news";

export interface HomeFacts extends Omit<PlaceDoors, "doors"> {
  purse: Purse | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { word: string; note: string | null; href?: string; press: () => void };
  doors: PlaceDoors["doors"] | null;
}

export interface ThingSign {
  word: string;
  at: readonly [x: number, y: number];
}

const NOTE_ABOVE = 6;
const SIGN_ABOVE = 4;
const NEWS = { least: 250, most: 340, press: { phone: 96, desktop: 80 } } as const;
const INVITE_WIDTH = 380;
const FOOT_ALONE = 24;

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

const underTheHead = (facts: HomeFacts, { width, phone }: PlaceScreen): UiChildren => {
  const { news, failure } = facts;
  const inside = width - placeMeasures(phone).side * 2;
  const failed = failure && failurePlate(failure);
  if (phone) {
    const waits = news?.action && { ...newsPlate(news, NEWS.press.phone), width: inside };
    return [waits, linkCard(facts, inside), failed];
  }
  return [news && desktopNews(news), linkCard(facts, facts.isLinkUnknown ? NEWS.most : INVITE_WIDTH), failed];
};

const atTheFoot = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { doors, play } = facts;
  const chat = screen.phone && doors?.chat.isOpen;
  const middle = chat
    ? { word: words.launcherVictory.home, leadsBack: true, press: () => facts.follow(doors.chat.href) }
    : { ...play, spoken: [play.word, play.note].filter(Boolean).join(", ") };
  const note =
    !chat && play.note !== null && text(play.note, outlined(TYPE.strong), TONE.ink, { lines: 1, align: "center" });
  const shown = doors
    ? column([note, placeDoorsBar({ ...facts, doors }, { middle }, screen)], { gap: NOTE_ABOVE, align: "center" })
    : bigButton(play, screen);
  return stack([shown], {
    width: screen.width,
    height: screen.height,
    pad: [0, 0, doors ? barFoot(screen.phone) : FOOT_ALONE, 0],
    align: "end",
    justify: "center",
  });
};

const signOverThing = ({ word, at: [x, y] }: ThingSign, { width, phone }: PlaceScreen): UiBox => {
  const sign = stack([text(word, outlined(TYPE.strongLarge), TONE.ink, { lines: 1 })], {
    untouched: true,
    silent: true,
  });
  const size = sizeWithin(sign, width);
  const left = Math.max(0, Math.min(x - size.width / 2, width - size.width));
  return { ...sign, offset: [left, Math.max(underHead(phone).top, y - size.height - SIGN_ABOVE)] };
};

export const homeScreen = (facts: HomeFacts, screen: PlaceScreen, sign: ThingSign | null = null): UiBox =>
  stack(
    [
      sign && signOverThing(sign, screen),
      placeHead({ ways: facts, purse: facts.purse, under: underTheHead(facts, screen) }, screen),
      atTheFoot(facts, screen),
    ],
    {
      width: screen.width,
      height: screen.height,
    },
  );
