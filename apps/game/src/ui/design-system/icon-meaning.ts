import { compactMarks, marks } from "./court-marks";
import { armyFaceName, type ArmyFace } from "./army-face";
import { TROOP_TYPES, TroopTier, getTroopResourceId } from "@bibliothecadao/types";
import meanings from "../../../asset-sources/facets/semantic-map.json";
import resources from "../../../asset-sources/facets/resources.json";
import type { AspectId, Language, ResourcesIds, TroopType } from "@bibliothecadao/types";

/**
 * The brand's marks the app draws, each the Realms Brand Kit v3 drawing for the size it is shown at (the kit's README:
 * the lettered mark above 120 px, the contour globe from 64 to 120 px, the small globe below 64 px). Exported from the
 * kit by scripts/build-brand.sh; the static pages (index.html, public/*.html) name the same files.
 */
export const REALMS_MARK = {
  /** The parent mark with its word: the first frame, the bar (the owner's call over the kit's size rule), the 512 px install icon. */
  lettered: "/images/logos/realms-lettered.webp",
  /** The unlettered globe, 64 to 120 px: a loader, an iPad's home-screen icons. */
  contour: "/images/logos/realms-contour.webp",
  /** The retained small globe, under 64 px: the status page's header, the favicon, a phone's home-screen and launcher icons. */
  small: "/images/logos/realms-small.webp",
} as const;

/** Each age's complete lockup (emblem, title and Realms stamp), with real alpha, for its painting or a dark field. */
export const AGE_LOCKUP = {
  blitz: "/images/logos/blitz-lockup.webp",
  frontier: "/images/logos/frontier-lockup.webp",
  eternum: "/images/logos/eternum-lockup.webp",
} as const;

export const LANGUAGE_FLAGS = {
  en: "/images/flags/gb.svg",
  "zh-Hans": "/images/flags/cn.svg",
  ja: "/images/flags/jp.svg",
  ko: "/images/flags/kr.svg",
  es: "/images/flags/es.svg",
  "pt-BR": "/images/flags/br.svg",
  fr: "/images/flags/fr.svg",
  de: "/images/flags/de.svg",
  ru: "/images/flags/ru.svg",
  tr: "/images/flags/tr.svg",
  vi: "/images/flags/vn.svg",
  id: "/images/flags/id.svg",
} satisfies Record<Language, string>;

export const LINK_PREVIEW = "/images/covers/link-preview-54d58004.png";

export type IconMeaning = keyof typeof meanings;
export type IconPixels = 64 | 128 | 256;
export const iconMeanings = Object.keys(meanings) as IconMeaning[];

type Meaning = { label: string; family: string; rotation?: number; orderId?: number; aspectId?: number } & (
  | { vector: boolean; art?: never; token?: never; rewardChest?: never; army?: never }
  | { art: string; token?: never; rewardChest?: never; army?: never }
  | { token: string; art?: never; rewardChest?: never; army?: never }
  | { rewardChest: string; art?: never; token?: never; army?: never }
  | { army: string; art?: never; token?: never; rewardChest?: never }
);
export function iconDefinition(name: IconMeaning): Meaning {
  const definition: Meaning = meanings[name];
  if (!definition) throw new Error(`Unknown icon meaning: ${name}`);
  return definition;
}

const aspectMeanings = new Map(
  iconMeanings.flatMap((name) => {
    const entry = iconDefinition(name);
    return entry.aspectId === undefined ? [] : [[entry.aspectId, name] as const];
  }),
);

export function aspectMeaning(aspect: AspectId): IconMeaning {
  const meaning = aspectMeanings.get(aspect);
  if (!meaning) throw new Error(`Unknown Aspect icon: ${aspect}`);
  return meaning;
}

export const armyFaceMeaning = (face: ArmyFace): IconMeaning => {
  const meaning = `army-${armyFaceName(face)}` as IconMeaning;
  iconDefinition(meaning);
  return meaning;
};

const portraits = new Map(
  TROOP_TYPES.map((troop) => [
    resourceMeaning(getTroopResourceId(troop, TroopTier.T1)),
    armyFaceMeaning({ troop, order: null, aspect: null, skin: undefined }),
  ]),
);

export function troopPortraitMeaning(troops: { category: string; tier: string }): IconMeaning {
  const name = `${troops.category.toLowerCase()}-${troops.tier.toLowerCase()}` as IconMeaning;
  if (!/^(knight|archer|paladin)-t[123]$/.test(name)) throw new Error(`Unknown troop icon: ${name}`);
  iconDefinition(name);
  return portraits.get(name) ?? name;
}

export function compactIconUrl(name: IconMeaning): string {
  return compactMarks.get(name) ?? iconUrl(name);
}

export function iconUrl(meaning: IconMeaning | ResourcesIds, pixels: IconPixels = 64): string {
  const name = typeof meaning === "number" ? resourceMeaning(meaning) : meaning;
  const mark = marks[name];
  if (mark) return mark;
  const definition = iconDefinition(portraits.get(name) ?? name);
  if ("vector" in definition) throw new Error(`Missing Court mark: ${name}`);
  if (definition.rewardChest) return `/images/blitz-chests/${definition.rewardChest}.webp`;
  if (definition.army) return `/images/armies/${definition.army}.webp`;
  return definition.token ? `/tokens/${definition.token}.svg` : `/icons/facets/${pixels}/${definition.art}.webp`;
}

export const mapPortraitUrl = {
  Knight: "/images/hud/map-knight.webp",
  Archer: "/images/hud/map-archer.webp",
  Paladin: "/images/hud/map-scout.webp",
} satisfies Record<TroopType, string>;

export const golemPortraitUrl = "/images/hud/golem.webp";

export const castlePictureUrl = (skin: string, rank: number): string => `/images/castles/${skin}-${rank}.webp`;

/** A resource's artwork, by its id: the one way to name a resource's icon (a display name is not a key). */
export function resourceMeaning(resource: ResourcesIds): IconMeaning {
  const entry = resources[String(resource) as keyof typeof resources];
  if (!entry) throw new Error(`Unknown resource icon: ${resource}`);
  return entry.meaning as IconMeaning;
}

const orderMeanings = new Map(
  iconMeanings.flatMap((name) => {
    const entry = iconDefinition(name);
    return entry.orderId === undefined ? [] : [[entry.orderId, name] as const];
  }),
);
export function orderMeaning(order: number): IconMeaning {
  const meaning = orderMeanings.get(order);
  if (!meaning) throw new Error(`Unknown Order icon: ${order}`);
  return meaning;
}
