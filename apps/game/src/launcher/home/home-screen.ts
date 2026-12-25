import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, notice, outlined, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { type PlaceDoors, placeDoorsBar, placeHead, placeMeasures } from "../place-frame";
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

const NOTE_ABOVE = 6;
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
  stack(
    [
      placeHead({ ways: facts, purse: facts.purse, under: underTheHead(facts, screen) }, screen),
      atTheFoot(facts, screen),
    ],
    {
      width: screen.width,
      height: screen.height,
    },
  );
