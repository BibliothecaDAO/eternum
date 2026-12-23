import type { FramePart, FramePlaceName } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin, sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { HUD_COLUMN_MARK, HUD_FOOT_MARK, HUD_TOP_MARK } from "@/three/utils/labels/hud-clearance";
import { words } from "@/ui/design-system/kit/words";

const GAP = 6;
const UNDER_BAR_GAP = 8;
const EDGE = 12;
const BAR = 40;
const BAR_SHADE = 0.86;
const MINIMAP_WIDTH = 220;
const RAIL = 384;
const WIDE_RAIL = 440;
const RAIL_FOOT = 72;
const COLUMN_GAP = 12;
const TABLET_RAIL = 380;
const SIDE_COLUMN = 320;
const SIDE_RAIL = 64;
const TODAY_WIDTH = 352;
const FOOT_WIDTH = 620;
const TRAY_SHARE = 0.34;
const PAGE_SHARE = 0.52;
const TALL_SHARE = 0.72;
const FLOAT_GAP = 8;
const FLOAT_END = 2;
const FLOAT_BESIDE_LESSON = 2;
const CROWN_FORMS = [
  { named: true, dayRing: true, quest: "all" },
  { named: true, dayRing: true, quest: "name" },
  { named: true, dayRing: true, quest: "none" },
  { named: false, dayRing: true, quest: "none" },
  { named: false, dayRing: false, quest: "none" },
] as const;
const LAYER_MENU = { desktop: 192, phone: 250 };

type Placed = (width: number, room: number) => UiNode | null;

export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

type CrownForm = (typeof CROWN_FORMS)[number];

export interface FrameView {
  form: "phone" | "tablet" | "sideways" | "desktop";
  safe: SafeArea;
  keyboard: number;
  noticeFoot: number;
  partIn: (name: FramePlaceName) => FramePart | null;
  coveredByWeb: boolean;
  bar: Placed;
  float: readonly UiNode[];
  realmCard: Placed | null;
  stock: UiNode | null;
  realm: UiNode | null;
  boss: ((room: number) => UiNode) | null;
  power: UiNode | null;
  armies: Placed | null;
  tray: Placed | null;
  tabs: ((width: number, upright: boolean) => UiNode) | null;
  crown: ((form: CrownForm) => readonly UiNode[]) | null;
  places: UiNode | null;
  menu: Placed | null;
  chips: readonly UiNode[];
  watchingPanel: UiNode | null;
  visit: UiNode | null;
  layers: { middle: number; draw: (width: number) => UiNode } | null;
}

const drawn = (look: HudLook, part: FramePart | null, width: number, height: number): UiNode | null =>
  part && part.build({ width, height, look });

const layerMenuAt = (
  { middle, draw }: NonNullable<FrameView["layers"]>,
  menuWidth: number,
  from: number,
  room: number,
): UiBox => {
  const left = Math.max(0, Math.min(room - menuWidth, middle - from - menuWidth / 2));
  return row([draw(menuWidth)], { pad: [0, 0, 0, left] });
};

export const frameScreen = (look: HudLook, view: FrameView, width: number, height: number): UiBox => {
  if (view.form === "desktop") return desktopFrame(look, view, width, height);
  return view.form === "sideways" ? sidewaysFrame(look, view, width, height) : uprightFrame(look, view, width, height);
};

const pageOf = (look: HudLook, view: FrameView, width: number, height: number): UiNode | null => {
  const part = view.partIn("page") ?? view.partIn("sheet");
  if (view.menu) return view.menu(width, height);
  return drawn(look, part, width, height);
};

const uprightFrame = (look: HudLook, view: FrameView, width: number, height: number): UiBox => {
  const { safe, keyboard } = view;
  const inner = width - safe.left - safe.right;
  const page = view.partIn("page") ?? view.partIn("sheet");
  const share = page?.size === "tall" ? TALL_SHARE : PAGE_SHARE;
  const typing = keyboard > 0;
  const shown = pageOf(look, view, inner, Math.round(height * share));
  const covered = shown !== null || view.coveredByWeb;
  const foot = typing ? 0 : safe.bottom;
  const bar = view.bar(inner, height);
  const barFoot = safe.top + (bar ? heightWithin(bar, inner) : 0) + UNDER_BAR_GAP;
  const underNotice = Math.max(0, view.noticeFoot - barFoot);
  const under = column([underBar(look, view, inner, height)], { pad: [underNotice, 0, 0, 0] });
  const bands = atBothEnds(
    column([!typing && column([bar, under], { gap: UNDER_BAR_GAP })], {
      element: { tag: "div", attributes: HUD_TOP_MARK },
    }),
    column(
      [
        view.form === "tablet" && drawn(look, view.partIn("lesson"), noticeWidth(view, inner), height),
        drawn(look, view.partIn("notice"), noticeWidth(view, inner), height),
        shown,
        stack(
          [
            !covered && underSheet(view, inner, height),
            view.layers && layerMenuAt(view.layers, LAYER_MENU.phone, safe.left, inner),
          ],
          { align: "end" },
        ),
        !typing && view.tabs?.(inner, true),
      ],
      { gap: GAP, element: { tag: "div", attributes: HUD_FOOT_MARK } },
    ),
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

const noticeWidth = ({ form }: FrameView, inner: number): number =>
  form === "tablet" ? inner - TABLET_RAIL - 8 : inner;

const underBar = (look: HudLook, view: FrameView, width: number, height: number): UiNode => {
  const room = Math.round(height * TALL_SHARE);
  if (view.realmCard) return row([view.realmCard(noticeWidth(view, width), room)]);
  const today = drawn(look, view.partIn("underBar"), width, room);
  if (today) return today;
  const quest = drawn(look, view.partIn("quest"), width, room);
  return column(
    [
      view.boss?.(noticeWidth(view, width)),
      row([besideFloat(look, view, width, height), floatRows(view)], { gap: FLOAT_GAP, align: "start" }),
      view.watchingPanel,
      quest,
    ],
    { gap: 8 },
  );
};

const besideFloat = (look: HudLook, view: FrameView, width: number, height: number): UiBox => {
  if (view.form !== "phone") return chipRow(view);
  const topRow = view.float.slice(-FLOAT_BESIDE_LESSON);
  const room = topRow.reduce((left, mark) => left - (mark.width ?? 0) - FLOAT_GAP, width - FLOAT_END);
  return column([chipRow(view), drawn(look, view.partIn("lesson"), room, height)], { grow: 1, gap: FLOAT_GAP });
};

const chipRow = ({ chips }: FrameView): UiBox => row(chips, { grow: 1, gap: 6, wrap: true, align: "center" });

const floatRows = ({ form, float, partIn }: FrameView): UiBox | false => {
  const perRow = form === "phone" && partIn("lesson") ? FLOAT_BESIDE_LESSON : float.length;
  const rows: UiBox[] = [];
  for (let end = float.length; end > 0; end -= perRow)
    rows.push(row(float.slice(Math.max(0, end - perRow), end), { gap: FLOAT_GAP, align: "start", justify: "end" }));
  return (
    rows.length > 0 &&
    column(rows, {
      gap: FLOAT_GAP,
      align: "end",
      pad: [0, FLOAT_END, 0, 0],
    })
  );
};

const underSheet = (view: FrameView, width: number, height: number): UiNode | null => {
  const trayWidth = view.form === "tablet" ? TABLET_RAIL : width;
  const dock = view.tray
    ? row([view.tray(trayWidth, Math.round(height * TRAY_SHARE))], { justify: "end" })
    : view.power
      ? column([view.power, view.armies?.(width, height)], { gap: GAP })
      : view.armies?.(width, height);
  return column([view.visit, dock], { gap: GAP });
};

const sidewaysFrame = (look: HudLook, view: FrameView, width: number, height: number): UiBox => {
  const { safe } = view;
  const room = height - safe.top - safe.bottom;
  const shown = pageOf(look, view, SIDE_COLUMN, room - 64);
  return row(
    [
      column([view.tabs?.(SIDE_RAIL, false)], {
        width: SIDE_RAIL,
        element: { tag: "div", attributes: HUD_COLUMN_MARK },
      }),
      lessonOverMap(look, view, width - safe.left - safe.right - SIDE_RAIL - SIDE_COLUMN - GAP * 2, room),
      column(
        [
          atBothEnds(
            column(
              [
                view.bar(SIDE_COLUMN, room),
                shown === null && underBar(look, view, SIDE_COLUMN, room),
                drawn(look, view.partIn("notice"), SIDE_COLUMN, room),
              ],
              { gap: GAP },
            ),
            column(
              [
                view.layers?.draw(LAYER_MENU.phone),
                shown,
                shown === null && !view.coveredByWeb && underSheet(view, SIDE_COLUMN, room),
              ],
              { gap: GAP },
            ),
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

const lessonOverMap = (look: HudLook, view: FrameView, open: number, room: number): UiBox => {
  const lesson = drawn(look, view.partIn("lesson"), Math.min(open, SIDE_COLUMN), room);
  return stack([lesson && row([lesson], { element: { tag: "div", attributes: HUD_FOOT_MARK } })], {
    width: open,
    height: room,
    align: "end",
  });
};

const crownWithin = (crown: FrameView["crown"], room: number): UiBox => {
  const drawn = (form: CrownForm) => row(crown?.(form) ?? [], { grow: 1, gap: 10, justify: "center", align: "center" });
  const fitting = CROWN_FORMS.find((form) => sizeWithin(drawn(form), Infinity).width <= room);
  return drawn(fitting ?? CROWN_FORMS[CROWN_FORMS.length - 1]!);
};

const widthOf = (node: UiNode | null): number => (node ? sizeWithin(node, Infinity).width : 0);

const desktopFrame = (look: HudLook, view: FrameView, width: number, height: number): UiBox => {
  const inner = width - EDGE * 2;
  const stockWidth = widthOf(view.stock);
  const placesWidth = widthOf(view.places);
  const chipsWidth = view.chips.reduce((sum, chip) => sum + widthOf(chip) + COLUMN_GAP, 0);
  const crownWidth = inner - stockWidth - placesWidth - chipsWidth - COLUMN_GAP * 2;
  const crownLeft = EDGE + stockWidth + COLUMN_GAP;
  const top = EDGE * 2 + BAR;
  const railWidth = view.partIn("page")?.size === "wide" ? WIDE_RAIL : RAIL;
  const railHeight = height - top - RAIL_FOOT;
  const page = pageOf(look, view, railWidth, railHeight) ?? view.realmCard?.(railWidth, railHeight);
  const today = drawn(look, view.partIn("underBar"), TODAY_WIDTH, railHeight);
  const underCrown = (node: UiNode, nodeWidth: number): UiBox =>
    row([node], { offset: [Math.max(EDGE, crownLeft + (crownWidth - nodeWidth) / 2), top - 4] });
  const boss = !today && view.boss?.(crownWidth);
  return stack(
    [
      kitOf(look).shade(width, EDGE + BAR + EDGE, "top", BAR_SHADE),
      row([view.stock, crownWithin(view.crown, crownWidth), ...view.chips, view.places], {
        width: inner,
        height: BAR,
        gap: COLUMN_GAP,
        align: "center",
        offset: [EDGE, EDGE],
      }),
      column([view.realm, view.power], {
        gap: COLUMN_GAP,
        offset: [EDGE, top],
        element: { tag: "div", label: words.realm, attributes: { ...HUD_COLUMN_MARK, role: "complementary" } },
      }),
      column([page], {
        width: railWidth,
        height: railHeight,
        offset: [width - railWidth - EDGE, top],
        element: { tag: "div", attributes: { ...HUD_COLUMN_MARK, "data-frontier-rail": "" } },
      }),
      view.layers && { ...layerMenuAt(view.layers, LAYER_MENU.desktop, 0, width), offset: [0, top - 4] as const },
      boss && underCrown(boss, widthOf(boss)),
      today && underCrown(row([today], { width: TODAY_WIDTH }), TODAY_WIDTH),
      view.watchingPanel &&
        row([view.watchingPanel], { width, justify: "end", offset: [-(placesWidth + EDGE), top - 4] }),
      stack([drawn(look, view.partIn("minimap"), MINIMAP_WIDTH, height)], {
        width,
        height: height - EDGE,
        align: "end",
        pad: [0, 0, 0, EDGE],
      }),
      stack([atTheFoot(look, view, railHeight)], { width, height: height - EDGE, justify: "center", align: "end" }),
    ],
    { width, height },
  );
};

const atTheFoot = (look: HudLook, view: FrameView, room: number): UiBox =>
  column(
    [
      drawn(look, view.partIn("notice"), RAIL, room),
      drawn(look, view.partIn("lesson"), FOOT_WIDTH, room),
      drawn(look, view.partIn("quest"), FOOT_WIDTH, room),
      view.visit,
      view.armies?.(FOOT_WIDTH, room),
    ],
    { gap: UNDER_BAR_GAP, align: "center", element: { tag: "div", attributes: HUD_FOOT_MARK } },
  );
