import type { RealmLevels } from "@bibliothecadao/types";
import { courtMark } from "@/three/ui/ui-kit";
import homes from "@/ui/design-system/home-icons.json";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
const emblems = {
  portal: courtMark("M16 2a12 14 0 1 0 .01 0M16 7a7 9 0 1 0 .01 0M16 10l3 6-3 6-3-6z"),
  rift: courtMark("M5 10 18 2l-7 15h5L9 28l-6-8zm19-5 5 8-2 10-13 7 8-16h-5z"),
  bank: courtMark("M2 11l14-8 14 8zm4 3h4v9H6zm8 0h4v9h-4zm8 0h4v9h-4zM5 25h22v3H5z"),
  ruin: courtMark("M5 24V10l7-4v18zm10 0V13l4-3v14zm7 0V8l5 4v12zM4 26h24v3H4z"),
  camp: courtMark("M10 5l4-2 2 4 2-4 4 2-4 6 12 14H19l-3-9-3 9H2l12-14z"),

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
for (const family of Object.values(homes)) {
  for (const [level, name] of Object.entries(family)) {
    if (family !== homes.realm) byMeaning.set(name, courtIcon(`map-realm-${Number(level) as RealmLevels}`));
  }
}

export const compactMarkUrl = (name: IconMeaning): string => byMeaning.get(name) ?? courtIcon(name);
