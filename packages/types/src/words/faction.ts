import type { PluralForms } from "./count";

export const FACTION = { one: "Faction", other: "Factions" } as const satisfies PluralForms;
