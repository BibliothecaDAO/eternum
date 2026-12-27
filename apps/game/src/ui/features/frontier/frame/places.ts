import type { HudLook } from "@/three/ui/hud-look";
import { column, row, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { type FootPlace, footButton, kitOf } from "@/three/ui/ui-kit";
import { iconUrl, type IconMeaning, placePicture } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, HUD_PART } from "./frame-marks";

const SIDE_GAP = 4;
const FOOT_PLACES = { before: ["research"], after: ["season", "shop", "chat"] } as const;

const PLATE_HEIGHT = 54;
const DOORS = { height: 68, door: 96 } as const;

export interface PlaceView {
  key: string;
  label: string;
  spoken: string;
  icon: IconMeaning;
  count?: { value: string; label?: string; good: boolean };
  dot?: string;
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

const switchElement = ({ realm, layer }: PlaceSwitchView): UiBox["element"] => ({
  tag: "div",
  label: words.mapView,
  attributes: { role: "group", "data-place-switch": "", "data-place": realm.current ? words.realm : layer.label },
});

const realmAttributes = ({ icon }: PlaceSwitchView["realm"]): Record<string, string> => ({ "data-realm-mark": icon });

const layerAttributes = ({ single, open }: PlaceSwitchView["layer"]): Record<string, string> => ({
  "data-place-pill": "",
  ...(!single && { "aria-haspopup": "true", "aria-expanded": String(open) }),
});

const countBadge = (count: NonNullable<PlaceView["count"]>) => ({
  word: count.value,
  label: count.label,
  tint: count.good ? ("good" as const) : undefined,
});

const placeOf = (
  place: Pick<PlaceView, "key" | "icon" | "label" | "spoken" | "current" | "count"> & { press?: () => void },
  attributes: Readonly<Record<string, string>>,
): FootPlace => {
  const { key, icon, label, spoken, current, count, press } = place;
  return {
    key,
    word: label,
    iconUrl: iconUrl(icon),
    count: count && countBadge(count),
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
  width: number,
): UiBox => {
  const [before, after] = [FOOT_PLACES.before, FOOT_PLACES.after].map((keys: readonly string[]) =>
    places.filter(({ key }) => keys.includes(key)).map(seatedPlace),
  );
  return kitOf(look).placeBar(
    {
      switching: { places: switchPlaces(switcher, "up"), element: switchElement(switcher)! },
      before: before!,
      after: after!,
      element: NAVIGATION,
    },
    { width, phone: look.phone },
  );
};

export const sideBar = (
  look: HudLook,
  { places, switcher }: { places: readonly PlaceView[]; switcher: PlaceSwitchView },
  width: number,
): UiBox => {
  const plates = (stood: readonly FootPlace[]) =>
    stood.map(({ spoken, count, ...place }) =>
      kitOf(look).wordPlate({ ...place, label: spoken, badge: count, size: "narrow", width }),
    );
  return column(
    [
      column(plates(switchPlaces(switcher, "up")), { gap: SIDE_GAP, element: switchElement(switcher) }),
      ...plates(places.map(seatedPlace)),
    ],
    { gap: SIDE_GAP, element: NAVIGATION },
  );
};

const newsOf = (count: FootPlace["count"]) => count && { word: count.word, label: count.label, face: "news" as const };

export const placePlate = (look: HudLook, switcher: PlaceSwitchView): UiBox =>
  row(
    [
      kitOf(look).stoneBar(
        switchPlaces(switcher, "down").map((place) => ({
          key: place.key,
          word: place.word,
          arrowUrl: place.arrowUrl,
          chosen: place.chosen,
          badge: newsOf(place.count),
          element: footButton(place),
        })),
        { height: PLATE_HEIGHT, element: switchElement(switcher) },
      ),
    ],
    { element: NAVIGATION },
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
        badge: newsOf(place.count) ?? (view.dot === undefined ? undefined : { label: view.dot }),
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
