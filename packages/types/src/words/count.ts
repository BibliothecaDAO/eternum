import { NUMBER_LOCALE } from "./language";

const exact = new Intl.NumberFormat(NUMBER_LOCALE, { maximumFractionDigits: 0 });
const CARDINAL = new Intl.PluralRules(NUMBER_LOCALE);

/**
 * A count with its noun, exact, the noun in its right number: "1 slot", "0 slots", "3 armies". The plural is the
 * noun plus "s" unless given ("army", "armies"). A noun can carry its verb, so the sentence agrees too: formatCount(n,
 * "slot is", "slots are") reads "1 slot is", "2 slots are". The one plural rule: no caller picks a noun's number.
 */
export const formatCount = (count: number, singular: string, plural = `${singular}s`): string =>
  `${exact.format(count)} ${nounFor(count, singular, plural)}`;

export const nounFor = (count: number, singular: string, plural = `${singular}s`): string =>
  CARDINAL.select(count) === "one" ? singular : plural;
