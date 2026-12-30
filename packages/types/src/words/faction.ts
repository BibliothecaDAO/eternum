import { message, onLanguageChange, otherForms } from "./language";
import type { PluralForms } from "./count";
function makeFaction() {
  const FACTION = {
    one: message("faction.FACTION.one"),
    ...otherForms("faction.FACTION.other"),
  } as const satisfies PluralForms;
  return FACTION;
}
export let FACTION = makeFaction();
onLanguageChange(() => {
  FACTION = makeFaction();
});
