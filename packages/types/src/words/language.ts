import english from "./locales/en.json";

export const LANGUAGE_NAMES = {
  en: "English",
  "zh-Hans": "简体中文",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  "pt-BR": "Português",
  fr: "Français",
  de: "Deutsch",
  ru: "Русский",
  tr: "Türkçe",
  vi: "Tiếng Việt",
  id: "Bahasa Indonesia",
} as const;

export type Language = keyof typeof LANGUAGE_NAMES;
export const languages = Object.keys(LANGUAGE_NAMES) as Language[];

export function preferredLanguage(preferences: readonly string[]): Language {
  for (const preference of preferences) {
    const base = preference.toLowerCase().split("-")[0];
    const supported = languages.find((code) => code.split("-")[0] === base);
    if (supported) return supported;
  }
  return "en";
}

export let LANGUAGE: Language = "en";
export let NUMBER_LOCALE = "en-US";
export let DATE_LOCALE = "en-GB";
let catalog: Record<string, string> = english;
const listeners = new Set<() => void>();

export function onLanguageChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLanguage(language: Language, translations: Record<string, string>) {
  LANGUAGE = language;
  NUMBER_LOCALE = language === "en" ? "en-US" : language;
  DATE_LOCALE = language === "en" ? "en-GB" : language;
  catalog = translations;
  for (const listener of listeners) listener();
}

type ParametersByName = Record<string, unknown>;

function renderPhrase(key: string, values?: ParametersByName): string {
  const phrase = catalog[key];
  if (phrase === undefined) throw new Error(`Missing ${LANGUAGE} phrase ${key}`);
  if (!values) return phrase;
  return phrase.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!Object.hasOwn(values, name)) throw new Error(`Missing ${name} in ${key}`);
    const value = values[name];
    return typeof value === "number" || typeof value === "bigint" ? value.toLocaleString(NUMBER_LOCALE) : String(value);
  });
}

export const originalMessage = (key: keyof typeof english): string => english[key];

export const message = (key: keyof typeof english, values?: ParametersByName): string => renderPhrase(key, values);

export function otherForms(key: Extract<keyof typeof english, `${string}.other`>, values?: ParametersByName) {
  const other = message(key, values);
  if (LANGUAGE !== "ru") return { other };
  const prefix = key.slice(0, -5);
  return { other, few: renderPhrase(prefix + "few", values), many: renderPhrase(prefix + "many", values) };
}

export type Translation<T> = T extends string
  ? string
  : T extends number | boolean | bigint | null | undefined
    ? T
    : T extends (...args: never[]) => unknown
      ? T
      : { [K in keyof T]: Translation<T[K]> };
