import type { HudLook } from "@/three/ui/hud-look";
import { column, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { textWidth } from "@/three/ui/ui-type";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, caps, part } from "./frame-marks";

const BAR_PAD = 4;
const TAB_HEIGHT = 56;
const PLACE_HEIGHT = 36;
const PLACE_SIDE = 8;
const SWITCH_HEIGHT = 40;
const FAINT = 0.6;
const LAYER_PILL = 132;

export interface PlaceView {
  key: string;
  label: string;
  spoken: string;
  icon: IconMeaning;
  count?: { value: string; label?: string; good: boolean };
  dot?: string;
  current: boolean;
  press: () => void;
}

export interface GloryView {
  value: string;
  tip: string;
}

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
  realm: { icon: IconMeaning; current: boolean; open?: () => void };
  layer: { icon: IconMeaning; label: string; current: boolean; open: boolean; single: boolean; press: () => void };
}

const switchElement = ({ realm, layer }: PlaceSwitchView): UiBox["element"] => ({
  tag: "div",
  label: words.mapView,
  attributes: { role: "group", "data-place-switch": "", "data-place": realm.current ? words.realm : layer.label },
});

const layerAttributes = ({ single, open }: PlaceSwitchView["layer"]): Record<string, string> => ({
  "data-place-pill": "",
  ...(!single && { "aria-haspopup": "true", "aria-expanded": String(open) }),
});

export const tabBar = (
  look: HudLook,
  { places, switcher }: { places: readonly PlaceView[]; switcher: PlaceSwitchView },
  { width, upright }: { width: number; upright: boolean },
): UiBox => {
  const { realm, layer } = switcher;
  const across = places.length + 2;
  const tabWidth = upright ? (width - 2 * BAR_PAD - 4 * (across - 1)) / across : width - 2 * BAR_PAD;
  const placeTabs = [
    tab(look, tabWidth, {
      icon: realm.icon,
      label: words.realm,
      spoken: words.realm,
      current: realm.current,
      press: realm.open,
      attributes: {},
    }),
    tab(look, tabWidth, {
      icon: layer.icon,
      label: layer.label,
      spoken: `${words.mapView}, ${layer.label}`,
      current: layer.current,
      press: layer.press,
      chevron: layer.single ? undefined : layer.open ? "chevron-up" : "chevron-down",
      attributes: layerAttributes(layer),
    }),
  ];
  const line = upright ? row : column;
  return kitOf(look).plate(
    line(
      [
        line(placeTabs, { gap: 4, element: switchElement(switcher) }),
        ...places.map(({ label, spoken, icon, count, current, press }) =>
          tab(look, tabWidth, { label, spoken, icon, count, current, press, attributes: {} }),
        ),
      ],
      {
        width,
        gap: 4,
        pad: upright ? [BAR_PAD, BAR_PAD, BAR_PAD, BAR_PAD] : [BAR_PAD, BAR_PAD, 0, BAR_PAD],
        element: part({ tag: "div", label: words.hud.places, attributes: { role: "navigation" } }),
      },
    ),
  );
};

interface TabView {
  icon: IconMeaning;
  label: string;
  spoken: string;
  current: boolean;
  count?: PlaceView["count"];
  chevron?: IconMeaning;
  press?: () => void;
  attributes: Readonly<Record<string, string>>;
}

const tab = (look: HudLook, width: number, view: TabView): UiBox => {
  const { type, tone } = look;
  const { icon, label, spoken, current, count, chevron, press, attributes } = view;
  const name = row(
    [text(label, type.tab, current ? tone.ink : tone.muted, { lines: 1, shrink: true }), chevron && art(chevron, 11)],
    { gap: 2, align: "center" },
  );
  return kitOf(look).plate(
    stack(
      [
        column([art(icon, 24, press ? 1 : FAINT), name], {
          width,
          height: TAB_HEIGHT,
          gap: 4,
          pad: [6, 2, 4, 2],
          align: "center",
          justify: "center",
        }),
        count && tabCount(look, count, width),
      ],
      {
        width,
        height: TAB_HEIGHT,
        element: {
          tag: "button",
          label: spoken,
          press,
          attributes: { ...attributes, ...(current && { "aria-current": "page" }), ...(!press && { disabled: "" }) },
        },
      },
    ),
    { face: "plain", chosen: current, edge: current ? "lineStrong" : undefined },
  );
};

const tabCount = (look: HudLook, count: NonNullable<PlaceView["count"]>, width: number): UiBox => ({
  ...kitOf(look).badge({
    word: count.value,
    label: count.label,
    tint: count.good ? "good" : "gold",
  }),
  offset: [width / 2 + 5, 1],
});

export const placeButtons = (look: HudLook, places: readonly PlaceView[], glory: GloryView | null): UiBox =>
  row(
    places.map((place) => placeButton(look, place, place.key === "season" ? glory : null)),
    { gap: 4, element: { tag: "div", label: words.hud.places, attributes: { role: "tablist" } } },
  );

const placeButton = (look: HudLook, place: PlaceView, glory: GloryView | null): UiBox => {
  const { type, tone } = look;
  const { badge, plate } = kitOf(look);
  const { key, label, spoken, icon, count, dot, current, press } = place;
  const name = caps(label);
  const inside: readonly (UiNode | false | null)[] = [
    art(icon, 16),
    text(name, type.caps, tone.ink),
    glory && text("·", type.label, tone.muted),
    glory &&
      text(glory.value, type.strong, tone.gold, { element: { tag: "span", attributes: { "data-glory-value": "" } } }),
  ];
  return plate(
    stack(
      [
        row(inside, {
          gap: 4,
          grow: 1,
          height: PLACE_HEIGHT,
          pad: [0, PLACE_SIDE, 0, PLACE_SIDE],
          align: "center",
          justify: "center",
        }),
        dot !== undefined && row([badge({ label: dot })], { grow: 1, justify: "end", offset: [3, -3] }),
        count &&
          row([badge({ word: count.value, label: count.label, tint: count.good ? "good" : "gold" })], {
            grow: 1,
            justify: "end",
            offset: [7, -7],
          }),
      ],
      {
        key: `place-${key}`,
        width: glory || count ? undefined : Math.ceil(textWidth(name, type.caps)) + 20 + PLACE_SIDE * 2,
        height: PLACE_HEIGHT,
        element: part({
          tag: "button",
          label: spoken,
          press,
          tip: glory?.tip,
          attributes: {
            role: "tab",
            "aria-selected": String(current),
            "data-place-key": key,
            ...(glory && { "data-glory": "true" }),
          },
        }),
      },
    ),
    { corner: "control", chosen: current, edge: current ? "accent" : glory ? "gold" : undefined },
  );
};

export const placeSwitch = (look: HudLook, view: PlaceSwitchView, named: boolean): UiBox => {
  const { type, tone } = look;
  const { plate, rule } = kitOf(look);
  const { realm, layer } = view;
  const realmHalf = row(
    [
      art(realm.icon, 22, realm.open ? 1 : FAINT),
      named && text(caps(words.realm), type.caps, realm.current ? tone.ink : tone.muted),
    ],
    {
      height: SWITCH_HEIGHT,
      gap: 8,
      pad: [0, 12, 0, 10],
      align: "center",
      element: {
        tag: "button",
        label: words.realm,
        press: realm.open,
        attributes: {
          "aria-pressed": String(realm.current),
          "data-realm-mark": realm.icon,
          ...(!realm.open && { disabled: "" }),
        },
      },
    },
  );
  const layerName = caps(layer.label);
  const layerHalf = row(
    [
      art(layer.icon, 22),
      named && row([text(layerName, type.caps, tone.ink)], { grow: 1 }),
      !layer.single && art(layer.open ? "chevron-up" : "chevron-down", 14),
    ],
    {
      width: named ? Math.max(LAYER_PILL, Math.ceil(textWidth(layerName, type.caps)) + 80) : undefined,
      height: SWITCH_HEIGHT,
      gap: 8,
      pad: [0, 12, 0, 12],
      align: "center",
      element: {
        tag: "button",
        label: `${words.mapView}, ${layer.label}`,
        press: layer.press,
        attributes: layerAttributes(layer),
      },
    },
  );
  return plate(
    row(
      [
        plate(realmHalf, { face: "plain", chosen: realm.current, edge: realm.current ? "accent" : undefined }),
        rule({ height: SWITCH_HEIGHT }),
        plate(layerHalf, { face: "plain", chosen: layer.open }),
      ],
      { height: SWITCH_HEIGHT, align: "stretch", element: part(switchElement(view)!) },
    ),
    { corner: "control" },
  );
};

export const layerMenu = (look: HudLook, layers: readonly LayerView[], width: number, close: () => void): UiBox => {
  const pad = look.phone ? 6 : 4;
  return kitOf(look).plate(
    column(
      [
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
      {
        width,
        pad: [pad, pad, pad, pad],
        element: part({ tag: "div", layer: { modal: false, close, closesOutside: true } }),
      },
    ),
  );
};

const layerRow = (look: HudLook, layer: LayerView, close: () => void): UiBox => {
  const { type, tone, phone } = look;
  const { label, icon, line, depth, selected, locked, choose } = layer;
  return kitOf(look).plate(
    row(
      [
        art(locked ? "lock" : icon, phone ? 26 : 18, locked ? 0.6 : 1),
        column(
          [
            text(phone ? label : caps(label), phone ? type.heading : type.caps, locked ? tone.muted : tone.ink),
            line !== undefined && text(line, type.label, tone.muted),
          ],
          { gap: 2, grow: 1 },
        ),
        selected && art("check", 16),
      ],
      {
        key: `layer-${layer.key}`,
        height: line === undefined ? (phone ? 48 : 36) : undefined,
        gap: phone ? 12 : 8,
        pad: phone ? [6, 8, 6, 8] : [4, 8, 4, 8],
        align: "center",
        element: {
          tag: "button",
          label,
          press: locked
            ? undefined
            : () => {
                close();
                choose();
              },
          attributes: {
            role: "tab",
            "aria-selected": String(selected),
            ...(depth !== undefined && { "data-depth": String(depth) }),
            ...(locked && { disabled: "", "data-locked": "true" }),
          },
        },
      },
    ),
    { face: "plain", chosen: selected },
  );
};
