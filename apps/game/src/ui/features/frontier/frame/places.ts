import type { HudLook } from "@/three/ui/hud-look";
import { insideFrame } from "@/three/ui/ui-faces";
import { column, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { textWidth } from "@/three/ui/ui-type";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, HUD_PART, part } from "./frame-marks";

const TAB_HEIGHT = 50;
const FAINT = 0.6;
const BAR_PAD = [0, 0, 6, 0] as const;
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

const realmAttributes = ({ icon }: PlaceSwitchView["realm"]): Record<string, string> => ({ "data-realm-mark": icon });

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
  const [, right, , left] = insideFrame(look.frame.card, BAR_PAD, look.ends.card);
  const inside = width - right - left;
  const tabWidth = upright ? inside / across : inside;
  const placeTabs = [
    tab(look, tabWidth, {
      icon: realm.icon,
      label: words.realm,
      spoken: words.realm,
      current: realm.current,
      press: realm.open,
      attributes: realmAttributes(realm),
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
  return kitOf(look).panel({
    face: "panel",
    width,
    pad: BAR_PAD,
    label: words.hud.places,
    attributes: { ...HUD_PART, role: "navigation" },
    body: [
      line([
        line(placeTabs, { element: switchElement(switcher) }),
        ...places.map(({ label, spoken, icon, count, current, press }) =>
          tab(look, tabWidth, { label, spoken, icon, count, current, press, attributes: {} }),
        ),
      ]),
    ],
  });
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
    [text(label, type.badge, current ? tone.gold : tone.ink, { lines: 1, shrink: true }), chevron && art(chevron, 11)],
    { gap: 2, align: "center" },
  );
  return kitOf(look).panel({
    face: "bare",
    chosen: current,
    label: spoken,
    press,
    disabled: !press,
    attributes: { ...attributes, ...(current && { "aria-current": "page" }) },
    body: [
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
        { width, height: TAB_HEIGHT },
      ),
    ],
  });
};

const countTint = ({ good }: NonNullable<PlaceView["count"]>) => (good ? "good" : undefined);

const tabCount = (look: HudLook, count: NonNullable<PlaceView["count"]>, width: number): UiBox => ({
  ...kitOf(look).badge({
    word: count.value,
    label: count.label,
    tint: countTint(count),
  }),
  offset: [width / 2 + 5, 1],
});

export const placeButtons = (look: HudLook, places: readonly PlaceView[], glory: GloryView | null): UiBox =>
  kitOf(look).panel({
    face: "strip",
    body: [
      row(
        places.map((place) => placeButton(look, place, place.key === "season" ? glory : null)),
        { element: { tag: "div", label: words.hud.places, attributes: { role: "tablist" } } },
      ),
    ],
  });

const placeButton = (look: HudLook, place: PlaceView, glory: GloryView | null): UiBox => {
  const { type, tone } = look;
  const { badge, chip } = kitOf(look);
  const { key, label, spoken, icon, count, dot, current, press } = place;
  const face = chip(label, {
    pill: true,
    joined: true,
    iconUrl: iconUrl(icon),
    label: spoken,
    press,
    chosen: current,
    tip: glory?.tip,
    end:
      glory === null
        ? undefined
        : row(
            [
              text("·", type.label, tone.muted),
              text(glory.value, type.strong, tone.gold, {
                element: { tag: "span", attributes: { "data-glory-value": "" } },
              }),
            ],
            { gap: 4, align: "center" },
          ),
    attributes: {
      ...HUD_PART,
      role: "tab",
      "aria-selected": String(current),
      "data-place-key": key,
      ...(glory && { "data-glory": "true" }),
    },
  });
  const hung = (mark: UiBox, out: number) =>
    row([mark], { grow: 1, justify: "end", offset: [out, -out], untouched: true });
  return stack(
    [
      face,
      dot !== undefined && hung(badge({ label: dot }), 3),
      count && hung(badge({ word: count.value, label: count.label, tint: countTint(count) }), 7),
    ],
    { key: `place-${key}` },
  );
};

export const placeSwitch = (look: HudLook, view: PlaceSwitchView, named: boolean): UiBox => {
  const { chip } = kitOf(look);
  const { realm, layer } = view;
  const realmHalf = chip(named ? words.realm : "", {
    pill: true,
    iconUrl: iconUrl(realm.icon),
    label: words.realm,
    press: realm.open,
    disabled: !realm.open,
    chosen: realm.current,
    attributes: { "aria-pressed": String(realm.current), ...realmAttributes(realm) },
  });
  const layerHalf = chip(named ? layer.label : "", {
    pill: true,
    iconUrl: iconUrl(layer.icon),
    label: `${words.mapView}, ${layer.label}`,
    press: layer.press,
    chosen: layer.open,
    end: layer.single
      ? undefined
      : row([art(layer.open ? "chevron-up" : "chevron-down", 14)], { grow: 1, justify: "end" }),
    attributes: layerAttributes(layer),
  });
  const layerWidth = Math.max(LAYER_PILL, Math.ceil(textWidth(layer.label, look.type.strong)) + 80);
  return row([realmHalf, named ? { ...layerHalf, width: layerWidth } : layerHalf], {
    gap: 6,
    align: "center",
    element: part(switchElement(view)!),
  });
};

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
