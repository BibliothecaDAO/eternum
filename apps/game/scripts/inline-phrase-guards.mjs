import { findShownText, NOT_PLAYER_FILES } from "../../../scripts/words/player-text.mjs";

export const INLINE_PHRASE_RULE = "phrases/no-inline";

const WORDS_TABLE = "apps/game/src/ui/design-system/kit/words.ts";
const GENERATED = /\/generated\/|\.gen\.tsx?$/;
const WORD = /\p{L}{2,}/u;

const isPlayerFile = (filename) => {
  const path = filename.replace(/\\/g, "/");
  return !path.endsWith(WORDS_TABLE) && !GENERATED.test(path) && !NOT_PLAYER_FILES.test(path);
};

const noInlinePhrase = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      inline:
        "A player phrase is read from the words table (kit/words.ts, or @bibliothecadao/types' words), never typed " +
        "in a component: one source per phrase, and a language is then a translation of that table.",
    },
  },
  create: (context) => ({
    Program() {
      if (!isPlayerFile(context.filename ?? "")) return;
      for (const { text, line, column } of findShownText(context.sourceCode.text, context.filename)) {
        if (WORD.test(text)) context.report({ loc: { line, column }, messageId: "inline" });
      }
    },
  }),
};

export const inlinePhraseGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    plugins: { phrases: { rules: { "no-inline": noInlinePhrase } } },
    rules: { [INLINE_PHRASE_RULE]: "error" },
  },
];
