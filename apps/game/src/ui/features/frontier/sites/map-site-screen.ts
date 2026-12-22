import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import type { Price } from "@/ui/design-system/kit/price-faces";
import { words } from "@/ui/design-system/kit/words";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { formatGain, formatShort, formatShortChange } from "@bibliothecadao/types";

import type { DockArmy } from "../hud/dock-armies";
import { type MapSiteKind, mapSite, wellRefillLands } from "./map-site-plan";
import { STAMINA_SEGMENT } from "@/ui/design-system/kit/stamina-segment";
import { pricesOf } from "./site-card-screen";

export type SiteTaker = { art: IconMeaning; label: string; tiles: number; nearest: boolean };

export type SiteAction =
  | { kind: "refused"; line: string }
  | { kind: "use"; busy: string | undefined; onUse: () => void }
  | { kind: "move"; prices: readonly Price[]; onMove: () => void };

export interface MapSiteCardFacts {
  kind: MapSiteKind;
  gain: number | undefined;
  army: DockArmy | undefined;
  taker: SiteTaker | undefined;
  action: SiteAction | null;
  onClose: () => void;
}

export const mapSiteCard = (card: MapSiteCardFacts, { look, width, height }: FrameSpace): UiBox => {
  const { kind, gain, army, taker, action } = card;
  const { type, tone } = look;
  const { name, icon } = mapSite(kind);
  return windowsOf(look).frame({
    title: name,
    closing: { label: words.close, iconUrl: iconUrl("close"), close: card.onClose },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          kind === "Shrine" ? taker && shrineTaker(taker, look) : army && wellUser(army, gain, look),
          text(kind === "Shrine" ? words.siteUse.shrineRule : wellRule(army?.stamina, gain), type.label, tone.muted, {
            element: { tag: "span", attributes: { "data-site-rule": "" } },
          }),
          action?.kind === "refused" &&
            text(action.line, type.label, tone.warn, {
              element: { tag: "p", attributes: { "data-site-refused": "", role: "status" } },
            }),
        ],
        { gap: 8 },
      ),
    ],
    note: row(
      [
        image(iconUrl(icon), 32),
        gainChip(kind, gain, army?.stamina, look),
        action?.kind === "move" && pricesOf(action.prices, look),
      ],
      { gap: 8, align: "center", wrap: true },
    ),
    actions: action ? [siteButton(action, look)] : undefined,
  });
};

const siteButton = (action: SiteAction, look: HudLook): UiNode | null => {
  if (action.kind === "refused") return null;
  return action.kind === "use"
    ? kitOf(look).button(words.use, action.onUse, { kind: "primary", busy: action.busy })
    : kitOf(look).button(words.move, action.onMove, { kind: "primary", iconUrl: iconUrl("move") });
};

const gainChip = (
  kind: MapSiteKind,
  gain: number | undefined,
  stamina: StaminaBar | undefined,
  look: HudLook,
): UiBox => {
  const { chip } = kitOf(look);
  if (kind === "Shrine") return chip(words.siteOath.label, { iconUrl: iconUrl("shrine") });
  const said =
    gain === undefined || !stamina
      ? words.wellRefillShare(nativeRuleConstants.WELL_REFILL_PERCENT)
      : formatShort(wellRefillLands(gain, stamina), { signed: true });
  return chip(said, { iconUrl: iconUrl("stamina"), label: `${words.stamina} ${said}` });
};

const shrineTaker = ({ art, label, tiles, nearest }: SiteTaker, { type, tone }: HudLook): UiBox =>
  row(
    [
      image(iconUrl(art), 32),
      column([text(label, type.strong, tone.ink), text(words.siteUse.armyAt(tiles, nearest), type.label, tone.muted)], {
        grow: 1,
      }),
    ],
    { gap: 8, align: "center", element: { tag: "div", attributes: { "data-site-user": "" } } },
  );

const wellRule = (stamina: StaminaBar | undefined, gain: number | undefined): string => {
  if (!stamina || gain === undefined)
    return words.siteUse.wellShareRule(words.wellRefillShare(nativeRuleConstants.WELL_REFILL_PERCENT));
  const lands = wellRefillLands(gain, stamina);
  return lands === 0 ? words.siteUse.wellFull : words.siteUse.wellRule(formatGain(lands));
};

const wellUser = ({ art, label, stamina }: DockArmy, gain: number | undefined, look: HudLook): UiBox => {
  const { type, tone } = look;
  const lands = stamina && gain !== undefined ? wellRefillLands(gain, stamina) : undefined;
  const after = stamina && lands !== undefined ? stamina.current + lands : undefined;
  return row(
    [
      image(iconUrl(art), 40),
      column(
        [
          text(label, type.strong, tone.ink),
          row(
            [
              kitOf(look).bar({
                label: words.stamina,
                value: stamina?.current ?? null,
                max: stamina?.max ?? 1,
                gain: lands,
                segment: STAMINA_SEGMENT,
                grow: 1,
              }),
              text(formatShortChange(stamina?.current, after), type.strong, tone.ink, {
                element: { tag: "span", attributes: { "data-stamina-change": "" } },
              }),
            ],
            { gap: 8, align: "center" },
          ),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: 12, align: "center", element: { tag: "div", attributes: { "data-site-user": "" } } },
  );
};
