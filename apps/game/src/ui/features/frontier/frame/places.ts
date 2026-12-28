import type { HudLook } from "@/three/ui/hud-look";
import { column, row, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { type FootPlace, footButton, kitOf } from "@/three/ui/ui-kit";
import { isArmyFace } from "@/ui/design-system/army-face";
import { iconUrl, type IconMeaning, placePicture } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, HUD_PART } from "./frame-marks";

const FOOT = { side: 6, under: 10 } as const;

const PLATE_HEIGHT = 54;
const DOORS = { height: 68, door: 96 } as const;

export interface PlaceView {
  key: string;
  label: string;
  spoken: string;
  icon: IconMeaning;
  count?: { value: string; label?: string };
  current: boolean;
  expanded?: boolean;
  press: () => void;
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
  realm: { icon: IconMeaning; current: boolean; open?: () => void; count?: PlaceView["count"] };
  layer: { icon: IconMeaning; label: string; current: boolean; open: boolean; single: boolean; press: () => void };
}

export const placeShown = ({ realm, layer }: PlaceSwitchView): Record<string, string> => ({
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

const newsOf = ({ count }: Pick<PlaceView, "count">): FootPlace["count"] =>
  count && { word: count.value, label: count.label };

const placeOf = (
  place: Pick<PlaceView, "key" | "icon" | "label" | "spoken" | "current" | "count"> & {
    press?: () => void;
  },
  attributes: Readonly<Record<string, string>>,
): FootPlace => {
  const { key, icon, label, spoken, current, press } = place;
  return {
    key,
    word: label,
    iconUrl: iconUrl(icon),
    portrait: isArmyFace(icon),
    count: newsOf(place),
    chosen: current,
    spoken,
    press,
    attributes,
  };
};

const seatedPlace = (place: PlaceView): FootPlace =>
  placeOf(place, {
    "data-place-key": place.key,
    ...(place.expanded !== undefined && { "aria-expanded": String(place.expanded) }),
  });

const switchPlaces = ({ realm, layer }: PlaceSwitchView, opens: "up" | "down"): FootPlace[] => [
  placeOf(
    { ...realm, key: "realm", label: words.realm, spoken: words.realm, press: realm.open },
    realmAttributes(realm),
  ),
  {
    ...placeOf({ ...layer, key: "layer", spoken: `${words.mapView}, ${layer.label}` }, layerAttributes(layer)),
    arrowUrl: layer.single ? undefined : iconUrl(layer.open === (opens === "up") ? "chevron-down" : "chevron-up"),
  },
];

const NAVIGATION: UiElement = {
  tag: "div",
  label: words.hud.places,
  attributes: { ...HUD_PART, role: "navigation" },
};

export const footBar = (
  look: HudLook,
  { places, switcher }: { places: readonly PlaceView[]; switcher: PlaceSwitchView },
  { width, upright }: { width: number; upright: boolean },
): UiBox => {
  const side = upright ? FOOT.side : 0;
  const bar = kitOf(look).placeBar(
    {
      switching: { places: switchPlaces(switcher, "up"), element: switchElement(switcher)! },
      places: places.map(seatedPlace),
      stacked: !upright,
      element: NAVIGATION,
    },
    { width: width - 2 * side, phone: look.phone },
  );
  return row([bar], { width, pad: [0, side, upright ? FOOT.under : 0, side] });
};

const rosterButton = (look: HudLook, view: PlaceView): UiBox =>
  kitOf(look).stoneBar(
    [
      {
        key: view.key,
        width: 128,
        chosen: view.current,
        badge: newsOf(view),
        element: footButton(seatedPlace(view)),
        inside: row(
          [art(view.icon, isArmyFace(view.icon) ? 48 : 30), text(view.label, look.type.strong, look.tone.ink)],
          {
            align: "center",
            gap: 6,
          },
        ),
      },
    ],
    { height: PLATE_HEIGHT },
  );

export const placePlate = (look: HudLook, switcher: PlaceSwitchView, armies?: PlaceView): UiBox =>
  row(
    [
      kitOf(look).stoneBar(
        switchPlaces(switcher, "down").map((place) => ({
          key: place.key,
          word: place.word,
          arrowUrl: place.arrowUrl,
          chosen: place.chosen,
          badge: place.count,
          element: footButton(place),
        })),
        { height: PLATE_HEIGHT, element: switchElement(switcher) },
      ),
      armies && rosterButton(look, armies),
    ],
    { element: NAVIGATION, gap: 8 },
  );

const doorPicture = ({ key, icon }: PlaceView): string =>
  key === "season" || key === "shop" ? placePicture(key) : iconUrl(icon);

export const placeDoors = (look: HudLook, places: readonly PlaceView[]): UiBox =>
  kitOf(look).stoneBar(
    places.map((view) => {
      const place = seatedPlace(view);
      return {
        key: place.key,
        word: place.word,
        iconUrl: doorPicture(view),
        width: DOORS.door,
        chosen: place.chosen,
        badge: place.count,
        element: footButton(place),
      };
    }),
    { height: DOORS.height, element: NAVIGATION },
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
