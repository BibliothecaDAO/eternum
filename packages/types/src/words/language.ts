export type Language = "en";
export const LANGUAGE: Language = "en";

const LOCALES: Record<Language, { numbers: string; dates: string }> = {
  en: { numbers: "en-US", dates: "en-GB" },
};
export const NUMBER_LOCALE = LOCALES[LANGUAGE].numbers;
export const DATE_LOCALE = LOCALES[LANGUAGE].dates;

export type Translation<T> = T extends string
  ? string
  : T extends number | boolean | bigint | null | undefined
    ? T
    : T extends (...args: never[]) => unknown
      ? T
      : { [K in keyof T]: Translation<T[K]> };
