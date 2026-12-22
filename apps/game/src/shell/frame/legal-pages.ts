import { words } from "@/ui/design-system/kit/words";

export const LEGAL_PAGES = [
  { word: words.footer.terms, to: "/terms" },
  { word: words.footer.privacy, to: "/privacy" },
  { word: words.footer.credits, to: "/credits" },
] as const;
