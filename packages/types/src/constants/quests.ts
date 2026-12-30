import { onLanguageChange } from "../words/language";
import { nativeQuestConstants as quest } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { PluralForms } from "../words/count";
import { sharedWords } from "../words/table";

type QuestWords = { readonly name: string; readonly verb: string; readonly unit: PluralForms };
type QuestKind = (typeof quest)["DEPLOY" | "MAP" | "HUNT" | "UPGRADE"];
function questLines() {
  const QUEST: Readonly<Record<QuestKind, QuestWords>> = sharedWords.quests;

  return [
    { id: quest.DEPLOY, ...QUEST[quest.DEPLOY] },
    { id: quest.MAP, ...QUEST[quest.MAP] },
    { id: quest.HUNT, ...QUEST[quest.HUNT] },
    { id: quest.UPGRADE, ...QUEST[quest.UPGRADE] },
  ] as const;
}
export let dailyQuests = questLines();
onLanguageChange(() => {
  dailyQuests = questLines();
});

export type QuestLine = Pick<(typeof dailyQuests)[number], "verb" | "unit">;
export type QuestUnit = QuestLine["unit"];
export type QuestId = (typeof dailyQuests)[number]["id"];
