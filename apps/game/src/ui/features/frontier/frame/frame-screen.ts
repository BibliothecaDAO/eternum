import type { FramePart, FramePlaceName } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { heightWithin, sizeWithin } from "@/three/ui/ui-layout";
import { column, row, stack, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { HUD_COLUMN_MARK, HUD_FOOT_MARK, HUD_TOP_MARK } from "@/three/utils/labels/hud-clearance";
import { words } from "@/ui/design-system/kit/words";

const GAP = 6;
const UNDER_BAR_GAP = 8;
const EDGE = 16;
const BAR = 40;
const LEFT_COLUMN = 304;
const RAIL = 384;
const RAIL_FOOT = 72;
const CHAT_LEAST = 260;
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

const holdings = (look: HudLook, view: FrameView, height: number): UiBox => {
  const realm = view.realmCard?.(LEFT_COLUMN, height);
  const minimap = drawn(look, view.partIn("minimap"), LEFT_COLUMN, height);
  const taken = [realm, view.power, minimap].reduce(
    (sum, node) => sum + (node ? heightWithin(node, LEFT_COLUMN) + COLUMN_GAP : 0),
    0,
  );
  return atBothEnds(
    column([realm, view.armies?.(LEFT_COLUMN, height - taken), view.power], { gap: COLUMN_GAP }),
    row([minimap]),
    LEFT_COLUMN,
    height,
  );
};

const crownWithin = (crown: FrameView["crown"], room: number): UiBox => {
  const drawn = (form: CrownForm) => row(crown?.(form) ?? [], { grow: 1, gap: 10, justify: "center", align: "center" });
  const fitting = CROWN_FORMS.find((form) => sizeWithin(drawn(form), Infinity).width <= room);
  return drawn(fitting ?? CROWN_FORMS[CROWN_FORMS.length - 1]!);
};

const desktopFrame = (look: HudLook, view: FrameView, width: number, height: number): UiBox => {
  const crownLeft = LEFT_COLUMN + EDGE * 2;
  const placesWidth = view.places ? sizeWithin(view.places, Infinity).width : 0;
  const crownWidth = width - crownLeft - EDGE - placesWidth - COLUMN_GAP;
  const chipsWidth = view.chips.reduce((sum, chip) => sum + sizeWithin(chip, Infinity).width + COLUMN_GAP, 0);
  const top = EDGE * 2 + BAR;
  const wide = view.partIn("page")?.size === "wide";
  const railWidth = wide ? width - crownLeft - EDGE : RAIL;
  const chat = view.partIn("chat");
  const chatStrip = drawn(look, view.partIn("chatStrip"), RAIL, RAIL_FOOT - EDGE);
  const railHeight = height - top - (chat && !chatStrip ? EDGE : RAIL_FOOT);
  const chatLeast = chat ? CHAT_LEAST + COLUMN_GAP : 0;
  const page = drawn(look, view.partIn("page") ?? view.partIn("sheet"), railWidth, railHeight - chatLeast);
  const pageTaken = page ? heightWithin(page, railWidth) + COLUMN_GAP : 0;
  const chatPanel = drawn(look, chat, RAIL, railHeight - pageTaken);
  const today = drawn(look, view.partIn("underBar"), TODAY_WIDTH, railHeight);
  const notice = drawn(look, view.partIn("notice"), RAIL, height);
  const lesson = drawn(look, view.partIn("lesson"), FOOT_WIDTH, height);
  const quest = drawn(look, view.partIn("quest"), FOOT_WIDTH, railHeight);
  return stack(
    [
      row([crownWithin(view.crown, crownWidth - chipsWidth), ...view.chips, view.places], {
        width: width - crownLeft - EDGE,
        height: BAR,
        gap: COLUMN_GAP,
        align: "center",
        offset: [crownLeft, EDGE],
      }),
      {
        ...holdings(look, view, height - EDGE * 2),
        offset: [EDGE, EDGE] as const,
        element: { tag: "div", label: words.realm, attributes: { ...HUD_COLUMN_MARK, role: "complementary" } },
      },
      {
        ...atBothEnds(column([page]), row([chatPanel], { justify: "end" }), railWidth, railHeight),
        offset: [width - railWidth - EDGE, top] as const,
        element: { tag: "div", attributes: { ...HUD_COLUMN_MARK, "data-frontier-rail": "" } },
      },
      column([chatStrip], {
        width: RAIL,
        height: RAIL_FOOT - EDGE,
        offset: [width - RAIL - EDGE, height - RAIL_FOOT],
      }),
      view.layers && {
        ...layerMenuAt(view.layers, LAYER_MENU.desktop, 0, width),
        offset: [0, EDGE + BAR + 8] as const,
      },
      !today &&
        view.boss &&
        row([view.boss(crownWidth)], { width: crownWidth, justify: "center", offset: [crownLeft, top - 6] }),
      today && row([today], { width: TODAY_WIDTH, offset: [crownLeft + (crownWidth - TODAY_WIDTH) / 2, top - 6] }),
      view.watchingPanel &&
        row([view.watchingPanel], { width, justify: "end", offset: [-(placesWidth + EDGE), top - 6] }),
      stack([column([notice, lesson, quest, view.visit], { gap: COLUMN_GAP, align: "center" })], {
        width,
        height: height - 20,
        justify: "center",
        align: "end",
      }),
    ],
    { width, height },
  );
};
