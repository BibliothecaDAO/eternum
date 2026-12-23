import { findShownText } from "../../../scripts/words/player-text.mjs";
import { copiesAPhrase, readPlayerPhrases } from "./word-copy-guards.mjs";

export const LAB_COPY_RULE = "lab/no-copied-phrase";

const SHORTEST_PHRASE = 3;
const SHORTEST_TEMPLATE = 12;
const PHRASES = readPlayerPhrases(undefined, SHORTEST_PHRASE).whole;
const LONG_PHRASES = readPlayerPhrases(undefined, SHORTEST_TEMPLATE);

const isGameLabel = (text) => PHRASES.has(text) || copiesAPhrase(LONG_PHRASES, text);

const message =
  "A lab shows what ships: a label the game also shows is read from the words table (kit/words.ts, or @bibliothecadao/types' words), never typed again in the lab.";

const noCopiedPhrase = {
  create: (context) => ({
    Program() {
      for (const shown of findShownText(context.sourceCode.text, context.filename)) {
        if (isGameLabel(shown.text.trim()))
          context.report({ loc: { line: shown.line, column: shown.column }, message });
      }
    },
  }),
};

export const labCopyGuardConfigs = [
  {
    files: ["apps/game/src/{lab,shell/lab,ui/features/debug}/**/*.{ts,tsx}", "apps/game/src/**/*fixture*.{ts,tsx}"],
    ignores: ["apps/game/src/**/*.test.{ts,tsx}"],
    plugins: { lab: { rules: { "no-copied-phrase": noCopiedPhrase } } },
    rules: { [LAB_COPY_RULE]: "error" },
  },
];
