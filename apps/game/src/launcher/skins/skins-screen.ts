import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { formatExact } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import type { SkinsSight } from "@/three/launcher/skins-stand";
import { HOME_PATH } from "../places-route";
import { badge, button, iconButton, loadingRows, panel, read, shelf, tabs, TONE, TYPE } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { FINGER_PRESS, PLATE_LETTERS } from "@/three/ui/ui-look";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { insidePanel, inTheMiddle, type PlaceDoors, placeMeasures, placeOnBar, type PlaceRoom } from "../place-frame";
import type { Purse } from "../use-purse";
import type { ArmySkinChoice, SkinAction, SkinCard, SkinsView } from "./use-skins-view";

type Wardrobe = Extract<SkinsView, { state: "ready" }>;

interface SkinsFacts {
  view: SkinsView;
  hasLanded: boolean;
  purse: Purse | null;
  ways: PlaceDoors;
}

interface SkinsLinks {
  linkWallet: () => void;
  keepClear: (height: number, leftInset: number) => void;
  open: (path: string) => void;
}

interface SkinFace {
  key: string;
  name: string;
  pictureUrl: string;
  isHeld: boolean;
  worn: boolean;
  picked: boolean;
  state: string;
  pick: () => void;
  attributes: Record<string, string>;
}

const { SEAL_FRAGMENTS } = nativeFragmentConstants;
const SEAL_IN_SHOP = `${FRAGMENTS_PATH}?buy=seal`;

const UNHELD = 0.62;

const ROW_GAP = 8;
const OVER_PANEL = 16;
const LAYOUT = {
  phone: {
    width: 374,
    pad: [8, 12, 8, 12],
    gap: 4,
    card: { picture: 64, room: 10 },
    state: { letters: PLATE_LETTERS.phone.line, icon: 13, height: { castle: 18, army: 32 } },
    name: { height: 42, title: { size: 16, line: 20 }, line: PLATE_LETTERS.phone.line },
    tabs: 112,
  },
  desktop: {
    width: 570,
    pad: [12, 14, 12, 14],
    gap: 6,
    card: { picture: 72, room: 12 },
    state: { letters: PLATE_LETTERS.desktop.line, icon: 16, height: { castle: 20, army: 20 } },
    name: { height: 44, title: { size: 20, line: 24 }, line: PLATE_LETTERS.desktop.line },
  },
} as const;

const besideCastle = (screen: PlaceScreen) => screen.phone && screen.width > screen.height;
const layoutOf = ({ phone }: PlaceScreen) => LAYOUT[phone ? "phone" : "desktop"];
const stateOf = (worn: boolean, standing: keyof typeof words.cosmetics.states): string =>
  worn ? words.cosmetics.states.worn : words.cosmetics.states[standing];

const castleFace = ({ id, name, pictureUrl, standing, worn, picked, pick }: SkinCard): SkinFace => ({
  key: id,
  name,
  pictureUrl,
  isHeld: standing === "owned",
  worn,
  picked,
  state: stateOf(worn, standing),
  pick,
  attributes: { "data-skin": id, "data-standing": standing, ...(worn && { "data-equipped": "" }) },
});

const armyFace = ({ id, name, pictureUrl, held, worn, picked, inSeal, pick }: ArmySkinChoice): SkinFace => ({
  key: id,
  name,
  pictureUrl,
  isHeld: held,
  worn,
  picked,
  state: stateOf(worn, held ? "owned" : inSeal ? "seal" : "wallet"),
  pick,
  attributes: { "data-army-skin": id, "data-held": String(held), ...(worn && { "data-worn": "" }) },
});

const stateLine = ({ worn, state, isHeld }: SkinFace, width: number, height: number, screen: PlaceScreen): UiNode => {
  const { letters } = layoutOf(screen).state;
  const lines = Math.floor(height / letters.line);
  const color = worn ? TONE.gold : isHeld ? TONE.ink : TONE.muted;
  return row([text(state, letters, color, { width, lines, align: "center" })], { width, height, justify: "center" });
};

const skinCard = (skin: SkinFace, section: SkinsSight, width: number, screen: PlaceScreen): UiBox => {
  const { key, name, pictureUrl, isHeld, worn, picked, state, pick, attributes } = skin;
  const { card, state: line } = layoutOf(screen);
  const compact = besideCastle(screen);
  const picture = compact ? 38 : card.picture;
  const title = compact ? line.letters : TYPE.labelStrong;
  const lines = compact ? 2 : 1;
  const stateHeight = compact ? line.letters.line : line.height[section];
  const height = Math.max(FINGER_PRESS, title.line * lines + stateHeight + (compact ? 0 : picture + card.room));
  const painted = stack(
    [
      image(pictureUrl, picture, { opacity: isHeld || picked ? 1 : UNHELD }),
      worn && { ...column([image(courtIcon("check"), line.icon + 2)]), offset: [picture - line.icon - 4, 0] as const },
      !isHeld && {
        ...badge({ iconUrl: courtIcon("lock"), size: compact ? "regular" : "large", face: "outlined" }),
        offset: [picture - (compact ? 18 : 24), 0] as const,
      },
    ],
    { width: picture, height: picture },
  );
  const captionWidth = width - 8 - (compact ? picture : 0);
  const caption = column(
    [
      text(name, title, TONE.ink, { lines, align: "center", width: captionWidth, shrink: true }),
      state !== name && stateLine(skin, captionWidth, stateHeight, screen),
    ],
    { width: captionWidth, align: "center" },
  );
  const arrange = compact ? row : column;
  const inside = arrange([painted, caption], { width, height, align: "center", justify: "center" });
  return panel({
    key,
    face: picked ? "lit" : "well",
    edge: picked ? "gold" : undefined,
    width,
    height,
    press: pick,
    voice: "click",
    label: [name, !isHeld && words.cosmetics.locked, state !== name && state].filter(Boolean).join(", "),
    attributes: { ...attributes, "aria-pressed": String(picked) },
    body: [inside],
  });
};

const strip = (view: Wardrobe, width: number, screen: PlaceScreen): UiBox => {
  const { gap } = layoutOf(screen);
  const skins = view.section === "army" ? view.armySkins.map(armyFace) : view.cards.map(castleFace);
  return shelf({
    key: view.section,
    label: view.section === "army" ? words.armySkins.army : words.cosmetics.castle,
    width,
    gap,
    inSight: Math.min(skins.length, screen.phone ? 3 : 4),
    count: skins.length,
    chosen: skins.findIndex(({ picked }) => picked),
    cards: (cardWidth) => skins.map((skin) => skinCard(skin, view.section, cardWidth, screen)),
  });
};

const sealButton = (isAffordable: boolean, { open }: SkinsLinks): UiBox =>
  button(formatExact(SEAL_FRAGMENTS), () => open(SEAL_IN_SHOP), {
    kind: isAffordable ? "send" : "secondary",
    tint: isAffordable ? "ink" : "bad",
    iconUrl: courtIcon("fragment"),
    href: SEAL_IN_SHOP,
    spoken: words.armySkins.sealFor(SEAL_FRAGMENTS),
  });

const sections = (view: Wardrobe, phone: boolean): UiBox =>
  tabs({
    label: words.launcherHome.skins,
    phone,
    choices: [
      { key: "castle", label: words.cosmetics.castle },
      { key: "army", label: words.armySkins.army },
    ],
    chosen: view.section,
    choose: view.open,
  });

const ranks = (view: Wardrobe, phone: boolean): UiBox =>
  tabs({
    label: words.rank,
    phone,
    choices: view.ranks.map(({ key, name }) => ({ key, label: name })),
    chosen: view.ranks.find(({ picked }) => picked)?.key ?? null,
    choose: (chosen) => view.ranks.find(({ key }) => key === chosen)?.pick(),
  });

const nameLine = (view: Wardrobe, facts: SkinsFacts, links: SkinsLinks, width: number, screen: PlaceScreen): UiBox => {
  const { height, title, line } = layoutOf(screen).name;
  return row(
    [
      column(
        [
          text(view.name, { ...TYPE.heading, ...title }, TONE.ink, {
            lines: 1,
            shrink: true,
            element: { tag: "h2" },
          }),
          text(saidOf(view, facts.purse?.fragments ?? null), line, TONE.muted, { lines: 2, shrink: true }),
        ],
        { grow: 1, shrink: true },
      ),
      actionButton(view.action, facts.purse?.fragments ?? null, links),
    ],
    { width, height, gap: 10, align: "center" },
  );
};

const saidOf = ({ action, line }: Wardrobe, fragments: number | null): string => {
  if (action.kind === "note") return action.line;
  if (action.kind === "seal" && fragments !== null && fragments < SEAL_FRAGMENTS)
    return words.armySkins.sealShort(SEAL_FRAGMENTS - fragments);
  return line;
};

function actionButton(action: SkinAction, fragments: number | null, links: SkinsLinks): UiBox | null {
  const { linkWallet, open } = links;
  switch (action.kind) {
    case "wallet":
      return button(words.cosmetics.connectWallet, linkWallet);
    case "sign-in":
      return button(words.cosmetics.signInToEquip, action.press);
    case "equip": {
      const { label, press, ...state } = action.button;
      return button(label, press, state);
    }
    case "worn": {
      if (!action.reset) return null;
      const { label, press, ...state } = action.reset;
      return button(label, press, state);
    }
    case "seal":
      return sealButton(fragments === null || fragments >= SEAL_FRAGMENTS, links);
    case "gift":
      return button(words.armySkins.openShop, () => open(FRAGMENTS_PATH), { href: FRAGMENTS_PATH });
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
  width: number,
): UiBox =>
  column(
    [
      read(line, { element: { tag: "p", attributes: { role: "alert" } } }),
      row(
        actions.map(
          (action): UiNode =>
            "href" in action
              ? button(action.label, () => open(action.href), { href: action.href, grow: 1 })
              : button(action.label, action.press, { disabled: pending, grow: 1 }),
        ),
        { gap: ROW_GAP },
      ),
      error && text(error, TYPE.label, TONE.bad),
    ],
    { width, gap: ROW_GAP },
  );

const wardrobe = (
  facts: SkinsFacts,
  view: Wardrobe,
  links: SkinsLinks,
  screen: PlaceScreen,
  room: PlaceRoom,
): UiBox => {
  const layout = layoutOf(screen);
  const { action } = view;
  const width = Math.min(layout.width, screen.width - placeMeasures(screen.phone).side * 2);
  const beside = besideCastle(screen);
  const pad = beside ? ([2, 4, 2, 4] as const) : layout.pad;
  const frame = { face: "pane", pad } as const;
  const inside = insidePanel(width, frame);
  const isCastle = view.section === "castle";
  const choices =
    beside && isCastle
      ? [
          row(
            [
              row([sections(view, true)], { width: LAYOUT.phone.tabs }),
              row([ranks(view, true)], { width: inside - LAYOUT.phone.tabs - layout.gap }),
            ],
            { width: inside, gap: layout.gap },
          ),
        ]
      : [
          row(
            [
              column([sections(view, screen.phone)], { grow: 1 }),
              screen.phone &&
                iconButton(words.close, courtIcon("close"), () => links.open(HOME_PATH), { kind: "close" }),
            ],
            { width: inside, gap: layout.gap, align: "center" },
          ),
          isCastle && row([ranks(view, screen.phone)], { width: inside }),
        ];
  const details =
    action.kind === "account"
      ? accountNotice(action.prompt, links.open, inside)
      : nameLine(view, facts, links, inside, screen);
  const most = room.foot - room.top - (beside ? 0 : placeMeasures(screen.phone).leastInSight + OVER_PANEL);
  const cards = strip(view, inside, screen);
  const whole = panel({
    ...frame,
    section: true,
    label: words.launcherHome.skins,
    attributes: { "data-skins": view.shown.id },
    width,
    maxHeight: most,
    gap: layout.gap,
    body: beside
      ? [...choices, column([details], { scroll: {} }), cards]
      : [
          column([!screen.phone && read(words.launcherHome.skins, "title"), ...choices, details], {
            gap: layout.gap,
            scroll: {},
          }),
          cards,
        ],
  });
  const top = room.foot - heightWithin(whole, width);
  const leftInset = beside ? width + placeMeasures(screen.phone).side : 0;
  links.keepClear(screen.height - (beside ? room.foot : top) + OVER_PANEL, leftInset);
  return { ...whole, offset: [beside ? placeMeasures(screen.phone).side : (screen.width - width) / 2, top] };
};

const atTheCastle = (facts: SkinsFacts, links: SkinsLinks, screen: PlaceScreen, room: PlaceRoom): UiChildren => {
  const drawn =
    facts.view.state === "loading"
      ? inTheMiddle(loadingRows(words.homeStep.loading, "ring"), screen, room)
      : wardrobe(facts, facts.view, links, screen, room);
  return facts.hasLanded ? [drawn] : [];
};

export const skinsScreen = (facts: SkinsFacts, links: SkinsLinks, screen: PlaceScreen): UiBox => {
  const { ways, purse } = facts;
  return placeOnBar(
    {
      ways,
      purse,
      isSpending: true,
      chosen: ways.doors.skins.href,
      body: (room) => atTheCastle(facts, links, screen, room),
    },
    screen,
  );
};
