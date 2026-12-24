import type { PlaceScreen } from "@/three/launcher/place";
import { button, loadingRows, panel, read, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { PLATE_LETTERS } from "@/three/ui/ui-look";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { inTheMiddle, type PlaceDoors, placeMeasures, placeOnBar, type PlaceRoom } from "../place-frame";
import { PLACE_TITLES } from "../place-titles";
import { ISLANDS_PATH } from "../places-route";
import type { Purse } from "../use-purse";
import { heightOfWholeRows } from "../whole-rows";
import type { ArmySkinChoice, SkinAction, SkinCard, SkinsView } from "./use-skins-view";

type Wardrobe = Extract<SkinsView, { state: "ready" }>;

interface SkinsFacts {
  view: SkinsView;
  purse: Purse | null;
  ways: PlaceDoors;
}

interface SkinsLinks {
  linkWallet: () => void;
  open: (path: string) => void;
  keepClear: (height: number) => void;
}

interface SkinFace {
  key: string;
  name: string;
  pictureUrl: string;
  isHeld: boolean;
  worn: boolean;
  picked: boolean;
  pick: () => void;
  attributes: Record<string, string>;
}

const GAP = 6;
const BESIDE_SHELF = 12;
const RIM_AIR = 3;
const UNDER_LINE = 5;
const UNHELD = 0.8;
const DESKTOP_WIDTH = 430;
const LAYOUT = {
  phone: {
    across: 4,
    card: { height: 76, picture: 34, gap: 1, pad: [2, 6, 2, 6], letters: PLATE_LETTERS.phone.line },
    lock: { size: 15, right: 23, top: 7 },
    name: { height: 52, title: TYPE.strong, line: PLATE_LETTERS.phone.line },
    army: { height: 28, side: 16 },
    linesInSight: 3,
  },
  desktop: {
    across: 3,
    card: { height: 136, picture: 72, gap: 4, pad: [0, 8, 0, 8], letters: PLATE_LETTERS.desktop.line },
    lock: { size: 18, right: 28, top: 10 },
    name: { height: 60, title: TYPE.strong, line: PLATE_LETTERS.desktop.line },
    army: { height: 34, side: 16 },
    linesInSight: Infinity,
  },
} as const;

const layoutOf = ({ phone }: PlaceScreen) => LAYOUT[phone ? "phone" : "desktop"];

const castleFace = ({ id, name, icon, standing, worn, picked, pick }: SkinCard): SkinFace => ({
  key: id,
  name,
  pictureUrl: iconUrl(icon, 128),
  isHeld: standing === "owned",
  worn,
  picked,
  pick,
  attributes: { "data-skin": id, "data-standing": standing, ...(worn && { "data-equipped": "" }) },
});

const armyFace = ({ id, name, icon, held, worn, picked, pick }: ArmySkinChoice): SkinFace => ({
  key: id,
  name,
  pictureUrl: iconUrl(icon, 128),
  isHeld: held,
  worn,
  picked,
  pick,
  attributes: { "data-army-skin": id, "data-held": String(held), ...(worn && { "data-worn": "" }) },
});

const skinCard = (skin: SkinFace, width: number, screen: PlaceScreen): UiBox => {
  const { key, name, pictureUrl, isHeld, worn, picked, pick, attributes } = skin;
  const { card, lock } = layoutOf(screen);
  const { height, picture, gap, pad, letters } = card;
  const inside = column(
    [
      image(pictureUrl, picture, { opacity: isHeld ? 1 : UNHELD }),
      text(name, letters, picked ? TONE.gold : TONE.ink, { lines: 2, align: "center" }),
    ],
    { width, height, align: "center", justify: "center", gap, pad },
  );
  const inTheCorner = (sign: "lock" | "check") => ({
    ...column([image(iconUrl(sign), lock.size)]),
    offset: [width - lock.right, lock.top] as const,
  });
  return panel({
    key,
    face: "block",
    width,
    height,
    chosen: picked,
    press: pick,
    voice: "click",
    attributes: { ...attributes, "aria-pressed": String(picked) },
    body: [stack([inside, !isHeld && inTheCorner("lock"), worn && inTheCorner("check")], { width, height })],
  });
};

const cardLines = (skins: readonly SkinFace[], width: number, screen: PlaceScreen): UiBox[] => {
  const { across } = layoutOf(screen);
  const cardWidth = (width - GAP * (across - 1)) / across;
  return Array.from({ length: Math.ceil(skins.length / across) }, (_, line) =>
    row(
      skins.slice(line * across, (line + 1) * across).map((skin) => skinCard(skin, cardWidth, screen)),
      { gap: GAP },
    ),
  );
};

const armyHead = (width: number, screen: PlaceScreen): UiBox => {
  const { height, side } = layoutOf(screen).army;
  const letters = screen.phone ? TYPE.placeLeast : TYPE.placeFar;
  const said = text(words.armySkins.title, letters, TONE.ink, { lines: 1, element: { tag: "h2" } });
  return panel({
    key: "army",
    face: "well",
    width,
    height,
    body: [row([said], { width, height, pad: [0, side, 0, side], align: "center" })],
  });
};

const shelf = (view: Wardrobe, width: number, room: number, screen: PlaceScreen): UiBox => {
  const inside = width - RIM_AIR - BESIDE_SHELF;
  const castles = cardLines(view.cards.map(castleFace), inside, screen);
  const rows = [...castles, armyHead(inside, screen), ...cardLines(view.armySkins.map(armyFace), inside, screen)];
  const inSight = rows.slice(0, layoutOf(screen).linesInSight + 1);
  return column(rows, {
    width,
    gap: GAP,
    pad: [RIM_AIR, BESIDE_SHELF, RIM_AIR, RIM_AIR],
    scroll: {
      maxHeight: RIM_AIR * 2 + heightOfWholeRows(inSight, { width: inside, gap: GAP, room: room - RIM_AIR * 2 }),
    },
  });
};

const ranks = (view: Wardrobe, phone: boolean): UiBox =>
  tabs({
    label: words.rank,
    phone,
    choices: view.ranks.map(({ key, name }) => ({ key, label: name })),
    chosen: view.ranks.find(({ picked }) => picked)?.key ?? null,
    choose: (chosen) => view.ranks.find(({ key }) => key === chosen)?.pick(),
  });

const nameLine = (view: Wardrobe, links: SkinsLinks, width: number, screen: PlaceScreen): UiBox => {
  const { height, title, line } = layoutOf(screen).name;
  const said = view.action.kind === "note" ? view.action.line : view.line;
  const named = row(
    [
      column(
        [
          text(view.name, title, TONE.ink, { lines: 1, shrink: true, element: { tag: "h2" } }),
          text(said, line, TONE.muted, { lines: 2, shrink: true }),
        ],
        { grow: 1, shrink: true },
      ),
      actionButton(view.action, links),
    ],
    { width, height, gap: 10, align: "center", pad: [0, 14, UNDER_LINE, 16] },
  );
  return panel({ face: "well", width, height, body: [named] });
};

function actionButton(action: SkinAction, { linkWallet }: SkinsLinks): UiBox | null {
  switch (action.kind) {
    case "wallet":
      return button(words.cosmetics.connectWallet, linkWallet);
    case "sign-in":
      return button(words.cosmetics.signInToEquip, action.press, { kind: "primary" });
    case "equip": {
      const { label, press, ...state } = action.button;
      return button(label, press, { kind: "primary", ...state });
    }
    case "worn": {
      if (!action.reset) return null;
      const { label, press, ...state } = action.reset;
      return button(label, press, state);
    }
    case "loading":
    case "note":
    case "locked":
    case "army":
    case "account":
      return null;
  }
}

const accountNotice = (
  { line, pending, error, actions }: Extract<SkinAction, { kind: "account" }>["prompt"],
  open: SkinsLinks["open"],
): UiBox =>
  panel({
    body: [
      column(
        [
          read(line, { element: { tag: "p", attributes: { role: "alert" } } }),
          ...actions.map(
            (action): UiNode =>
              "href" in action
                ? button(action.label, () => open(action.href), { href: action.href })
                : button(action.label, action.press, { disabled: pending }),
          ),
          error && text(error, TYPE.label, TONE.bad),
        ],
        { gap: 8 },
      ),
    ],
  });

const wardrobe = (view: Wardrobe, links: SkinsLinks, screen: PlaceScreen, room: PlaceRoom): UiBox => {
  const { side } = placeMeasures(screen.phone);
  const width = screen.phone ? screen.width - side * 2 : DESKTOP_WIDTH;
  const { action } = view;
  const above = column(
    [
      ranks(view, screen.phone),
      nameLine(view, links, width, screen),
      action.kind === "account" && accountNotice(action.prompt, links.open),
    ],
    { width, gap: GAP },
  );
  const forShelf = room.foot - room.top - heightWithin(above, width) - GAP;
  const whole = column([above, shelf(view, width, forShelf, screen)], {
    width,
    gap: GAP,
    element: { tag: "section", label: words.launcherHome.skins, attributes: { "data-skins": view.shown.id } },
  });
  const top = screen.phone ? room.foot - heightWithin(whole, width) : room.top;
  links.keepClear(screen.height - (screen.phone ? top : room.foot));
  return { ...whole, offset: [side, top] };
};

const atTheCastle = (view: SkinsView, links: SkinsLinks, screen: PlaceScreen, room: PlaceRoom): UiChildren =>
  view.state === "loading"
    ? [inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)]
    : [wardrobe(view, links, screen, room)];

export const skinsScreen = ({ view, purse, ways }: SkinsFacts, links: SkinsLinks, screen: PlaceScreen): UiBox =>
  placeOnBar(
    {
      title: PLACE_TITLES.skins,
      ways,
      purse,
      chosen: ways.doors.skins.href,
      play: { word: words.app.play, href: ISLANDS_PATH, press: () => ways.follow(ISLANDS_PATH) },
      body: (room) => atTheCastle(view, links, screen, room),
    },
    screen,
  );
