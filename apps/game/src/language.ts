import { FONTS, languageFace } from "./tokens";
import { LANGUAGE, onLanguageChange, preferredLanguage, setLanguage, type Language } from "@bibliothecadao/types";
import { useState, useSyncExternalStore } from "react";

const storageKey = "eternum-language";
const catalogs = import.meta.glob<Record<string, string>>("../../../packages/types/src/words/locales/*.json", {
  import: "default",
});
let requested: Language;

export const useLanguage = () => useSyncExternalStore(onLanguageChange, () => LANGUAGE);

export function openLanguage() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    saved = null;
  }
  return applyLanguage(preferredLanguage([...(saved ? [saved] : []), ...navigator.languages]));
}

export function useLanguageChoice() {
  const [choice, setChoice] = useState<{ code: Language; status: "loading" | "failed" }>();
  const choose = async (code: Language) => {
    setChoice({ code, status: "loading" });
    try {
      await chooseLanguage(code);
      setChoice(undefined);
    } catch (error) {
      console.error("language_load_failed", error);
      setChoice({ code, status: "failed" });
    }
  };
  return { choice, choose };
}

export async function chooseLanguage(language: Language) {
  if (!(await applyLanguage(language))) return;
  try {
    localStorage.setItem(storageKey, language);
  } catch (error) {
    console.error("language_preference_failed", error);
  }
}

async function applyLanguage(language: Language) {
  requested = language;
  if (language === LANGUAGE) return true;
  const load = catalogs[`../../../packages/types/src/words/locales/${language}.json`];
  if (!load) throw new Error(`Missing language ${language}`);
  const phrases = await load();
  if (requested !== language) return false;
  document.documentElement.lang = language;
  for (const [role, face] of Object.entries(FONTS))
    document.documentElement.style.setProperty("--font-" + role, languageFace(language, face));
  setLanguage(language, phrases);
  return true;
}
