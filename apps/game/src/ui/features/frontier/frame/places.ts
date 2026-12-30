import { DESKTOP_RAIL } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { courtArt, courtMark, kitOf, placePicture } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { layerMark } from "../hud/map-layers";
import { art, HUD_PART } from "./frame-marks";
import { CREST, crest, questAttributes, type QuestView } from "./top-bar";
import type { PlaceView } from "./use-place-views";

const HEIGHT = DESKTOP_RAIL.tools;
export const placeMarks = {
  realm: courtMark("M2 26V9l3 2 3-2v6h3V8l5-7 5 7v7h3V9l3 2 3-2v17l-11 4V20a3 3 0 0 0-6 0v10zM15 10v5h2v-5z"),
  surface: courtMark("M1 22l10-15 4 6 6-10 10 19-9-6-4 3-6-6zM3 24l13 3 13-3-13 7z"),
  chat: placePicture("chat"),
  menu: courtMark("M4 5h24v4H4zm0 9h24v4H4zm0 9h24v4H4z"),
  season: placePicture("season"),
  shop: placePicture("shop"),
  research: courtMark(
    "M2 5Q9 2 15 7V29Q9 24 2 26ZM30 5Q23 2 17 7V29Q23 24 30 26ZM5 9V11L12 13V11ZM5 15V17L12 19V17ZM20 11V13L27 11V9ZM20 17V19L27 17V15Z",
  ),
  feed: courtMark(
    "M4 3h22q5 0 5 6v3h-5V8h-2v16q0 5-5 5H5q-4 0-4-5v-3h5V8Q6 5 4 3zM10 9v3h10V9zm0 6v3h8v-3zM5 24q0 2 2 2h11l-1-2z",
  ),
  settings: placePicture("settings"),
} satisfies Record<PlaceView["key"] | "realm" | "surface", string>;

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

const layerPicture = (icon: IconMeaning) => (icon === layerMark(0) ? placeMarks.surface : iconUrl(icon));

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
  const side = phone ? 25 : 32;
  const kit = kitOf(look);
  const caption = kit.outlined(phone ? type.strong : type.control);
  const color = current ? tone.gold : press ? tone.ink : tone.muted;
  const news = count && kit.badge({ word: count.value, label: count.label });
  const icon = stack(
    [
      image(place.picture, side, { opacity: press ? 1 : 0.5 }),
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
      content,
      current && {
        ...kit.rule({ width: side, height: 2, tint: "gold" }),
        offset: [(width - side) / 2, HEIGHT - 2],
        untouched: true,
      },
      news && { ...news, offset: [width - news.width! - 3, 1], untouched: true },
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

const questCrest = (look: HudLook, quest: QuestView) => {
  const told = column(
    [
      image(quest.iconUrl, 36),
      text(words.dayBanner.quest, look.type.day, look.tone.ink, { lines: 1 }),
      quest.badge?.value && text(quest.badge.value, look.type.control, look.tone.gold, { lines: 1, shrink: true }),
      quest.badge?.icon && image(iconUrl(quest.badge.icon), 20),
    ],
    { width: CREST.width, pad: [8, 4, 0, 4], align: "center" },
  );
  return kitOf(look).panel({
    key: "quest",
    face: "hung",
    label: quest.label,
    tip: quest.objective ?? quest.label,
    press: quest.press,
    voice: "tab",
    attributes: { ...questAttributes(quest), "aria-expanded": String(quest.open) },
    body: [crest(look, told, quest.waits ? { word: "1", label: quest.label } : undefined)],
  });
};

export const placeDoors = (
  look: HudLook,
  places: readonly PlaceView[],
  room: number,
  quest: QuestView | null = null,
): UiBox => {
  const least = 32;
  const pad = 8;
  const beside = quest && room < places.length * least + 2 * pad + CREST.height;
  const available = room - 2 * pad - (quest && !beside ? CREST.height : 0);
  const columns = places.length * least <= available ? 1 : 2;
  const rows = Math.ceil(places.length / columns);
  const height = Math.max(least, Math.min(44, Math.floor(available / rows)));
  const kit = kitOf(look);
  const doors = places.map(({ key, label, spoken, press, current, count, expanded }) =>
    kit.panel({
      key,
      face: "bare",
      label: spoken,
      press,
      voice: "tab",
      attributes: {
        "data-place-key": key,
        ...(current && { "aria-current": "page" }),
        ...(expanded !== undefined && { "aria-expanded": String(expanded) }),
      },
      body: [
        row(
          [
            image(placeMarks[key], 28),
            text(label, look.type.strong, current ? look.tone.gold : look.tone.ink, {
              lines: 1,
              shrink: true,
            }),
            count && kit.badge({ word: count.value, label: count.label }),
          ],
          { height, align: "center", gap: 8 },
        ),
      ],
    }),
  );
  const groups = Array.from({ length: columns }, (_, i) =>
    column(doors.slice(i * rows, (i + 1) * rows), { width: 174 }),
  );
  const width = 174 * columns + 2 * pad;
  const bandHeight = height * rows + 2 * pad;
  const arrange = beside ? row : column;
  return arrange(
    [
      stack(
        [
          image(courtArt.RAIL, width, { height: bandHeight, fill: true }),
          row(groups, { element: NAVIGATION, pad: [pad, pad, pad, pad] }),
        ],
        { width, height: bandHeight },
      ),
      quest && questCrest(look, quest),
    ],
    { align: "center" },
  );
};

export const layerMenu = (look: HudLook, layers: readonly LayerView[], width: number, close: () => void): UiBox => {
  const pad = look.phone ? 10 : 8;
  return kitOf(look).panel({
    face: "panel",
    width,
    layer: { modal: false, close, closesOutside: true },
    attributes: HUD_PART,
    body: [
      look.phone &&
        row([kitOf(look).iconButton(words.close, iconUrl("close"), close, { kind: "close" })], {
          justify: "end",
          pad: [4, 4, 0, 4],
          element: { tag: "div", dragDown: close },
        }),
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
          image(locked ? iconUrl("lock") : layerPicture(icon), phone ? 26 : 18, { opacity: locked ? 0.6 : 1 }),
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
