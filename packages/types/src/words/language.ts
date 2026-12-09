export type Language = "en";
export const LANGUAGE: Language = "en";

const LOCALES: Record<Language, { numbers: string; dates: string }> = {
  en: { numbers: "en-US", dates: "en-GB" },
};
export const NUMBER_LOCALE = LOCALES[LANGUAGE].numbers;
export const DATE_LOCALE = LOCALES[LANGUAGE].dates;
