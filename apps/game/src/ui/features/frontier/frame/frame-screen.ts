import { DOCKED_CHAT } from "@/launcher/windows/chat-size";
import type { FramePart, FramePlaceName } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin, sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiNode } from "@/three/ui/ui-node";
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
import { MENU_LIST_WIDTH } from "./menu-page";
import { LEAST_MARGIN } from "./safe-area";
import { barAcross } from "./top-bar";

const GAP = 6;
const UNDER_BAR_GAP = 8;
const EDGE = 16;
const BAR = 68;
const BAR_SHADE = 0.86;
const RAIL = 384;
const WIDE_RAIL = 440;
const SIDEWAYS_FOOT = 72;
const CHAT_LEAST = 260;
const COLUMN_GAP = 16;
const TABLET_RAIL = 380;
const SIDE_COLUMN = 360;
const SIDE_RAIL = 64;
const TRAY_SHARE = 0.35;
const PAGE_SHARE = 0.52;
const TALL_SHARE = 0.72;
const BESIDE_GAP = 8;
const BADGE_ROOM = 2;
const MARKS_BESIDE_A_PANEL = 2;
const BRIEFS = [
  { dayRing: true, quest: "name" },
  { dayRing: true, quest: "none" },
  { dayRing: false, quest: "none" },
] as const;
const LAYER_MENU = { desktop: 192, phone: 250 };

const FILLS: ReadonlySet<HudGroup> = new Set([
  "boss",
  "watching",
  "places",
  "armies",
  "tray",
  "power",
  "visit",
  "questCard",
  "lesson",
  "notice",
  "sheet",
  "realmCard",
  "today",
]);
const ON_A_COMPUTER: Partial<Record<HudGroup, number>> = {
  minimap: 220,
  boss: 620,
  questCard: 620,
  lesson: 620,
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

type Brief = (typeof BRIEFS)[number];

interface GroupSpace {
  width: number;
  room: number;
  brief: Brief;
  upright: boolean;
}

type DrawGroup = (space: GroupSpace) => UiNode | readonly UiNode[];

const STOOD = {
  lesson: "lesson",
  notice: "notice",
  questCard: "quest",
  minimap: "minimap",
  today: "underBar",
  chat: "chat",
} as const satisfies Partial<Record<HudGroup, FramePlaceName>>;

type StoodGroup = keyof typeof STOOD;

export type FrameGroups = Readonly<Record<Exclude<HudGroup, StoodGroup | "sheet">, DrawGroup | null>>;

export interface FrameView {
  form: HudForm;
  safe: SafeArea;
  keyboard: number;
  noticeFoot: number;
  partIn: (name: FramePlaceName) => FramePart | null;
  coveredByWeb: boolean;
  picked: Picked;
  armiesRise: number;
  groups: FrameGroups;
  menuPage: ((width: number, room: number) => UiNode) | null;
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
  if (group === "sheet") {
    const { menuPage } = view;
    return menuPage ? ({ width, room }) => menuPage(width, room) : (part("page") ?? part("sheet"));
  }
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
  const standing = standingOn(look, view, seats);
  if (view.form === "desktop") return desktopFrame(look, view, standing, seats, width, height);
  if (view.form === "sideways") return sidewaysFrame(look, view, standing, seats, width, height);
  return uprightFrame(look, view, standing, seats, width, height);
};

const isMenuAtTheTop = (view: FrameView, seats: HudSeats): boolean => {
  const opener = seatOf(view.form, view.form === "desktop" ? "switch" : "places", seats);
  return opener !== null && isAtTheTop(opener);
};

const roomFor = (group: HudGroup, view: FrameView, height: number): number => {
  if (group === "sheet") {
    if (view.form === "sideways") return height - SIDEWAYS_FOOT;
    return Math.round(height * (view.partIn("page")?.size === "tall" ? TALL_SHARE : PAGE_SHARE));
  }
  if (group === "tray") return Math.round(height * TRAY_SHARE);
  return ["realmCard", "questCard", "today"].includes(group) ? Math.round(height * TALL_SHARE) : height;
};

const spaceFor = (view: FrameView, { group }: Standing, width: number, height: number): GroupSpace => ({
  width,
  room: roomFor(group, view, height),
  brief: BRIEFS[0],
  upright: view.form !== "sideways",
});

const barOf = (look: HudLook, view: FrameView, line: readonly Standing[], width: number, height: number): UiBox => {
  const on = (side: ReturnType<typeof sideOf>) =>
    line
      .filter(({ seat }) => sideOf(seat) === side)
      .flatMap((each) => nodesOf(each, spaceFor(view, each, width, height)));
  return barAcross(look, { left: on("left"), middle: on("middle"), right: on("right") }, width);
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
  return nodes.length === 1 ? nodes[0]! : row(nodes, { gap: BESIDE_GAP, wrap: filling === 0, align: "center" });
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

const bandsUpFrom = (
  look: HudLook,
  view: FrameView,
  standing: readonly Standing[],
  seats: HudSeats,
  width: number,
  height: number,
): UiNode[] => {
  const armiesLine = standing.some(({ group }) => group === "armies") ? seatOf(view.form, "armies", seats)!.line : -1;
  const isOver = ({ seat }: Standing) => seat.line > armiesLine;
  const bands = (of: readonly Standing[]) => bandOf(view, of, width, height).toReversed();
  const over = bands(standing.filter(isOver));
  if (armiesLine < 0 || over.length === 0) return bands(standing);
  const clearOfFigures = column(over, { gap: GAP, pad: [0, 0, view.armiesRise, 0] });
  return [clearOfFigures, ...bands(standing.filter((each) => !isOver(each)))];
};

const openedWithin =
  (most: number) =>
  (each: Standing): Standing =>
    OPENED.has(each.group)
      ? { ...each, draw: (space) => each.draw({ ...space, room: Math.min(space.room, most) }) }
      : each;

const uprightFrame = (
  look: HudLook,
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
  const bar = tops.some(onTheEdge) ? barOf(look, view, tops.filter(onTheEdge), inner, height) : null;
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
    column(bandsUpFrom(look, view, groups.filter(inside).map(openedWithin(room)), seats, inner, height), { gap: GAP });
  const standingAbove = heightWithin(
    aboveIn(
      least,
      feet.filter(({ group }) => !OPENED.has(group)),
    ),
    inner,
  );
  const topRoom = Math.max(footTop - standingAbove - GAP - barFoot - underNotice, least);
  const under = column(bandOf(view, tops.filter(inside).map(openedWithin(topRoom)), inner, height), {
    gap: UNDER_BAR_GAP,
  });
  const topFoot = typing ? safe.top : barFoot + underNotice + heightWithin(under, inner) + UNDER_BAR_GAP;
  const above = aboveIn(Math.max(footTop - topFoot, least));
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
  look: HudLook,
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
                onTheBar.length > 0 && barOf(look, view, onTheBar, SIDE_COLUMN, room),
                ...bandOf(view, under, SIDE_COLUMN, room),
              ],
              { gap: GAP },
            ),
            column([view.layers?.draw(LAYER_MENU.phone), ...bandsUpFrom(look, view, feet, seats, SIDE_COLUMN, room)], {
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
  look: HudLook,
  view: FrameView,
  standing: readonly Standing[],
  seats: HudSeats,
  width: number,
  height: number,
): UiBox => {
  const inner = width - EDGE * 2;
  const top = EDGE * 2 + BAR;
  const railWidth = view.menuPage ? MENU_LIST_WIDTH : view.partIn("page")?.size === "wide" ? WIDE_RAIL : RAIL;
  const stands = (group: HudGroup) => standing.some((each) => each.group === group);
  const footed = standing.filter(({ seat }) => seat.at === "bottom" && seat.line === 0);
  const foot = footed.flatMap((each) => nodesOf(each, spaceFor(view, each, inner, height)));
  const footHeight = Math.max(0, ...foot.map((node) => heightWithin(node, inner)));
  const liftOver = (side: number): number =>
    foot.length > 0 && widthOf(foot, COLUMN_GAP) / 2 + side + COLUMN_GAP > inner / 2 ? footHeight + COLUMN_GAP : 0;
  const railHeight = height - top - EDGE - liftOver(railWidth);
  const chat = standing.find(({ group }) => group === "chat");
  const chatLeast = (): number => {
    const width = DOCKED_CHAT.match;
    const drawn = nodesOf(chat!, { width, room: railHeight, brief: BRIEFS[0], upright: true });
    return Math.min(CHAT_LEAST, ...drawn.map((node) => heightWithin(node, width)));
  };
  const openedRoom = railHeight - (chat ? chatLeast() + COLUMN_GAP : 0);
  const openedTaken = (): number =>
    standing
      .filter(({ group, seat }) => OPENED.has(group) && sideOf(seat) === "right")
      .flatMap((each) => nodesOf(each, spaceOf(each)))
      .reduce((sum, node) => sum + heightWithin(node, railWidth) + COLUMN_GAP, 0);
  const roomOf = (group: HudGroup): number => {
    if (group === "chat") return railHeight - openedTaken();
    return OPENED.has(group) ? openedRoom : railHeight;
  };
  const spaceOf = ({ group }: Standing, brief: Brief = BRIEFS[0]): GroupSpace => ({
    width: group === "armies" ? inner : (ON_A_COMPUTER[group] ?? railWidth),
    room: roomOf(group),
    brief,
    upright: true,
  });
  const lineOf = (line: readonly Standing[], brief: Brief = BRIEFS[0]): UiNode[] =>
    line.flatMap((each) => {
      const space = spaceOf(each, brief);
      const nodes = nodesOf(each, space);
      return OPENED.has(each.group) ? nodes.map((node) => ({ ...node, width: space.width })) : nodes;
    });

  const bar = barWithin(
    standing.filter(({ seat }) => isAtTheTop(seat) && seat.line === 0),
    lineOf,
    inner,
  );
  const middleLeft = EDGE + bar.leftWidth + COLUMN_GAP;
  const middleWidth = inner - bar.leftWidth - bar.rightWidth - COLUMN_GAP * 2;
  const sheetAt = seatOf("desktop", "sheet", seats)?.at;

  const cornerOf = (at: HudCorner): UiBox | false => {
    const atTop = at.startsWith("top");
    const lines = linesOf(standing.filter(({ seat }) => seat.at === at && !(atTop && seat.line === 0)));
    const keepsRail = at === sheetAt;
    if (lines.length === 0 && !keepsRail) return false;
    const side = sideOf({ at, line: 0, when: "always" });
    const rows = lines.map((line) => {
      const nodes = lineOf(line);
      return nodes.length === 1 ? nodes[0]! : row(nodes, { gap: COLUMN_GAP, align: "center" });
    });
    const marks = side === "middle" ? (atTop ? {} : HUD_FOOT_MARK) : atTop ? HUD_COLUMN_MARK : {};
    const held = column(fromTop(rows, atTop), {
      gap: side !== "middle" ? COLUMN_GAP : !atTop && stands("armies") ? view.armiesRise + GAP : UNDER_BAR_GAP,
      align: side === "middle" ? "center" : side === "right" ? "end" : "start",
      ...(keepsRail && { width: railWidth, height: railHeight }),
      element: { tag: "div", attributes: { ...marks, ...(keepsRail && { "data-frontier-rail": "" }) } },
    });
    if (atTop && side === "middle") {
      const heldWidth = sizeWithin(held, Infinity).width;
      return { ...held, offset: [Math.max(EDGE, middleLeft + (middleWidth - heldWidth) / 2), top - 4] };
    }
    return stack([held], {
      width,
      height: atTop
        ? height - top
        : height - EDGE - (side === "middle" ? 0 : liftOver(sizeWithin(held, Infinity).width)),
      clipped: atTop,
      offset: [0, atTop ? top : 0],
      justify: side === "middle" ? "center" : side === "right" ? "end" : "start",
      align: atTop ? "start" : "end",
      pad: [0, EDGE, 0, EDGE],
    });
  };

  const openerFoot = (): number => {
    const opener = seatOf("desktop", "switch", seats);
    const over = linesOf(
      standing.filter(({ seat }) => seat.at === opener?.at && seat.line > 0 && seat.line <= opener.line),
    );
    return over.reduce(
      (foot, line) => foot + Math.max(...lineOf(line).map((node) => heightWithin(node, inner))) + UNDER_BAR_GAP,
      0,
    );
  };
  const menu = view.layers && layerMenuAt(view.layers, LAYER_MENU.desktop, 0, width);
  return stack(
    [
      kitOf(look).shade(width, EDGE + BAR + EDGE, "top", BAR_SHADE),
      { ...bar.row, offset: [EDGE, EDGE] as const },
      ...CORNERS.map(cornerOf),
      menu &&
        (isMenuAtTheTop(view, seats)
          ? { ...menu, offset: [0, top + openerFoot()] as const }
          : stack([menu], { width, height: height - EDGE - footHeight - UNDER_BAR_GAP, align: "end" })),
    ],
    { width, height },
  );
};

const CORNERS: readonly HudCorner[] = ["topLeft", "topRight", "top", "bottomLeft", "bottom", "bottomRight"];

const barWithin = (
  standing: readonly Standing[],
  lineOf: (line: readonly Standing[], brief: Brief) => UiNode[],
  inner: number,
): { row: UiBox; leftWidth: number; rightWidth: number } => {
  const on = (side: ReturnType<typeof sideOf>) => standing.filter(({ seat }) => sideOf(seat) === side);
  const drawnAt = (brief: Brief) => {
    const [left, middle, right] = [on("left"), on("middle"), on("right")].map((line) => lineOf(line, brief));
    const [leftWidth, middleWidth, rightWidth] = [left!, middle!, right!].map((nodes) => widthOf(nodes, COLUMN_GAP));
    const taken = leftWidth! + middleWidth! + rightWidth! + COLUMN_GAP * 2;
    const across = row(
      [...left!, row(middle!, { grow: 1, gap: COLUMN_GAP, justify: "center", align: "center" }), ...right!],
      { width: inner, height: BAR, gap: COLUMN_GAP, align: "center" },
    );
    return { row: across, leftWidth: leftWidth!, rightWidth: rightWidth!, fits: taken <= inner };
  };
  return drawnAt(BRIEFS.find((brief) => drawnAt(brief).fits) ?? BRIEFS[BRIEFS.length - 1]!);
};
