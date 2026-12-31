import { NUMBER_LOCALE } from "./language";
import { sharedWords } from "./table";

export type PluralForms = Readonly<Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }>;

const perLocale = <T>(make: (locale: string) => T) => {
  const made = new Map<string, T>();
  return (locale: string): T => made.get(locale) ?? made.set(locale, make(locale)).get(locale)!;
};
const exactIn = perLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }));
const cardinalIn = perLocale((locale) => new Intl.PluralRules(locale));
export const joinWords = (words: readonly string[]): string => words.join(sharedWords.wordGap);

export const formatCount = (count: number, forms: PluralForms, locale = NUMBER_LOCALE): string =>
  joinWords([exactIn(locale).format(count), nounFor(count, forms, locale)]);

export const nounFor = (count: number, forms: PluralForms, locale = NUMBER_LOCALE): string =>
  forms[locale === "tr" ? "one" : cardinalIn(locale).select(count)] ?? forms.other;
