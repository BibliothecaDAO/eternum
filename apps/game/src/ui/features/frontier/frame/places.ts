import type { HudLook } from "@/three/ui/hud-look";
import { cornerBadgeOf } from "@/three/ui/parts/badge";
import { turnSign } from "@/three/ui/parts/chevron";
import { cssOf, drawnUrl } from "@/three/ui/parts/drawn";
import { outlinedIn } from "@/three/ui/parts/outlined";
import { footButton, kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, withAlpha, type UiBox, type UiElement } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { layerMark } from "../hud/map-layers";
import { art, HUD_PART } from "./frame-marks";
import type { PlaceView } from "./use-place-views";

const HEIGHT = 64;
const MARKS = {
  realm: "M2 26V9l3 2 3-2v6h3V8l5-7 5 7v7h3V9l3 2 3-2v17l-11 4V20a3 3 0 0 0-6 0v10zM15 10v5h2v-5z",
  surface: "M1 22l10-15 4 6 6-10 10 19-9-6-4 3-6-6zM3 24l13 3 13-3-13 7z",
  chat: "M2 5h28v17h-9l-10 7v-7H2zM7 12v3h3v-3zm7 0v3h3v-3zm7 0v3h3v-3z",
  menu: "M4 5h24v4H4zm0 9h24v4H4zm0 9h24v4H4z",
  season: "M2 7l8 6 6-11 6 11 8-6-4 15H6zm4 18h20v4H6zm10-13-3 5 3 3 3-3z",
  shop: "M4 3h24l3 10q-3 6-7 1-4 5-8 0-4 5-8 0-4 5-7-1zM4 18h4v7h6v-7h14v11H4zm14 2v5h6v-5z",
  research:
    "M2 5Q9 2 15 7V29Q9 24 2 26ZM30 5Q23 2 17 7V29Q23 24 30 26ZM5 9V11L12 13V11ZM5 15V17L12 19V17ZM20 11V13L27 11V9ZM20 17V19L27 17V15Z",
  depth: "M16 1Q36 14 19 31Q25 16 16 8Q7 16 13 31Q-4 14 16 1M16 14l3 8-3 8-3-8z",
} satisfies Record<PlaceView["key"] | "realm" | "surface" | "depth", string>;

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
  label: words.hud.places,
  attributes: { ...HUD_PART, role: "navigation" },
};

interface Destination {
  key: keyof typeof MARKS;
  label: string;
  spoken: string;
  press?: () => void;
  current: boolean;
  count?: PlaceView["count"];
  attributes: Readonly<Record<string, string>>;
  arrow?: "▲" | "▾";
}

const switches = ({ realm, layer }: PlaceSwitchView): Destination[] => [
  {
    key: "realm",
    label: words.realm,
    spoken: words.realm,
    current: realm.current,
    count: realm.count,
    press: realm.open,
    attributes: realmAttributes(realm),
  },
  {
    key: layer.icon === layerMark(0) ? "surface" : "depth",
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
  attributes: {
    "data-place-key": place.key,
    ...(place.expanded !== undefined && { "aria-expanded": String(place.expanded) }),
  },
});

const destination = (look: HudLook, place: Destination, width: number): UiBox => {
  const { phone, tone, type } = look;
  const { key, label, press, current, arrow, count } = place;
  const side = phone ? 25 : 32;
  const mark = drawnUrl(
    32,
    32,
    `<path fill="${cssOf(tone.gold)}" fill-rule="evenodd" stroke="${cssOf(tone.dark)}" stroke-width="2" paint-order="stroke" d="${MARKS[key]}"/>`,
  );
  const caption = outlinedIn(look)({ ...type.labelStrong, size: phone ? 14 : 16, line: phone ? 17 : 20 });
  const icon = stack(
    [
      image(mark, side, { opacity: press ? 1 : 0.5 }),
      arrow && { ...turnSign(arrow, tone.gold), offset: [side + 3, (side - 10) / 2] },
    ],
    { width: side, height: side },
  );
  const content = column(
    [icon, text(label, caption, current ? tone.gold : press ? tone.ink : tone.muted, { lines: 1, leastSize: 12 })],
    {
      width,
      height: HEIGHT,
      align: "center",
      justify: "center",
      gap: phone ? 2 : 5,
      hover: { fill: withAlpha(tone.gold, 0.16) },
      element: footButton({ ...place, chosen: current }),
    },
  );
  return stack(
    [
      content,
      current &&
        row([], {
          width: side,
          height: 2,
          offset: [(width - side) / 2, HEIGHT - 2],
          paint: { fill: tone.gold },
          untouched: true,
        }),
      count &&
        cornerBadgeOf(look)({ word: count.value, label: count.label }, { right: width, top: 11, stands: "joined" }),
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
  const side = upright ? width / (pair.length + places.length) : width;
  const draw = (place: Destination) => destination(look, place, side);
  return line(
    [line(pair.map(draw), { element: switchElement(switcher) }), ...places.map((place) => draw(tool(place)))],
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

export const placeDoors = (look: HudLook, places: readonly PlaceView[]): UiBox =>
  row(
    places.map((place) => destination(look, tool(place), 84)),
    { element: NAVIGATION },
  );

export const layerMenu = (look: HudLook, layers: readonly LayerView[], width: number, close: () => void): UiBox => {
  const pad = look.phone ? 10 : 8;
  return kitOf(look).panel({
    face: "panel",
    width,
    pad: [pad, pad, pad, pad],
    layer: { modal: false, close, closesOutside: true },
    attributes: HUD_PART,
    body: [
      column(
        layers.map((layer) => layerRow(look, layer, close)),
        {
          gap: 2,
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
  const { type, tone, phone } = look;
  const { label, icon, line, depth, selected, locked, choose } = layer;
  return kitOf(look).panel({
    face: "bare",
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
          art(locked ? "lock" : icon, phone ? 26 : 18, locked ? 0.6 : 1),
          column(
            [
              text(label, phone ? type.heading : type.strong, locked ? tone.muted : tone.ink),
              line !== undefined && text(line, type.label, tone.muted),
            ],
            { gap: 2, grow: 1 },
          ),
          selected && art("check", 16),
        ],
        {
          height: line === undefined ? (phone ? 48 : 36) : undefined,
          gap: phone ? 12 : 8,
          pad: phone ? [6, 8, 6, 8] : [4, 8, 4, 8],
          align: "center",
        },
      ),
    ],
  });
};
