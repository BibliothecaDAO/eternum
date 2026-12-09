import { NUMBER_LOCALE } from "./language";

export type PluralForms = Readonly<Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }>;

const perLocale = <T>(make: (locale: string) => T) => {
  const made = new Map<string, T>();
  return (locale: string): T => made.get(locale) ?? made.set(locale, make(locale)).get(locale)!;
};
const exactIn = perLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }));
const cardinalIn = perLocale((locale) => new Intl.PluralRules(locale));

export const formatCount = (count: number, forms: PluralForms, locale = NUMBER_LOCALE): string =>
  `${exactIn(locale).format(count)} ${nounFor(count, forms, locale)}`;

export const nounFor = (count: number, forms: PluralForms, locale = NUMBER_LOCALE): string =>
  forms[cardinalIn(locale).select(count)] ?? forms.other;
