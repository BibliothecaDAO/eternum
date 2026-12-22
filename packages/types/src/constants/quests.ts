import {
  nativeQuestConstants as quest,
  nativeBaneConstants as bane,
} from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { PluralForms } from "../words/count";
import { sharedWords } from "../words/table";

type QuestWords = { readonly name: string; readonly verb: string; readonly unit: PluralForms };
const QUEST: Readonly<Record<number, QuestWords>> = sharedWords.quests;
const BANE: Readonly<Record<number, string>> = sharedWords.baneNames;

export const dailyQuests = [
  { id: quest.DEPLOY, ...QUEST[quest.DEPLOY] },
  { id: quest.MAP, ...QUEST[quest.MAP] },
  { id: quest.HUNT, ...QUEST[quest.HUNT] },
  { id: quest.UPGRADE, ...QUEST[quest.UPGRADE] },
] as const;

export const baneQuests = [
  { id: quest.STAND, ...QUEST[quest.STAND] },
  { id: quest.LIGHTS, ...QUEST[quest.LIGHTS] },
  { id: quest.CULL, ...QUEST[quest.CULL] },
] as const;

export const questCatalog = [...dailyQuests, ...baneQuests] as const;
export type QuestLine = Pick<(typeof questCatalog)[number], "verb" | "unit">;
export type QuestUnit = QuestLine["unit"];
export type QuestId = (typeof questCatalog)[number]["id"];
export type BaneId = (typeof worldBanes)[number]["id"];

export const worldBanes = [
  { id: bane.BLOOD_MOON, name: BANE[bane.BLOOD_MOON], quest: bane.BLOOD_MOON_QUEST },
  { id: bane.MIST_TIDE, name: BANE[bane.MIST_TIDE], quest: bane.MIST_TIDE_QUEST },
  { id: bane.ASH_FALL, name: BANE[bane.ASH_FALL], quest: bane.ASH_FALL_QUEST },
] as const;
