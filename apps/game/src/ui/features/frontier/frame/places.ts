import { DESKTOP_RAIL, PENNANT, matchRailTop } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { courtArt, courtMark, kitOf, placePicture } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { layerMark } from "../hud/map-layers";
import { art, HUD_PART } from "./frame-marks";
import type { MenuTile } from "./menu-page";
import type { PlaceView } from "./use-place-views";

const HEIGHT = DESKTOP_RAIL.tools;
export const placeMarks = {
  realm: courtMark("M2 26V9l3 2 3-2v6h3V8l5-7 5 7v7h3V9l3 2 3-2v17l-11 4V20a3 3 0 0 0-6 0v10zM15 10v5h2v-5z"),
  surface: courtMark("M1 22l10-15 4 6 6-10 10 19-9-6-4 3-6-6zM3 24l13 3 13-3-13 7z"),
  veil: courtMark("M16 2a14 14 0 1 0 14 17A12 12 0 0 1 16 2M23 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"),
  hollow: courtMark("M1 27l4-16 9-9 12 6 5 19h-9l-2-10-4-4-5 6-1 8zM9 10l3 5 3-8z"),
  deep: courtMark("M1 4l15 7 15-7-5 9-10 5-10-5zM4 16l12 6 12-6-12 15z"),
  lock: courtMark(
    "M7 13V10a9 9 0 0 1 18 0v3h3v16H4V13zm4 0h10v-3a5 5 0 0 0-10 0zm5 3a3 3 0 0 0-2 5v4h4v-4a3 3 0 0 0-2-5z",
  ),
  chat: placePicture("chat"),
  menu: courtMark("M2 9l8 5 6-10 6 10 8-5-4 14H6zM6 25h20v3H6zM13 18l3 3 3-3-3-3z"),
  season: placePicture("season"),
  shop: placePicture("shop"),
  research: courtMark(
    "M2 5Q9 2 15 7V29Q9 24 2 26ZM30 5Q23 2 17 7V29Q23 24 30 26ZM5 9V11L12 13V11ZM5 15V17L12 19V17ZM20 11V13L27 11V9ZM20 17V19L27 17V15Z",
  ),
  settings: placePicture("settings"),
} satisfies Record<PlaceView["key"] | "realm" | "surface" | "veil" | "hollow" | "deep" | "lock", string>;

export interface LayerView {
  key: string;
  label: string;
  icon: IconMeaning;
  line?: string;
  depth?: number;
  selected: boolean;
  locked: boolean;
  choose: () => void;
}

export interface PlaceSwitchView {
  realm: { icon: IconMeaning; current: boolean; open?: () => void; count?: PlaceView["count"] };
  layer: { icon: IconMeaning; label: string; current: boolean; open: boolean; single: boolean; press: () => void };
}

const placeShown = ({ realm, layer }: PlaceSwitchView): Record<string, string> => ({
  "data-place-switch": "",
  "data-place": realm.current ? words.realm : layer.label,
});

const switchElement = (view: PlaceSwitchView): UiBox["element"] => ({
  tag: "div",
  label: words.mapView,
  attributes: { role: "group", ...placeShown(view) },
});

const realmAttributes = ({ icon }: PlaceSwitchView["realm"]): Record<string, string> => ({ "data-realm-mark": icon });

const layerAttributes = ({ single, open }: PlaceSwitchView["layer"]): Record<string, string> => ({
  "data-place-pill": "",
  ...(!single && { "aria-haspopup": "true", "aria-expanded": String(open) }),
});

const NAVIGATION: UiElement = {
  tag: "div",
  get label() {
    return words.hud.places;
  },
  attributes: { ...HUD_PART, role: "navigation" },
};

interface Destination {
  key: PlaceView["key"] | "realm" | "layer";
  picture: string;
  label: string;
  spoken: string;
  press?: () => void;
  current: boolean;
  count?: PlaceView["count"];
  attributes: Readonly<Record<string, string>>;
  arrow?: "▲" | "▾";
}

const layerPictures = new Map<IconMeaning, string>([
  [layerMark(0), placeMarks.surface],
  [layerMark(1), placeMarks.veil],
  [layerMark(2), placeMarks.hollow],
  [layerMark("deep"), placeMarks.deep],
]);

const layerPicture = (icon: IconMeaning) => layerPictures.get(icon) ?? iconUrl(icon);

const switches = ({ realm, layer }: PlaceSwitchView): Destination[] => [
  {
    key: "realm",
    picture: placeMarks.realm,
    label: words.realm,
    spoken: words.realm,
    current: realm.current,
    count: realm.count,
    press: realm.open,
    attributes: realmAttributes(realm),
  },
  {
    key: "layer",
    picture: layerPicture(layer.icon),
    label: layer.label,
    spoken: `${words.mapView}, ${layer.label}`,
    current: layer.current,
    press: layer.press,
    attributes: layerAttributes(layer),
    arrow: layer.single ? undefined : layer.open ? "▾" : "▲",
  },
];

const tool = (place: PlaceView): Destination => ({
  ...place,
  picture: placeMarks[place.key],
  attributes: {
    "data-place-key": place.key,
    ...(place.expanded !== undefined && { "aria-expanded": String(place.expanded) }),
  },
});

const destination = (look: HudLook, place: Destination, width: number): UiBox => {
  const { phone, tone, type } = look;
  const { key, label, press, current, arrow, count } = place;
  const side = phone && key !== "menu" ? 25 : 32;
  const active = current || place.attributes["aria-expanded"] === "true";
  const kit = kitOf(look);
  const caption = kit.outlined(phone ? type.strong : type.control);
  const color = active ? tone.gold : press ? tone.ink : tone.muted;
  const news = count && kit.badge({ word: count.value, label: count.label });
  const icon = stack(
    [
      image(place.picture, side, { opacity: press ? 1 : 0.5 }),
      !press && { ...image(placeMarks.lock, 14), offset: [side - 9, side - 12] },
      arrow && { ...kit.turnSign(arrow, tone.gold), offset: [side + 3, (side - 10) / 2] },
    ],
    { width: side, height: side },
  );
  const content = kit.panel({
    face: "bare",
    label: place.spoken,
    press,
    disabled: !press,
    voice: "tab",
    attributes: { ...place.attributes, ...(current && { "aria-current": "page" }) },
    body: [icon, text(label, caption, color, { lines: 1, leastSize: 12 })],
    width,
    height: HEIGHT,
    align: "center",
    justify: "center",
    gap: phone ? 2 : 4,
  });
  return stack(
    [
      active && phone && image(courtArt.FOOT_GLOW, width, { height: HEIGHT, fill: true }),
      content,
      active && {
        ...kit.rule({ width: side, height: 2, tint: "gold" }),
        offset: [(width - side) / 2, HEIGHT - 2],
        untouched: true,
      },
      news && { ...news, offset: [width - news.width! - 6, 1], untouched: true },
    ],
    { key, width, height: HEIGHT },
  );
};

export const footBar = (
  look: HudLook,
  { places, switcher }: { places: readonly PlaceView[]; switcher: PlaceSwitchView },
  { width, upright }: { width: number; upright: boolean },
): UiBox => {
  const line = upright ? row : column;
  const pair = switches(switcher);
  const tablet = upright && places.length === 1;
  const side = tablet ? 100 : upright ? width / (pair.length + places.length) : width;
  const draw = (place: Destination) => destination(look, place, side);
  return line(
    [
      line(pair.map(draw), { element: switchElement(switcher) }),
      tablet && column([], { grow: 1 }),
      ...places.map((place) => draw(tool(place))),
    ],
    { width, element: NAVIGATION },
  );
};

export const placePlate = (look: HudLook, switcher: PlaceSwitchView): UiBox =>
  row(
    [
      row(
        switches(switcher).map((place) => destination(look, place, 100)),
        { element: switchElement(switcher) },
      ),
    ],
    { element: NAVIGATION },
  );

const { width: TOOL_WIDTH, height: TOOL_HEIGHT, gap: TOOL_GAP, daySpace: DAY_SPACE, top: BAND_HEIGHT } = PENNANT;

export const placeDoors = (look: HudLook, places: readonly PlaceView[], width: number): UiBox => {
  const kit = kitOf(look);
  const betweenRails = matchRailTop(width + 2 * DESKTOP_RAIL.edge) === DESKTOP_RAIL.top;
  const span = betweenRails ? width - 2 * DESKTOP_RAIL.width : width;
  const side = Math.min(TOOL_WIDTH, Math.floor((span - DAY_SPACE) / 4) - TOOL_GAP);
  const door = ({ key, label, spoken, press, current, count, expanded }: PlaceView) =>
    kit.panel({
      key,
      face: "pennant",
      label: spoken,
      press,
      voice: "tab",
      tip: label,
      attributes: {
        "data-place-key": key,
        ...(current && { "aria-current": "page" }),
        ...(expanded !== undefined && { "aria-expanded": String(expanded) }),
      },
      body: [
        stack(
          [
            image(courtArt.tool(side, current), side, { height: TOOL_HEIGHT }),
            column(
              [
                image(placeMarks[key], 27),
                text(
                  label,
                  side < TOOL_WIDTH
                    ? { ...look.type.tile, weight: look.type.pennant.weight, spacing: -1 }
                    : look.type.pennant,
                  current ? look.tone.gold : look.tone.ink,
                  {
                    lines: 1,
                    align: "center",
                    shrink: true,
                    leastSize: 10,
                  },
                ),
              ],
              { width: side, height: 70, align: "center", justify: "center", gap: 4, pad: [0, 1, 0, 1] },
            ),
            count && { ...kit.badge({ word: count.value, label: count.label }), offset: [side - 20, 2] },
          ],
          { width: side, height: TOOL_HEIGHT, untouched: true },
        ),
      ],
    });
  const slot = (key: MenuTile["key"]) => {
    const place = places.find((item) => item.key === key);
    return place ? door(place) : row([], { width: side });
  };
  const wing = (left: MenuTile["key"], right: MenuTile["key"]) =>
    row([slot(left), slot(right)], {
      gap: TOOL_GAP,
      width: 2 * side + TOOL_GAP,
      element: { tag: "div", attributes: HUD_PART },
    });
  return row([wing("research", "season"), wing("shop", "settings")], {
    element: { tag: "div", label: words.hud.places, attributes: { role: "navigation" } },
    gap: DAY_SPACE,
    pad: [BAND_HEIGHT, 0, 0, 0],
  });
};

export const layerMenu = (look: HudLook, layers: readonly LayerView[], width: number, close: () => void): UiBox => {
  const pad = 8;
  return kitOf(look).panel({
    face: "panel",
    width,
    layer: { modal: false, close, closesOutside: true },
    attributes: HUD_PART,
    body: [
      column(
        layers.map((layer) => layerRow(look, layer, close)),
        {
          gap: 2,
          pad: [pad, pad, pad, pad],
          element: {
            tag: "div",
            label: words.mapView,
            attributes: { role: "tablist", "data-surface-deep-switch": "" },
          },
        },
      ),
    ],
  });
};

const layerRow = (look: HudLook, layer: LayerView, close: () => void): UiBox => {
  const { type, tone } = look;
  const { label, icon, line, depth, selected, locked, choose } = layer;
  return kitOf(look).panel({
    face: selected ? "panel" : "bare",
    chosen: selected,
    key: `layer-${layer.key}`,
    label,
    press: () => {
      close();
      choose();
    },
    disabled: locked,
    attributes: {
      role: "tab",
      "aria-selected": String(selected),
      ...(depth !== undefined && { "data-depth": String(depth) }),
      ...(locked && { "data-locked": "true" }),
    },
    body: [
      row(
        [
          image(locked ? placeMarks.lock : layerPicture(icon), 22, { opacity: locked ? 0.6 : 1 }),
          column(
            [
              text(label, type.strong, locked ? tone.muted : tone.ink),
              line !== undefined && text(line, type.label, tone.muted),
            ],
            { gap: 2, grow: 1 },
          ),
          selected && art("check", 16),
        ],
        {
          height: line === undefined ? 44 : undefined,
          gap: 8,
          pad: [6, 8, 6, 8],
          align: "center",
        },
      ),
    ],
  });
};
