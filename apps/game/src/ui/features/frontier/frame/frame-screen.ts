import { DOCKED_CHAT } from "@/launcher/windows/chat-size";
import { DESKTOP_RAIL, type FramePart, type FramePlaceName } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin, sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { HUD_LAYOUT, HUD_MAP_LEAST_SHARE } from "@/tokens";
import { HUD_COLUMN_MARK, HUD_FOOT_MARK, HUD_TOP_MARK } from "@/three/utils/labels/hud-clearance";

import {
  type HudCorner,
  type HudForm,
  type HudGroup,
  HUD_SEATS,
  type HudSeat,
  type HudSeats,
  isAtTheTop,
  OPENED,
  type Picked,
  seated,
  seatOf,
  sideOf,
} from "./hud-seats";

import { LEAST_MARGIN } from "./safe-area";
import { barAcross, type QuestView } from "./top-bar";
import { tracker } from "./tracker";
import { TOOL_FOOT } from "./places";

const GAP = 6;
const UNDER_BAR_GAP = 8;
const { edge: EDGE, bar: BAR } = DESKTOP_RAIL;
const RAIL = 384;
const SIDEWAYS_FOOT = 72;
const CHAT_LEAST = 260;
const COLUMN_GAP = 16;
const TABLET_RAIL = 380;
const SIDE_COLUMN = 360;
const SIDE_RAIL = 64;
const RAIL_BADGE_ROOM = 8;
const TRAY_SHARE = 0.35;
const PAGE_SHARE = 0.52;
const TALL_SHARE = 0.72;
const BESIDE_GAP = 8;
const BADGE_ROOM = 2;
const BADGE_RISE = 14;
const MARKS_BESIDE_A_PANEL = 2;
const LAYER_MENU = { desktop: 192, phone: 250 };

const FILLS: ReadonlySet<HudGroup> = new Set([
  "boss",
  "watching",
  "places",
  "armies",
  "tray",
  "power",
  "visit",
  "lesson",
  "notice",
  "sheet",
  "menu",
  "realmCard",
  "today",
]);
const ON_A_COMPUTER: Partial<Record<HudGroup, number>> = {
  boss: 620,
  notice: RAIL,
  chat: DOCKED_CHAT.match,
  today: 352,
};

export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface GroupSpace {
  width: number;
  room: number;
  upright: boolean;
}

type DrawGroup = (space: GroupSpace) => UiNode | readonly UiNode[];

const STOOD = {
  lesson: "lesson",
  notice: "notice",
  minimap: "minimap",
  today: "underBar",
  chat: "chat",
} as const satisfies Partial<Record<HudGroup, FramePlaceName>>;

type StoodGroup = keyof typeof STOOD;

export type FrameGroups = Readonly<Record<Exclude<HudGroup, StoodGroup | "sheet">, DrawGroup | null>>;

export interface FrameView {
  quest?: QuestView | null;
  form: HudForm;
  safe: SafeArea;
  keyboard: number;
  noticeFoot: number;
  partIn: (name: FramePlaceName) => FramePart | null;
  coveredByWeb: boolean;
  picked: Picked;

  groups: FrameGroups;
  layers: { middle: number; draw: (width: number) => UiNode } | null;
}

interface Standing {
  group: HudGroup;
  seat: HudSeat;
  draw: DrawGroup;
}

const drawOf = (look: HudLook, view: FrameView, group: HudGroup): DrawGroup | null => {
  const part = (place: FramePlaceName): DrawGroup | null => {
    const stood = view.partIn(place);
    return stood && (({ width, room }) => stood.build({ width, height: room, look }));
  };
  if (group === "lesson") {
    const lesson = view.partIn("lesson");
    if (!view.quest && !lesson?.tracker) return part("lesson");
    const style = view.form === "tablet" ? { ...look, phone: false } : look;
    return ({ width, room }) => tracker(style, width, room, lesson, view.quest ?? null, view.partIn("quest"));
  }
  if (group === "sheet") return part("page") ?? part("sheet");
  return group in STOOD ? part(STOOD[group as StoodGroup]) : view.groups[group as keyof FrameGroups];
};

const standingOn = (look: HudLook, view: FrameView, seats: HudSeats): Standing[] => {
  const draws = new Map<HudGroup, DrawGroup>();
  const stands = (group: HudGroup) => {
    const draw = drawOf(look, view, group);
    if (draw) draws.set(group, draw);
    return draw !== null;
  };
  return seated(view.form, { stands, picked: view.picked, coveredByWeb: view.coveredByWeb }, seats).map(
    ({ group, seat }) => ({ group, seat, draw: draws.get(group)! }),
  );
};

const nodesOf = ({ draw }: Standing, space: GroupSpace): readonly UiNode[] => {
  const drawn = draw(space);
  return "kind" in drawn ? [drawn] : drawn;
};

const widthOf = (nodes: readonly UiNode[], gap: number): number =>
  nodes.reduce((sum, node) => sum + sizeWithin(node, Infinity).width, Math.max(0, nodes.length - 1) * gap);

const fills = ({ group }: Standing): boolean => FILLS.has(group);

const linesOf = (standing: readonly Standing[]): Standing[][] =>
  [...Map.groupBy(standing, ({ seat }) => seat.line).entries()]
    .toSorted(([one], [other]) => one - other)
    .map(([, line]) => line);

const fromTop = <Line>(lines: readonly Line[], top: boolean): Line[] => (top ? [...lines] : lines.toReversed());

const layerMenuAt = (
  { middle, draw }: NonNullable<FrameView["layers"]>,
  menuWidth: number,
  from: number,
  room: number,
): UiBox => {
  const left = Math.max(0, Math.min(room - menuWidth, middle - from - menuWidth / 2));
  return row([draw(menuWidth)], { pad: [0, 0, 0, left] });
};

export const frameScreen = (
  look: HudLook,
  view: FrameView,
  width: number,
  height: number,
  seats: HudSeats = HUD_SEATS,
): UiBox => {
  const visit = view.partIn("visit");
  if (visit) {
    const { top, right, bottom, left } = view.safe;
    return column([visit.build({ look, width: width - left - right, height: height - top - bottom })], {
      width,
      height,
      pad: [top, right, bottom, left],
    });
  }
  const standing = standingOn(look, view, seats);
  const content =
    view.form === "desktop"
      ? desktopFrame(view, standing, seats, width, height)
      : view.form === "sideways"
        ? sidewaysFrame(view, standing, seats, width, height)
        : uprightFrame(view, standing, seats, width, height);
  const { shade } = kitOf(look);
  const fade = Math.min(height / 2, look.phone ? 230 : 250);
  return stack(
    [shade(width, 110, "top", 0.65), { ...shade(width, fade, "foot", 0.95), offset: [0, height - fade] }, content],
    { width, height },
  );
};

const isMenuAtTheTop = (view: FrameView, seats: HudSeats): boolean => {
  const opener = seatOf(view.form, view.form === "desktop" || view.form === "tablet" ? "switch" : "places", seats);
  return opener !== null && isAtTheTop(opener);
};

const roomFor = (group: HudGroup, view: FrameView, height: number): number => {
  if (view.form === "sideways" && (group === "sheet" || group === "menu")) return height - SIDEWAYS_FOOT;
  if (group === "sheet") {
    if (view.partIn("page")?.size !== "tall") return Math.round(height * PAGE_SHARE);
    return view.form === "phone" ? height : Math.round(height * TALL_SHARE);
  }
  if (group === "tray") return Math.round(height * TRAY_SHARE);
  return ["realmCard", "today", "menu"].includes(group) ? Math.round(height * TALL_SHARE) : height;
};

const spaceFor = (view: FrameView, { group }: Standing, width: number, height: number): GroupSpace => ({
  width,
  room: roomFor(group, view, height),
  upright: view.form !== "sideways",
});

const barOf = (view: FrameView, line: readonly Standing[], width: number, height: number): UiBox => {
  if (view.form === "tablet")
    return stack(
      line.flatMap((each) => nodesOf(each, spaceFor(view, each, width, height))),
      { width, justify: "center", align: "start" },
    );
  const besideStores = new Map(
    line
      .filter(({ group }) => group !== "stock")
      .map((each) => [each, nodesOf(each, spaceFor(view, each, width, height))]),
  );
  const left = width - [...besideStores.values()].reduce((taken, nodes) => taken + widthOf(nodes, 0), 0);
  const on = (side: ReturnType<typeof sideOf>) =>
    line
      .filter(({ seat }) => sideOf(seat) === side)
      .flatMap((each) => besideStores.get(each) ?? nodesOf(each, spaceFor(view, each, left, height)));
  return barAcross({ left: on("left"), middle: on("middle"), right: on("right") }, width);
};

const acrossThePage = (view: FrameView, line: readonly Standing[], width: number, height: number): UiNode => {
  const fitting = new Map(
    line.filter((each) => !fills(each)).map((each) => [each, nodesOf(each, spaceFor(view, each, width, height))]),
  );
  const filling = line.length - fitting.size;
  const taken = [...fitting.values()].reduce((sum, nodes) => sum + widthOf(nodes, BESIDE_GAP) + BESIDE_GAP, 0);
  const left = (width - taken - Math.max(0, filling - 1) * BESIDE_GAP) / Math.max(1, filling);
  const on = (side: ReturnType<typeof sideOf>) =>
    line
      .filter(({ seat }) => sideOf(seat) === side)
      .flatMap((each) => fitting.get(each) ?? nodesOf(each, spaceFor(view, each, left, height)));
  const [before, after] = [[...on("left"), ...on("middle")], on("right")];
  const nodes = [...before, ...after];
  const hasRoomBetween = width - widthOf(nodes, BESIDE_GAP) > BESIDE_GAP;
  if (after.length > 0 && hasRoomBetween)
    return row([...before, column([], { grow: 1 }), ...after], { width, gap: BESIDE_GAP, align: "center" });
  return nodes.length === 1 && filling > 0
    ? nodes[0]!
    : row(nodes, { gap: BESIDE_GAP, wrap: filling === 0, align: "center" });
};

const rowsFromTheRight = (nodes: readonly UiNode[], perRow: number): UiBox[] => {
  const rows: UiBox[] = [];
  for (let end = nodes.length; end > 0; end -= perRow)
    rows.push(row(nodes.slice(Math.max(0, end - perRow), end), { gap: BESIDE_GAP, align: "start", justify: "end" }));
  return rows;
};

const besideEachOther = (view: FrameView, sides: readonly Standing[], width: number, height: number): UiNode => {
  const top = isAtTheTop(sides[0]!.seat);
  const left = linesOf(sides.filter(({ seat }) => sideOf(seat) === "left"));
  const right = linesOf(sides.filter(({ seat }) => sideOf(seat) === "right"));
  const besideAPanel = view.form !== "tablet" && left.some((line) => line.some(fills));
  const drawnRight = (panelWidth: number) =>
    right.flatMap((line) => {
      if (line.some(fills)) return [acrossThePage(view, line, panelWidth, height)];
      const nodes = line.flatMap((each) => nodesOf(each, spaceFor(view, each, width, height)));
      return rowsFromTheRight(nodes, besideAPanel ? MARKS_BESIDE_A_PANEL : Infinity);
    });
  const panelRight = right.some((line) => line.some(fills));
  const rightPanel = view.form === "tablet" ? TABLET_RAIL : besideAPanel ? (width - BESIDE_GAP) / 2 : width;
  const rightNodes = drawnRight(rightPanel);
  const rightWidth = panelRight
    ? rightPanel
    : Math.max(0, ...rightNodes.map((node) => sizeWithin(node, Infinity).width + BADGE_ROOM));
  const kept = view.form === "tablet" ? TABLET_RAIL : rightWidth;
  const leftWidth = kept > 0 ? width - kept - BESIDE_GAP : width;
  const leftNodes = left.map((line) => acrossThePage(view, line, leftWidth, height));
  const columnOf = (nodes: readonly UiNode[], pad?: UiBox["pad"]) =>
    column(fromTop(nodes, top), { gap: BESIDE_GAP, align: pad ? "end" : undefined, pad });
  return row(
    [
      leftNodes.length > 0 && { ...columnOf(leftNodes), width: leftWidth },
      column([], { grow: 1 }),
      rightNodes.length > 0 &&
        (panelRight ? { ...columnOf(rightNodes), width: rightPanel } : columnOf(rightNodes, [0, BADGE_ROOM, 0, 0])),
    ],
    { width, align: top ? "start" : "end" },
  );
};

const bandOf = (view: FrameView, standing: readonly Standing[], width: number, height: number): UiNode[] => {
  const bands: UiNode[] = [];
  let sides: Standing[] = [];
  const closeSides = () => {
    if (sides.length > 0) bands.push(besideEachOther(view, sides, width, height));
    sides = [];
  };
  for (const line of linesOf(standing)) {
    const middle = line.filter(({ seat }) => sideOf(seat) === "middle");
    if (middle.length === 0) sides.push(...line);
    else {
      closeSides();
      bands.push(acrossThePage(view, line, width, height));
    }
  }
  closeSides();
  return bands;
};

const bandsUpFrom = (view: FrameView, standing: readonly Standing[], width: number, height: number): UiNode[] =>
  bandOf(view, standing, width, height).toReversed();

const openedWithin =
  (most: number) =>
  (each: Standing): Standing =>
    OPENED.has(each.group)
      ? { ...each, draw: (space) => each.draw({ ...space, room: Math.min(space.room, most) }) }
      : each;

const uprightFrame = (
  view: FrameView,
  standing: readonly Standing[],
  seats: HudSeats,
  width: number,
  height: number,
): UiBox => {
  const { safe, keyboard } = view;
  const inner = width - safe.left - safe.right;
  const typing = keyboard > 0;
  const tops = typing ? [] : standing.filter(({ seat }) => isAtTheTop(seat));
  const feet = standing.filter(({ seat }) => !isAtTheTop(seat) && !(typing && seat.line === 0));
  const onTheEdge = ({ seat }: Standing) => seat.line === 0;
  const inside = (each: Standing) => !onTheEdge(each);
  const bar = tops.some(onTheEdge) ? barOf(view, tops.filter(onTheEdge), inner, height) : null;
  const barFoot = safe.top + (bar ? heightWithin(bar, inner) : 0) + UNDER_BAR_GAP;
  const underNotice = view.noticeFoot > 0 ? Math.max(0, view.noticeFoot + UNDER_BAR_GAP - barFoot) : 0;
  const menuAtTheTop = isMenuAtTheTop(view, seats);
  const menu = view.layers && layerMenuAt(view.layers, LAYER_MENU.phone, safe.left, inner);
  const foot = typing ? 0 : Math.max(0, safe.bottom - LEAST_MARGIN);
  const edge = bandOf(view, feet.filter(onTheEdge), width, height).map((node) => {
    const fromSideToSide = column([node], { width });
    return stack([{ ...fromSideToSide, offset: [-safe.left, 0] as const }], {
      width: inner,
      height: heightWithin(fromSideToSide, width),
    });
  });
  const footTop = height - keyboard - foot - heightWithin(column(edge, { gap: GAP }), inner) - GAP;
  const least = Math.round(height * PAGE_SHARE);
  const aboveIn = (room: number, groups: readonly Standing[] = feet) =>
    column(bandsUpFrom(view, groups.filter(inside).map(openedWithin(room)), inner, height), { gap: GAP });
  const standingAbove = heightWithin(
    aboveIn(
      least,
      feet.filter(({ group }) => !OPENED.has(group)),
    ),
    inner,
  );
  const topRoom = Math.max(footTop - standingAbove - GAP - barFoot - underNotice, least);
  const between = tops.filter(inside);
  const belowBar = (groups: readonly Standing[]) =>
    column(bandOf(view, groups.map(openedWithin(topRoom)), inner, height), {
      gap: UNDER_BAR_GAP,
    });
  let under = belowBar(between);
  const topFoot = typing ? safe.top : barFoot + underNotice + heightWithin(under, inner) + UNDER_BAR_GAP;
  const limited = !typing && view.form === "phone" && view.partIn("sheet") && !view.partIn("page");
  const covered = Math.floor((height * (1 - HUD_MAP_LEAST_SHARE / 100) * width) / inner);
  const room = covered - (height - footTop) - barFoot - underNotice + UNDER_BAR_GAP;
  const withoutLesson =
    limited && between.some(({ group }) => group === "lesson")
      ? belowBar(between.filter(({ group }) => group !== "lesson"))
      : under;
  const available = typing
    ? Math.max(0, height - keyboard - parseFloat(HUD_LAYOUT["keyboard-min-map"]))
    : Math.max(footTop - topFoot, least);
  const tray = !view.partIn("page") && view.partIn("sheet")?.size === "tray";
  const sheetRoom = limited ? room - heightWithin(withoutLesson, inner) - standingAbove - GAP : available;
  const trayRoom = tray ? Math.round(height * TRAY_SHARE) - standingAbove : available;
  const above = aboveIn(Math.max(0, Math.min(available, sheetRoom, trayRoom)));
  if (under !== withoutLesson && heightWithin(above, inner) + heightWithin(under, inner) > room) under = withoutLesson;
  const bands = atBothEnds(
    column(
      [
        !typing &&
          column([bar, column([stack([under, menuAtTheTop && menu])], { pad: [underNotice, 0, 0, 0] })], {
            gap: UNDER_BAR_GAP,
          }),
      ],
      { element: { tag: "div", attributes: HUD_TOP_MARK } },
    ),
    column([stack([above, !menuAtTheTop && menu], { align: "end" }), ...edge], {
      gap: GAP,
      element: { tag: "div", attributes: HUD_FOOT_MARK },
    }),
    inner,
    height - keyboard - safe.top - foot,
  );
  return column([bands], { width, height: height - keyboard, pad: [safe.top, safe.right, foot, safe.left] });
};

const atBothEnds = (top: UiBox, foot: UiBox, width: number, height: number): UiBox =>
  stack(
    [
      stack([{ ...top, grow: 1 }], { width, height, align: "start" }),
      stack([{ ...foot, grow: 1 }], { width, height, align: "end" }),
    ],
    { width, height },
  );

const sidewaysFrame = (
  view: FrameView,
  standing: readonly Standing[],
  seats: HudSeats,
  width: number,
  height: number,
): UiBox => {
  const { safe } = view;
  const room = height - safe.top - safe.bottom;
  const open = width - safe.left - safe.right - SIDE_RAIL - SIDE_COLUMN - GAP * 2;
  const named = (group: HudGroup) => standing.find((each) => each.group === group);
  const places = named("places");
  const lesson = named("lesson");
  const inColumn = standing.filter((each) => each !== places && each !== lesson);
  const tops = inColumn.filter(({ seat }) => isAtTheTop(seat));
  const onTheBar = tops.filter(({ seat }) => seat.line === 0);
  const under = named("sheet") ? [] : tops.filter(({ seat }) => seat.line > 0);
  const feet = inColumn.filter(({ seat }) => !isAtTheTop(seat));
  return row(
    [
      column(places ? nodesOf(places, spaceFor(view, places, SIDE_RAIL, room)) : [], {
        width: SIDE_RAIL,
        pad: [RAIL_BADGE_ROOM, 0, 0, 0],
        element: { tag: "div", attributes: HUD_COLUMN_MARK },
      }),
      lessonOverMap(
        lesson ? nodesOf(lesson, spaceFor(view, lesson, Math.min(open, SIDE_COLUMN), room)) : [],
        open,
        room,
      ),
      column(
        [
          atBothEnds(
            column(
              [
                onTheBar.length > 0 && barOf(view, onTheBar, SIDE_COLUMN, room),
                ...bandOf(view, under, SIDE_COLUMN, room),
              ],
              { gap: GAP },
            ),
            column([view.layers?.draw(LAYER_MENU.phone), ...bandsUpFrom(view, feet, SIDE_COLUMN, room)], {
              gap: GAP,
            }),
            SIDE_COLUMN,
            room,
          ),
        ],
        { width: SIDE_COLUMN, element: { tag: "div", attributes: HUD_COLUMN_MARK } },
      ),
    ],
    { width, height, justify: "between", pad: [safe.top, safe.right, safe.bottom, safe.left] },
  );
};

const lessonOverMap = (lesson: readonly UiNode[], open: number, room: number): UiBox =>
  stack([lesson.length > 0 && row(lesson, { element: { tag: "div", attributes: HUD_FOOT_MARK } })], {
    width: open,
    height: room,
    align: "end",
  });

const desktopFrame = (
  view: FrameView,
  standing: readonly Standing[],
  seats: HudSeats,
  width: number,
  height: number,
): UiBox => {
  const inner = width - EDGE * 2;
  const top = view.groups.places && width < 1440 ? TOOL_FOOT + UNDER_BAR_GAP : DESKTOP_RAIL.top;
  const railWidth = view.partIn("page")?.size === "wide" ? DESKTOP_RAIL.wide : RAIL;
  const footed = standing.filter(({ seat }) => seat.at === "bottom" && seat.line === 0);
  const foot = footed.flatMap((each) => nodesOf(each, spaceFor(view, each, inner, height)));
  const footHeight = Math.max(0, ...foot.map((node) => heightWithin(node, inner)));
  const liftOver = (side: number): number =>
    foot.length > 0 && widthOf(foot, COLUMN_GAP) / 2 + side + COLUMN_GAP > inner / 2 ? footHeight + COLUMN_GAP : 0;
  const railHeight = height - top - EDGE - liftOver(railWidth);
  const chat = standing.find(({ group }) => group === "chat");
  const chatLeast = (): number => {
    const width = DOCKED_CHAT.match;
    const drawn = nodesOf(chat!, { width, room: railHeight, upright: true });
    return Math.min(CHAT_LEAST, ...drawn.map((node) => heightWithin(node, width)));
  };
  const openedRoom = railHeight - (chat ? chatLeast() + COLUMN_GAP : 0);
  const drawnOnce = new Map<HudGroup, readonly UiNode[]>();
  const openedNodes = (each: Standing): readonly UiNode[] => {
    const drawn = drawnOnce.get(each.group) ?? nodesOf(each, spaceOf(each));
    drawnOnce.set(each.group, drawn);
    return drawn;
  };
  const openedTaken = (): number =>
    standing
      .filter(({ group, seat }) => OPENED.has(group) && sideOf(seat) === "right")
      .flatMap(openedNodes)
      .reduce((sum, node) => sum + heightWithin(node, railWidth) + COLUMN_GAP, 0);
  const roomOf = (group: HudGroup): number => {
    if (group === "chat") return railHeight - openedTaken();
    return OPENED.has(group) ? openedRoom : railHeight;
  };
  const widthOfGroup = ({ group, seat }: Standing): number => {
    if (group === "armies" || group === "stock" || group === "places") return inner;
    if (group === "lesson") return Math.min(402, inner - railWidth - COLUMN_GAP);
    return ON_A_COMPUTER[group] ?? railWidth;
  };
  const spaceOf = (each: Standing): GroupSpace => ({
    width: widthOfGroup(each),
    room: roomOf(each.group),
    upright: true,
  });
  const lineOf = (line: readonly Standing[]): UiNode[] =>
    line.flatMap((each) => {
      const space = spaceOf(each);
      return OPENED.has(each.group)
        ? openedNodes(each).map((node) => ({ ...node, width: space.width }))
        : (drawnOnce.get(each.group) ?? nodesOf(each, space));
    });

  const onTheBar = (side: ReturnType<typeof sideOf>) =>
    lineOf(standing.filter(({ seat }) => isAtTheTop(seat) && seat.line === 0 && sideOf(seat) === side));
  const left = onTheBar("left");
  const center = onTheBar("middle");
  const middle = stack(center, { width, justify: "center" });
  const middleFoot = Math.max(top, heightWithin(middle, width) + UNDER_BAR_GAP);
  const bar = row([...left, column([], { grow: 1 }), ...onTheBar("right")], {
    width: inner,
    height: BAR,
    align: "center",
    offset: [EDGE, EDGE],
  });
  const sheetAt = seatOf("desktop", "sheet", seats)?.at;

  const cornerRows = (at: HudCorner, room?: number) => {
    const lines = linesOf(standing.filter(({ seat }) => seat.at === at && !(at.startsWith("top") && seat.line === 0)));
    const rows: UiNode[] = [];
    for (const line of lines) {
      const nodes = line.flatMap((each) => {
        if (each.group !== "lesson" || room === undefined) return lineOf([each]);
        const used = rows.reduce((sum, node) => sum + heightWithin(node, inner) + COLUMN_GAP, 0);
        return nodesOf(each, { ...spaceOf(each), room: Math.max(136, room - used) });
      });
      rows.push(nodes.length === 1 ? nodes[0]! : row(nodes, { gap: COLUMN_GAP, align: "center" }));
    }
    return rows;
  };
  const lowerLeft = cornerRows("bottomLeft");
  const lowerSize = sizeWithin(column(lowerLeft, { gap: COLUMN_GAP }), Infinity);
  const lowerEdge = height - EDGE - liftOver(lowerSize.width);
  const leftLimit = lowerEdge - lowerSize.height - COLUMN_GAP;
  const cornerOf = (at: HudCorner): UiBox | false => {
    const atTop = at.startsWith("top");
    const rows = at === "bottomLeft" ? lowerLeft : cornerRows(at, at === "topLeft" ? leftLimit - top : undefined);
    const keepsRail = at === sheetAt;
    if (rows.length === 0 && !keepsRail) return false;
    const side = sideOf({ at, line: 0, when: "always" });
    const marks = side === "middle" ? (atTop ? {} : HUD_FOOT_MARK) : atTop ? HUD_COLUMN_MARK : {};
    const held = column(fromTop(rows, atTop), {
      gap: side !== "middle" ? COLUMN_GAP : UNDER_BAR_GAP,
      align: side === "middle" ? "center" : side === "right" ? "end" : "start",
      ...(keepsRail && { width: railWidth, height: railHeight }),
      element: { tag: "div", attributes: { ...marks, ...(keepsRail && { "data-frontier-rail": "" }) } },
    });
    if (atTop && side === "middle") {
      return row([held], { width, justify: "center", offset: [0, middleFoot] });
    }
    const shifted = at === "topLeft" && view.partIn("minimap") && top + heightWithin(held, inner) > leftLimit;
    const inset = shifted ? EDGE + lowerSize.width + COLUMN_GAP : EDGE;
    return stack([held], {
      width,
      height: atTop
        ? height - top + BADGE_RISE
        : at === "bottomLeft"
          ? lowerEdge
          : height - EDGE - (side === "middle" ? 0 : liftOver(sizeWithin(held, Infinity).width)),
      clipped: atTop,
      offset: [0, atTop ? top - BADGE_RISE : 0],
      justify: side === "middle" ? "center" : side === "right" ? "end" : "start",
      align: atTop ? "start" : "end",
      pad: [atTop ? BADGE_RISE : 0, EDGE, 0, inset],
    });
  };

  const openerEdge = () => {
    const opener = seatOf("desktop", "switch", seats);
    if (!opener) return height - EDGE;
    const atTop = isAtTheTop(opener);
    const lines = linesOf(
      standing.filter(({ seat }) => seat.at === opener.at && (!atTop || seat.line > 0) && seat.line <= opener.line),
    );
    const rows =
      opener.at === "bottomLeft"
        ? lowerLeft.slice(0, lines.length)
        : lines.map((line) => row(lineOf(line), { gap: COLUMN_GAP }));
    const taken = heightWithin(column(rows, { gap: COLUMN_GAP }), inner) + UNDER_BAR_GAP;
    if (atTop) return top + taken;
    return (opener.at === "bottomLeft" ? lowerEdge : height - EDGE) - taken;
  };
  const menu = view.layers && layerMenuAt(view.layers, LAYER_MENU.desktop, 0, width);
  return stack(
    [
      middle,
      bar,
      ...CORNERS.map(cornerOf),
      menu &&
        (isMenuAtTheTop(view, seats)
          ? { ...menu, offset: [0, openerEdge()] as const }
          : stack([menu], { width, height: openerEdge(), align: "end" })),
    ],
    { width, height },
  );
};

const CORNERS: readonly HudCorner[] = ["topLeft", "topRight", "top", "bottomLeft", "bottom", "bottomRight"];
