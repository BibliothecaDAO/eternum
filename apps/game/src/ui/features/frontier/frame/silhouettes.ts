import { HUD_SHEET, STOCK_HEX, VEIL_GOLD } from "@/tokens";
import { courtMark } from "@/three/ui/ui-kit";
import homes from "@/ui/design-system/home-icons.json";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import type { RealmLevels } from "@bibliothecadao/types";
import { FRONTIER_STORES, STORE_KINDS, type StoreKind } from "../stores";

const STOCK_MARKS = {
  essence: courtMark("M16 1l4 10 8 4-2 9-10 7-10-7-2-9 8-4zm0 9-6 9 6 7 6-7z", STOCK_HEX.essence),
  labor: courtMark("M4 8l7-6 17 10-4 8-8-5-8 15-5-3 10-14z", STOCK_HEX.labor),
  wheat: courtMark(
    "M16 0q7 8 0 12-7-4 0-12M5 6q10 3 10 11Q6 16 5 6m22 0q-10 3-10 11Q26 16 27 6M5 15q10 3 10 10Q6 24 5 15m22 0q-10 3-10 10Q26 24 27 15M15 26h2v6h-2z",
    STOCK_HEX.wheat,
  ),
  fragments: courtMark("M16 0l6 9-6 22-6-22zM2 11l7 3 4 15-9-7zm28 0-7 3-4 15 9-7z", STOCK_HEX.fragments),
  troops: courtMark("M4 5l12-4 12 4-2 15-10 11L6 20zM16 5v21l7-8 1-10z"),
  archers: courtMark("M2 25Q3 3 18 7L27 3l-2 9-2-3-14 15 4 3-11 3 2-10 3 2 13-14Q8 7 2 25M27 6q7 22-20 23Q28 24 27 6"),
  scouts: courtMark("M3 20l5-6 2-7 8-2 3-4 1 6q10 6 6 22H9l8-12-10 7zM12 11l4 1v-3z"),
} satisfies Record<StoreKind | "fragments", string>;

const keeps = [
  courtMark("M3 25 16 4l13 21H19l-3-10-3 10z"),
  courtMark("M3 13 16 3l13 10zM6 16h20v10h-7v-7h-6v7H6z"),
  courtMark("M4 8h5v5h4V8h6v5h4V8h5v9l-3 2v8h-6v-6a3 3 0 0 0-6 0v6H7v-8l-3-2z"),
  courtMark("M3 14l4-7 4 7v3h2V8l3-6 4 6v9h2v-3l4-7 3 7-2 12h-8v-6h-6v6H5z"),
] as const satisfies Record<RealmLevels, string>;

const emblems = {
  "pack-load": courtMark("M10 8V5q0-3 3-3h6q3 0 3 3v3h5l3 9h-11v-3h-6v3H2l3-9zm3 0h6V5h-6zM3 19h10v3h6v-3h10v10H3z"),
  architecture: courtMark("M1 11l15-10 15 10zM4 13h5v12H4zm10 0h4v12h-4zm9 0h5v12h-5zM2 27h28v3H2z"),
  "troop-capacity": courtMark("M2 5h5v5h5V5h8v5h5V5h5v11l-3 3v10h-8v-7a3 3 0 0 0-6 0v7H5V19l-3-3z"),
  "item-stamina-refill": courtMark(
    "M10 1h12v4H10zM12 7h8v3a11 11 0 1 1-8 0zM16 12l-6 10h5l-1 7 9-12h-6l3-5z",
    VEIL_GOLD,
  ),
  "item-oath-reroll": courtMark(
    "M12 0l9 5-9 5V7Q2 12 7 23Q-4 12 12 3zM20 32l-9-5 9-5v3q10-5 5-16 11 11-5 20zM16 9l6 6-6 8-6-8z",
    STOCK_HEX.fragments,
  ),
  "item-fill-relics": courtMark(
    "M16 0l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM3 8h4l4 4H5v5h22v-5h-6l4-4h4l2 4v5h-2v13H3V17H1v-5zM3 18h26v2H3zM12 20h8v5h-8z",
    HUD_SHEET.good,
  ),
  strength: courtMark("M30 2l-2 8-12 12 4 4-3 3-5-5-6 6-4-4 6-6-5-5 3-3 4 4L22 4z"),
  stamina: courtMark("M15 2h13L18 13h10L7 31l6-12H3z"),
  shrine: courtMark(
    "M4 23V13a12 12 0 0 1 24 0v10h-4V13a8 8 0 0 0-16 0v10zM16 7l4 5-4 6-4-6zM10 20h12v5H10zM2 27h28v3H2z",
  ),
  well: courtMark(
    "M2 4h3V2h4v2h14V2h4v2h3v4h-3v10h-4V8h-6v4h3l-1 6h-6l-1-6h3V8H9v10H5V8H2zM2 20h28v4H2zM4 26h11v4H4zM17 26h11v4H17z",
  ),
  fields: STOCK_MARKS.wheat,
  tools: STOCK_MARKS.labor,
  "map-army": courtMark("M4 20V13a12 11 0 0 1 24 0v7l-8 7 2-10 5-4-9 2-2 14-2-14-9-2 5 4 2 10z"),
  "map-village": courtMark("M2 16l8-8 4 4 6-8 10 12h-3v9h-5v-6h-4v6H6v-9z"),
  "hyperstructure-sign": courtMark("M5 18Q-2 27 14 22T27 8Q39 18 17 26T5 18M16 5a7 7 0 1 0 .01 0"),
  spire: courtMark("M16 1l7 14-4 9 10-6-4 7-9 5-9-5-4-7 10 6-4-9z"),
  portal: courtMark("M16 2a12 14 0 1 0 .01 0M16 7a7 9 0 1 0 .01 0M16 10l3 6-3 6-3-6z"),
  donkey: courtMark(
    "M3 30Q3 18 10 12Q3 9 2 1Q10 1 14 10L16 10Q14 4 19 0Q24 4 21 11L24 15L31 23L29 29L24 30L15 24L13 30ZM17 14L18 18L22 17L21 14ZM25 23V26H28V23Z",
  ),
  fragment: STOCK_MARKS.fragments,
  pickaxe: courtMark("M6 6Q24 3 29 24l-10-9L8 28l-5-5 12-12z"),
  flame: courtMark("M13 29Q0 22 8 11l2 6Q17 10 13 1q10 5 9 14l4-5q7 13-7 19l-3-12z"),
  mine: courtMark("M2 23l8-16 5 5 5-9 10 20H21v-4a5 5 0 0 0-10 0v4z"),
  rift: courtMark("M5 10 18 2l-7 15h5L9 28l-6-8zm19-5 5 8-2 10-13 7 8-16h-5z"),
  bank: courtMark("M2 11l14-8 14 8zm4 3h4v9H6zm8 0h4v9h-4zm8 0h4v9h-4zM5 25h22v3H5z"),
  ruin: courtMark("M5 24V10l7-4v18zm10 0V13l4-3v14zm7 0V8l5 4v12zM4 26h24v3H4z"),
  camp: courtMark("M10 5l4-2 2 4 2-4 4 2-4 6 12 14H19l-3-9-3 9H2l12-14z"),

  beasts: courtMark("M3 6l9 5h8l9-5-3 15-10 8L6 21zm4 7 6 6v-4zm18 0-6 2v4z"),
  "beast-troll": courtMark("M2 9l8 1 6-6 6 6 8-1-5 8v7l-9 4-9-4v-7zm6 4 5 5v-4zm16 0-5 1v4zM11 23h10l-5-3z"),
  "beast-wyvern": courtMark("M2 7l12 5 5-9 9 6-7 1-2 5 11-5-4 13-6-4-5 10-4-11-7 4z"),
  "beast-hydra": courtMark("M3 10l8-4-2 8-3-1 8 8V11l-3-3 5-6 5 6-3 3v10l8-8-3 1-2-8 8 4-2 10-11 10L5 20z"),
  "beast-wraith": courtMark("M4 26Q3 7 16 2q13 5 12 24l-7-4-5 8-5-8zM9 12l7 10 7-10z"),
  "beast-cyclops": courtMark("M4 19V9l9-4 3-4 3 4 9 4v10l-12 10zM6 14q10 10 20 0-10-11-20 0M16 11a3 3 0 1 0 .01 0"),
  "beast-ammit": courtMark("M3 15l11-3 4-7 3 4 7-2-2 15-9 6-3-5-9-3 13-2-14 1zm13-3 3 4 3-4z"),
  "beast-basilisk": courtMark("M6 11l3-8 5 5 7-5-1 5 8 7-12 1q-9 4 9 4-9 15-19 3l10 2Q2 19 13 13z"),
  "beast-dark-fey": courtMark("M2 6l11 6 3-8 3 8 11-6-3 11-7 1 7 4-6 5-5-7-5 7-6-5 7-4-7-1z"),
  "beast-balrog": courtMark("M4 4l8 8 4-11 4 11 8-8-2 16-10 10L6 20zm4 10 6 7v-5zm16 0-6 2v5z"),
  "beast-colossus": courtMark("M4 11l12-9 12 9-5 15-7 3-7-3zm4 1 3 5h10l3-5z"),
  "beast-warlock": courtMark("M2 18l6-5 4-9 12-1-6 5 5 6 7 4zm6 3h16l-8 9z"),
  "beast-banshee": courtMark("M2 21Q4 4 16 3q12 1 14 18l-7-4-7 13-7-13zm6-11 6 6v-5zm16 0-6 1v5zm-8 6-3 6h6z"),
  "beast-golem": courtMark("M3 20V10l8-6h10l8 6v10l-6 6H9zm4-9 4 6h3v-4zm18 0-7 2v4h3zM11 23h10l-5-3z"),
  "beast-kappa": courtMark("M3 9l7-5 6 4 6-4 7 5-4 13-9 6-9-6zm4 3 5 5v-5zm18 0h-5v5zm-9 4-6 5h12z"),
  "beast-tarrasque": courtMark("M2 18l5-9 4 3 5-10 4 9 6-4 4 13-9-4-2 11-5 2-3-13z"),
  "beast-lich": courtMark("M5 6l7 4 4-9 4 9 7-4v14l-6 2-1 6h-8l-1-6-6-2zm3 7v5h6v-3zm16 0-6 2v3h6z"),
  "beast-ettin": courtMark("M2 11l6-6 6 4v10l-7 2zm16-2 6-4 6 6-5 10-7-2zM7 24l9-3 9 3-9 5z"),
  "beast-kitsune": courtMark("M4 5l9 7h6l9-7-3 12 4 1-13 11-13-11 4-1zm4 9 6 8v-6zm16 0-6 2v6z"),
  "beast-minotaur": courtMark("M3 5q0 11 9 5h8q9 6 9-5 3 12-7 13l-2 10h-8l-2-10Q0 17 3 5M13 22h6v3h-6z"),
} satisfies Partial<Record<IconMeaning, string>> & Record<Extract<IconMeaning, `beast-${string}`>, string>;

const byMeaning = new Map<string, string>(Object.entries(emblems));
for (const kind of STORE_KINDS) byMeaning.set(FRONTIER_STORES[kind].icon, STOCK_MARKS[kind]);
for (const family of Object.values(homes)) {
  for (const [level, name] of Object.entries(family)) {
    const key = family === homes.realm ? `map-${name}` : name;
    byMeaning.set(key, keeps[Number(level)]);
  }
}

export const compactMarkUrl = (name: IconMeaning): string => byMeaning.get(name) ?? iconUrl(name);
