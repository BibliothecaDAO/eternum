// The lint guards: the rules CI holds the client and its packages to, each closing a class of bug a review found.
// The repo's full ESLint config is not run in CI, so a rule that must hold lives here.
//   node scripts/lint-guards.mjs      fails, naming each hit (CI: pnpm --dir apps/game lint:guards)
//   node scripts/lint-guards.mjs --write-catalog-baseline   records the catalog copies standing, once some are removed
import { ESLint } from "eslint";
import globals from "globals";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import { contractRefusals } from "../../../packages/provider/scripts/contract-refusals.mjs";
import { CATALOG_RULE, catalogGuardConfigs, planCatalogBaseline } from "./catalog-guards.mjs";
import { actWaitGuardConfigs } from "./act-wait-guards.mjs";
import { CLASS_SELECTOR_RULE, classSelectorGuardConfigs } from "./class-selector-guards.mjs";
import { kitUses, loneElements, SINGLE_USES, stillLone } from "./interface-kit-uses.mjs";
import { SCREEN_PLACE_RULE, screenPlaceGuardConfigs } from "./screen-place-guards.mjs";
import { NATIVE_REVISION_RULE, nativeRevisionGuardConfigs } from "./native-revision-guards.mjs";
import { LAB_COPY_RULE, labCopyGuardConfigs } from "./lab-copy-guards.mjs";
import { findPythonFixedWaits, fixedWaitGuardConfigs, WATCH_WINDOW_RULE } from "./fixed-wait-guards.mjs";
import { SOURCE_SCAN_RULE, sourceRuleGuardConfigs, UNSWEPT_NOISE_RULE } from "./source-rule-guards.mjs";
import { findUnownedKitSheetClasses } from "./kit-sheet-guards.mjs";
import { modelUrlGuardConfigs } from "./model-url-guards.mjs";
import { nameGuardConfigs } from "./name-guards.mjs";
import { precisionGuardConfigs } from "./precision-guards.mjs";
import { COURT_ICON_RULE, courtIconGuard } from "./court-icon-guards.mjs";
import { addressGuardConfigs } from "./address-guards.mjs";
import { noBackGuardConfigs } from "./no-back-guards.mjs";
import { findBannedInDocs, PLAIN_WORDS_RULE, plainWordsGuardConfigs } from "./plain-words-guards.mjs";
import { threeDebugGuardConfigs } from "./three-debug-guards.mjs";
import { RENDERER_INTERFACE_RULE, rendererInterfaceGuardConfigs } from "./renderer-interface-guards.mjs";
import { WEB_ELEMENT_RULE, webElementGuardConfigs } from "./web-element-guards.mjs";
import { webSocketGuardConfigs } from "./web-socket-guards.mjs";
import { lateImportGuardConfigs } from "./late-import-guards.mjs";
import { childProcessGuardConfigs } from "./child-process-guards.mjs";
import { hashGuardConfigs } from "./hash-guards.mjs";
import { unknownStateGuardConfigs } from "./unknown-state-guards.mjs";
import {
  EVERY_TEST,
  UNNAMED_THROW_RULE,
  VACUOUS_CHECK_RULE,
  vacuousCheckGuardConfigs,
  WEAK_ONLY_RULE,
} from "./vacuous-check-guards.mjs";
import { INTERFACE_KIT_RULE, interfaceKitGuardConfigs } from "./interface-kit-guards.mjs";
import { importBoundaryGuardConfigs } from "./import-boundary-guards.mjs";
import { INLINE_PHRASE_RULE, inlinePhraseGuardConfigs } from "./inline-phrase-guards.mjs";
import { SHORT_WORD_COPY_RULE, wordCopyGuardConfigs } from "./word-copy-guards.mjs";
import { TEST_DOUBLE_FILES, TEST_DOUBLE_RULE, testDoubleGuardConfigs } from "./test-double-guards.mjs";
import { MODULE_RESET_RULE, moduleResetGuardConfigs } from "./module-reset-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SOURCES = ["apps/game/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"];
const SCRIPTS = ["apps/game/scripts/**/*.{js,mjs}"];

// agent-browser runs at the one version lib/agent-browser.mjs pins. A script that names the package itself (`npx -y
// agent-browser`) fetches the newest on every run: 0.42.0 turned the terrain gallery's captures blank overnight.
const UNPINNED_AGENT_BROWSER = [
  {
    selector:
      ":matches(Literal[value=/^agent-browser(@|$)/], Literal[value=/npx( -y)? agent-browser/], TemplateElement[value.raw=/npx( -y)? agent-browser/])",
    message:
      "agent-browser runs from the package the lockfile pins, never npx: spawn it with spawnAgentBrowser (lib/agent-browser.mjs).",
  },
];

// An entity id is its home's namespace times 2^32 plus a serial; a bitwise operator or Math.imul keeps only the low 32
// bits, so every home's Nth army hashed alike (one name for every player's second army). foldEntityId keeps both.
const ID = "/(^id|Id|ID)$/";
const ID_OPERAND = `:matches(Identifier[name=${ID}], MemberExpression[property.name=${ID}])`;
const NO_BITWISE_ID = [
  {
    selector: `BinaryExpression[operator=/^(\\^|\\||&|<<|>>|>>>)$/] > ${ID_OPERAND}`,
    message: "A bitwise operator drops an entity id's home (its high 32 bits): hash foldEntityId(id) instead.",
  },
  {
    selector: `CallExpression[callee.object.name='Math'][callee.property.name='imul'] > ${ID_OPERAND}`,
    message: "Math.imul drops an entity id's home (its high 32 bits): hash foldEntityId(id) instead.",
  },
];

// A HUD colour is a role (tokens.ts HUD_COLOR_CLASSES): it takes no opacity, so `bg-hud-muted/40` makes no class at all
// and the part it paints shows the track under it (a fight's lost troops drew black, not grey). The slash is written
// \x2F so the selector's regex holds no slash of its own.
const HUD_ROLE_OPACITY = [
  {
    selector:
      ":matches(Literal[value=/-hud-[a-z0-9-]+\\x2F[0-9]/], TemplateElement[value.raw=/-hud-[a-z0-9-]+\\x2F[0-9]/])",
    message: "A HUD colour role takes no opacity: the class is never made. Use the role whole, or another role.",
  },
];

// A render subscribed to the confirmed head runs again at every block, about once a second: the Frontier Feed redrew its
// 350 stories that way on a still map, a long frame each time on a laptop. Follow the head in the store
// (useConnectionStore.subscribe in an effect), or select only what the render shows from it.
const NO_HEAD_RENDER = [
  {
    selector:
      "CallExpression[callee.name='useConnectionStore'] > ArrowFunctionExpression > MemberExpression.body[property.name='lastConfirmedBlock']",
    message:
      "A render subscribed to the confirmed head runs at every block: follow it with useConnectionStore.subscribe, or select what the render shows.",
  },
];

// A gain is written by formatGain: one written by hand as "+" before an amount read "+<1 Labor" for a find under a unit,
// which players took for nothing found (feedback, 25 October). Flags a template, a sum or JSX text joining "+" to an
// amount writer.
const AMOUNT_WRITER = "/^format(Amount|Charge)$/";
const HAND_WRITTEN_GAIN = [
  {
    selector: `TemplateLiteral:has(> TemplateElement[value.raw=/\\+$/]):has(> CallExpression[callee.name=${AMOUNT_WRITER}])`,
    message:
      'A gain is formatGain(amount) (a find: findGain), never "+" before an amount, which reads "+<1" under a unit.',
  },
  {
    selector: `BinaryExpression[operator='+'][left.value='+'] > CallExpression.right[callee.name=${AMOUNT_WRITER}]`,
    message:
      'A gain is formatGain(amount) (a find: findGain), never "+" before an amount, which reads "+<1" under a unit.',
  },
  {
    selector: `JSXElement:has(> JSXText[value=/\\+$/]):has(> JSXExpressionContainer > CallExpression[callee.name=${AMOUNT_WRITER}])`,
    message:
      'A gain is formatGain(amount) (a find: findGain), never "+" before an amount, which reads "+<1" under a unit.',
  },
];

// A chip or a pill writes its number short (owner, 26 October: "+1,000" was "horrible on desktop, just put 1k"): an
// amount, a charge or an exact count written into one runs a thousand out in full and pushes past its card.
const SHORT_IN_CHIPS = [
  {
    selector:
      "JSXElement[openingElement.name.name=/^Hud(Chip|Pill)$/] JSXExpressionContainer:not(JSXAttribute > JSXExpressionContainer) CallExpression[callee.name=/^format(Amount|Charge|Exact|Gain)$/]",
    message:
      "A chip or pill writes its number with formatShort (signed: true for a gain) or formatShortChange for a before → after.",
  },
];

// Every stamina bar is HudStamina, cut into a segment per explore (owner, 26 October: "split the bar in 20 stamina ?
// like on mobile ?"). The desktop army card, the map plates and the guard bars each drew a plain meter of their own.
const STAMINA_IS_SEGMENTED = [
  {
    selector:
      "JSXOpeningElement[name.name='HudMeter'] > JSXAttribute[name.name='label'] :matches(Literal[value=/stamina/i], Identifier[name='STAMINA'], TemplateElement[value.raw=/stamina/i])",
    message: "A stamina bar is HudStamina (a segment per explore), never a plain HudMeter.",
  },
];

const WONDER_LOOK_IS_THE_SKIN = [
  {
    selector: "MemberExpression[property.name='has_wonder'][object.property.name='metadata']",
    message:
      "A realm is drawn by realmShowsWonder (its owner may equip another skin) and its holdings and costs read holdsWonder: never metadata.has_wonder.",
  },
];

// A chosen card, tile, token or option wears the kit's ring (`ui-pick` in hud-sheet.css), drawn inside its own box. A
// ring or outline of its own spilled past its column: the Research panel's chosen Well stood wider than the Shrine and
// Ethereal I above and below it (owner, 31 October). A focus ring keeps its state prefix (`focus-visible:ring-2`).
const CHOSEN_IS_THE_KIT_PICK = [
  {
    selector:
      ":matches(Literal[value=/(^|\\s)(ring|outline|outline-offset)-[0-9]/], TemplateElement[value.raw=/(^|\\s)(ring|outline|outline-offset)-[0-9]/])",
    message:
      "A chosen thing wears the kit's ring: give it `ui-pick` and aria-pressed (or data-selected), not a ring or outline of its own.",
  },
];

// An element that says it is chosen (aria-pressed, aria-selected, data-selected) is drawn chosen by the kit: `ui-pick`, or
// one of the kit's own chosen forms (`ui-row`, `ui-tab`…), written on the element itself. A border or fill of its own
// left four pickers on their own looks after the kit's one was made (review, 31 October: a guard slot, a resource card,
// a transfer slot's Balance, a phone's action tile).
const KIT_SHEET = resolve(REPO, "apps/game/src/ui/design-system/kit/hud-sheet.css");
const KIT_CHOSEN_CLASSES = [
  ...new Set(
    [
      ...readFileSync(KIT_SHEET, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .matchAll(
          /\.(ui-[a-z0-9_-]+)(?:\[[^\]]*\])*(?:\[(?:aria-pressed|aria-selected)="true"\]|\[data-selected\]|:is\([^)]*(?:aria-pressed="true"|aria-selected="true"|data-selected)[^)]*\))/g,
        ),
    ].map((match) => match[1]),
  ),
];
const KIT_CLASS = `/(^|\\s)(${KIT_CHOSEN_CLASSES.join("|")})(\\s|$)/`;
const CHOSEN_STATE_IS_THE_KIT = [
  {
    selector: `JSXOpeningElement[name.name=/^[a-z]/]:has(JSXAttribute[name.name=/^(aria-pressed|aria-selected|data-selected)$/]):not(:has(JSXAttribute[name.name='className'] :matches(Literal[value=${KIT_CLASS}], TemplateElement[value.raw=${KIT_CLASS}])))`,
    message: `An element that says it is chosen wears the kit's chosen look: put a kit chosen class (${KIT_CHOSEN_CLASSES.map((name) => `\`${name}\``).join(", ")}) in its className, not a border or fill of its own.`,
  },
];

// The same omission when the element declares no state at all: a class chosen by a condition that sets both a border
// colour and a fill is a chosen look of its own (a guard slot's "border-hud-line-strong bg-hud-chosen", a resource
// card's, a transfer slot's "border-hud-line-strong bg-hud-hover"). A dashed border is a drop zone, not a choice.
const CHOSEN_LOOK =
  "/^(?!.*border-dashed).*((^|\\s)border-hud-(line-strong|accent|chosen)\\b.*(^|\\s)bg-hud-(chosen|hover)\\b|(^|\\s)bg-hud-(chosen|hover)\\b.*(^|\\s)border-hud-(line-strong|accent|chosen)\\b)/";
const CHOSEN_LOOK_IS_THE_KIT = [
  {
    selector: `:matches(LogicalExpression[operator='&&'] > Literal.right, ConditionalExpression > Literal.consequent, ConditionalExpression > Literal.alternate)[value=${CHOSEN_LOOK}]`,
    message:
      "A border and a fill chosen by a condition is a chosen look of its own: give the element `ui-pick` and say it is chosen (aria-pressed or data-selected).",
  },
];

// A price a surface shows is HudPrice: each price's painting and its amount. The Build sheet's foot read its price as
// words through HudCost while Deploy's and the Castle's showed paintings: one fact, two forms in the same slot (audit,
// 25 November). HudCost's words stay the map's order line under the pointer, outside the features.
const PRICE_IS_HUD_PRICE = [
  {
    selector: "JSXOpeningElement[name.name='HudCost']",
    message:
      "A surface shows a price with HudPrice (its painting and amount); HudCost's words are the map's order line.",
  },
];

// A function or an object written into text prints its source or "[object Object]": each resource chip's buttons read
// "Transfer (id) => {…}" where a words function was written in place of the word it returns. Typed, so client only.
const TEXT_VALUES = {
  "@typescript-eslint/restrict-template-expressions": [
    "error",
    { allowAny: true, allowBoolean: true, allowNever: true, allowNullish: true, allowNumber: true },
  ],
  "@typescript-eslint/restrict-plus-operands": "error",
};

// A hook called after an early return, or in a branch, runs in some renders and not others: when the condition flips
// React throws "Rendered more hooks than during the previous render" and the panel is gone (Transfer's Balances when a
// player's holdings crossed zero). Where the shorter render calls no stateful hook React cannot tell, so the bug waits
// for the first one added above the return; the rule catches both.
const HOOK_ORDER = { "react-hooks/rules-of-hooks": "error" };

// A name nothing reads is code left behind by a change: an import a refactor stopped using, a constant or helper whose
// caller went, a parameter every caller still fills. Delete it. A parameter that only holds a place (`_event`) follows
// the repo's `_` convention; a key named to leave it out of a rest object (`{ secret, ...rest }`) is read by that.
const UNUSED = {
  "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
};

// A memo, callback or effect that leaves out a value it reads keeps the old one (a name that never updates, a quote on
// the last market); one that lists a value it never reads hides the input it does read. A memo over the native store
// lists useNativeFacts' `facts` and reads `facts.store`; an effect that runs on its own trigger reads useLatest.
const HOOK_DEPENDENCIES = { "react-hooks/exhaustive-deps": "error" };

const ONE_VERTEX_WELD = [
  {
    selector: "ImportSpecifier[imported.name='mergeVertices']",
    message:
      "three's mergeVertices builds a string key per vertex and was most of a wall ring's build: weld with weldVertices (three/structures/procgen-geometry.ts).",
  },
];

const PAINTED_ON_THE_CPU = [
  {
    selector: "NewExpression[callee.name='CanvasTexture']",
    message:
      "A canvas the browser draws on the GPU makes its copy into a texture wait for the frames the GPU is drawing: create a canvas texture with createPaintedTexture (src/three/utils/painted-texture.ts), which paints on the CPU.",
  },
];

const SRC_GUARDS = [
  ...NO_BITWISE_ID,
  ...HUD_ROLE_OPACITY,
  ...NO_HEAD_RENDER,
  ...HAND_WRITTEN_GAIN,
  ...SHORT_IN_CHIPS,
  ...STAMINA_IS_SEGMENTED,
  ...WONDER_LOOK_IS_THE_SKIN,
  ...ONE_VERTEX_WELD,
  ...PAINTED_ON_THE_CPU,
];

const NO_RAW_NODE_BUILDER = [
  {
    selector: "CallExpression[callee.property.name='createNodeBuilder']",
    message:
      "Compile WebGL fallback shaders through src/three/test-utils/compile-webgl-shader.ts instead of duplicating fake WebGLBackend harnesses.",
  },
];

const THREE_AFTER_RESET = [
  {
    selector:
      "Program:has(CallExpression[callee.object.name='vi'][callee.property.name='resetModules']) > ImportDeclaration[importKind='value'][source.value=/^three(\\/|$)/]",
    message:
      'vi.resetModules reloads three, so a class imported before the reset is not the one the code under test uses: import three after the reset, in the test that uses it (await import("three")).',
  },
];

const TRIANGLES_THROUGH_ONE_HELPER = [
  {
    selector:
      "BinaryExpression[operator='/'][right.value=3]:matches([left.property.name='count'], [left.name='count'])",
    message: "A test counts triangles with trianglesOf (src/three/test-utils/triangles.ts), never by hand.",
  },
];

const ONE_ACT_ENVIRONMENT = [
  {
    selector: ":matches(Identifier[name='IS_REACT_ACT_ENVIRONMENT'], Literal[value='IS_REACT_ACT_ENVIRONMENT'])",
    message: "Every test runs in React's act environment, set once in src/setupTests.ts: a test does not set it again.",
  },
];

const ONE_HISTORY_PATH = ["pushState", "replaceState"].map((property) => ({
  property,
  message:
    "The page moves through page-layers (changeAddress, holdPage), which waits out a closed sheet's step back and changes the entry that stands: a push of its own adds a Back, or the step back undoes it.",
}));

const eslint = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: SOURCES,
      languageOptions: { parser: tseslint.parser },
      linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
      plugins: { "react-hooks": reactHooks, "@typescript-eslint": tseslint.plugin },
      rules: {
        "no-restricted-syntax": ["error", ...NO_BITWISE_ID, ...HAND_WRITTEN_GAIN],
        ...HOOK_ORDER,
        ...UNUSED,
      },
    },
    {
      files: ["apps/game/src/**/*.{ts,tsx}"],
      rules: {
        ...HOOK_DEPENDENCIES,
        "no-restricted-syntax": ["error", ...SRC_GUARDS],
      },
    },
    {
      files: ["apps/game/src/three/utils/painted-texture.ts"],
      rules: {
        "no-restricted-syntax": ["error", ...SRC_GUARDS.filter((guard) => !PAINTED_ON_THE_CPU.includes(guard))],
      },
    },
    {
      files: ["apps/game/src/**/*.{ts,tsx}"],
      ignores: ["**/*.test.{ts,tsx}"],
      languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: resolve(REPO, "apps/game") } },
      plugins: { "@typescript-eslint": tseslint.plugin },
      rules: TEXT_VALUES,
    },
    {
      files: ["apps/game/src/ui/features/**/*.{ts,tsx}", "apps/game/src/shell/**/*.{ts,tsx}"],
      ignores: ["apps/game/src/ui/features/debug/**", "**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...SRC_GUARDS,
          ...CHOSEN_IS_THE_KIT_PICK,
          ...CHOSEN_STATE_IS_THE_KIT,
          ...CHOSEN_LOOK_IS_THE_KIT,
          ...PRICE_IS_HUD_PRICE,
        ],
      },
    },
    {
      files: ["apps/game/src/**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...SRC_GUARDS,
          ...NO_RAW_NODE_BUILDER,
          ...ONE_ACT_ENVIRONMENT,
          ...THREE_AFTER_RESET,
          ...TRIANGLES_THROUGH_ONE_HELPER,
        ],
      },
    },
    {
      files: SCRIPTS,
      linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
      languageOptions: { globals: { ...globals.node, ...globals.browser } },
      rules: { "no-restricted-syntax": ["error", ...UNPINNED_AGENT_BROWSER], "no-undef": "error" },
    },
    // Only the imperative consumers reach the imperative name readers, by resolved module (name-guards.mjs).
    ...nameGuardConfigs,
    ...precisionGuardConfigs,
    ...addressGuardConfigs,
    courtIconGuard,
    // No Back link or row arrow on any screen (no-back-guards.mjs).
    ...noBackGuardConfigs,
    ...threeDebugGuardConfigs,
    ...rendererInterfaceGuardConfigs,
    ...webSocketGuardConfigs,
    ...lateImportGuardConfigs,
    ...childProcessGuardConfigs,
    ...hashGuardConfigs,
    ...unknownStateGuardConfigs,
    ...modelUrlGuardConfigs,
    ...catalogGuardConfigs,
    ...plainWordsGuardConfigs,
    ...wordCopyGuardConfigs,
    ...inlinePhraseGuardConfigs,
    ...fixedWaitGuardConfigs,
    ...actWaitGuardConfigs,
    ...sourceRuleGuardConfigs,
    ...classSelectorGuardConfigs,
    ...webElementGuardConfigs,
    ...screenPlaceGuardConfigs,
    ...interfaceKitGuardConfigs,
    ...nativeRevisionGuardConfigs,
    ...labCopyGuardConfigs,
    ...vacuousCheckGuardConfigs,
    ...importBoundaryGuardConfigs,
    ...testDoubleGuardConfigs,
    ...moduleResetGuardConfigs,
    {
      files: ["apps/game/src/**/*.{ts,tsx}"],
      ignores: [
        "**/*.test.{ts,tsx}",
        "apps/game/src/testing/frontier/frontier-hud-page.tsx",
        "apps/game/src/utils/page-layers.ts",
      ],
      rules: { "no-restricted-properties": ["error", ...ONE_HISTORY_PATH] },
    },
  ],
});

const results = await eslint.lintFiles([...new Set([...SOURCES, ...SCRIPTS, ...TEST_DOUBLE_FILES, EVERY_TEST])]);
const errors = results.flatMap((result) =>
  result.messages
    .filter((message) => message.fatal || message.severity === 2)
    .map((message) => ({ file: relative(REPO, result.filePath), message })),
);
const line = ({ file, message }) => `${file}:${message.line}:${message.column} ${message.message}`;
const BASELINES = [
  { rule: COURT_ICON_RULE, file: "court-icons-baseline.json", flag: "--write-court-baseline" },
  { rule: CATALOG_RULE, file: "catalog-copies-baseline.json", flag: "--write-catalog-baseline" },
  { rule: PLAIN_WORDS_RULE, file: "plain-words-baseline.json", flag: "--write-plain-words-baseline" },
  { rule: WATCH_WINDOW_RULE, file: "watch-windows-baseline.json", flag: "--write-watch-windows-baseline" },
  { rule: SOURCE_SCAN_RULE, file: "source-scans-baseline.json", flag: "--write-source-scans-baseline" },
  { rule: CLASS_SELECTOR_RULE, file: "class-selectors-baseline.json", flag: "--write-class-selectors-baseline" },
  { rule: WEB_ELEMENT_RULE, file: "web-elements-baseline.json", flag: "--write-web-elements-baseline" },
  { rule: SCREEN_PLACE_RULE, file: "screen-places-baseline.json", flag: "--write-screen-places-baseline" },
  { rule: INTERFACE_KIT_RULE, file: "interface-kit-baseline.json", flag: "--write-interface-kit-baseline" },
  { rule: NATIVE_REVISION_RULE, file: "native-revisions-baseline.json", flag: "--write-native-revisions-baseline" },
  { rule: LAB_COPY_RULE, file: "lab-copies-baseline.json", flag: "--write-lab-copies-baseline" },
  { rule: SHORT_WORD_COPY_RULE, file: "short-word-copies-baseline.json", flag: "--write-short-word-copies-baseline" },
  { rule: INLINE_PHRASE_RULE, file: "inline-phrases-baseline.json", flag: "--write-inline-phrases-baseline" },
  { rule: VACUOUS_CHECK_RULE, file: "vacuous-checks-baseline.json", flag: "--write-vacuous-checks-baseline" },
  { rule: UNNAMED_THROW_RULE, file: "unnamed-throws-baseline.json", flag: "--write-unnamed-throws-baseline" },
  { rule: WEAK_ONLY_RULE, file: "weak-only-tests-baseline.json", flag: "--write-weak-only-tests-baseline" },
  { rule: UNSWEPT_NOISE_RULE, file: "unswept-noise-baseline.json", flag: "--write-unswept-noise-baseline" },
  {
    rule: RENDERER_INTERFACE_RULE,
    file: "renderer-interface-baseline.json",
    flag: "--write-renderer-interface-baseline",
  },
  { rule: TEST_DOUBLE_RULE, file: "test-doubles-baseline.json", flag: "--write-test-doubles-baseline" },
  { rule: MODULE_RESET_RULE, file: "module-resets-baseline.json", flag: "--write-module-resets-baseline" },
];
const isBaselined = ({ message }) => BASELINES.some(({ rule }) => rule === message.ruleId);

const checkBaseline = ({ rule, file, flag }) => {
  const baselinePath = resolve(dirname(fileURLToPath(import.meta.url)), file);
  const byFile = new Map();
  for (const hit of errors.filter(({ message }) => message.ruleId === rule))
    byFile.set(hit.file, [...(byFile.get(hit.file) ?? []), hit]);
  const counts = Object.fromEntries([...byFile].map(([file, items]) => [file, items.length]));
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  const { additions, write } = planCatalogBaseline(counts, baseline, {
    lowering: process.argv.includes(flag),
  });
  if (write) writeFileSync(baselinePath, `${JSON.stringify(write, null, 2)}\n`);
  return additions.flatMap((file) => byFile.get(file).map(line));
};

const baselinedHits = BASELINES.flatMap(checkBaseline);

const LONE_ELEMENTS = resolve(dirname(fileURLToPath(import.meta.url)), "interface-kit-lone-elements.json");

const findLoneKitElements = () => {
  const read = (path) => readFileSync(resolve(REPO, path), "utf8");
  const screens = globSync("apps/game/src/**/*.{ts,tsx}", { cwd: REPO }).map((path) => ({ path, source: read(path) }));
  const uses = kitUses({
    gallery: read("apps/game/src/lab/three-kit/gallery.ts"),
    kit: read("apps/game/src/three/ui/ui-kit.ts"),
    screens,
  });
  const standing = JSON.parse(readFileSync(LONE_ELEMENTS, "utf8"));
  if (process.argv.includes("--write-lone-elements"))
    writeFileSync(LONE_ELEMENTS, `${JSON.stringify(stillLone(uses, standing), null, 2)}\n`);
  return loneElements(uses, { allowed: SINGLE_USES, standing }).map((hit) => `kit element ${hit}`);
};

const findDottedThemeKeys = () =>
  globSync("apps/game/src/**/*.css", { cwd: REPO }).flatMap((file) =>
    readFileSync(resolve(REPO, file), "utf8")
      .split("\n")
      .flatMap((text, index) =>
        /theme\([\w-]+\.\d+\.\d/.test(text)
          ? [
              `${file}:${index + 1} theme() splits a key at its dot and reads a character of another value (spacing.2.5 gave "m"): write theme(spacing[2.5]).`,
            ]
          : [],
      ),
  );

const findShortInAmber = () =>
  globSync("apps/game/src/**/*.css", { cwd: REPO }).flatMap((file) =>
    [...readFileSync(resolve(REPO, file), "utf8").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector, body]) => selector.includes("[data-short") && /--(hud|app)-warn\b/.test(body))
      .map(
        ([, selector]) =>
          `${file}: ${selector.trim()} paints what the player cannot pay for in amber: a short price is red, read from HudPrice's short.`,
      ),
  );

const PAGE_NAVIGATION = "apps/game/src/utils/page-navigation.ts";

const findPageLeavesOutsidePageNavigation = () =>
  globSync("apps/game/src/**/*.{ts,tsx}", { cwd: REPO })
    .filter((file) => file !== PAGE_NAVIGATION && !/\.test\.tsx?$/.test(file))
    .flatMap((file) =>
      readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .flatMap((text, index) =>
          /\blocation\.(reload|replace|assign)\(/.test(text)
            ? [
                `${file}:${index + 1} the page reloads or leaves only through pageNavigation (${PAGE_NAVIGATION}), which keeps why for the next page to say.`,
              ]
            : [],
        ),
    );

const findMaterialsOutsideTheOutput = () =>
  globSync("apps/game/src/**/*.{ts,tsx}", { cwd: REPO })
    .filter((file) => !/\.test\.tsx?$/.test(file))
    .flatMap((file) =>
      readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .flatMap((text, index) =>
          /\.fragmentNode\s*=/.test(text)
            ? [
                `${file}:${index + 1} a material's fragmentNode replaces its output and writes none of the scene pass's MRT targets, so its pipeline fails under the map's finish and it never draws; give it its colour through colorNode or setupDiffuseColor.`,
              ]
            : [],
        ),
    );

const findBuffersSentEveryFrame = () =>
  globSync("apps/game/src/**/*.{ts,tsx}", { cwd: REPO })
    .filter((file) => !/\.test\.tsx?$/.test(file))
    .flatMap((file) =>
      readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .flatMap((text, index) =>
          /\bDynamicDrawUsage\b/.test(text)
            ? [
                `${file}:${index + 1} three's renderer re-sends a DynamicDrawUsage buffer whole on every frame, changed or not; keep the default usage and mark the ranges you change.`,
              ]
            : [],
        ),
    );

const LINT_GUARDS = "apps/game/scripts/lint-guards.mjs";

const findCpuSlowdowns = () =>
  globSync("apps/game/scripts/**/*.{mjs,js,ts}", { cwd: REPO })
    .filter((file) => file !== LINT_GUARDS)
    .flatMap((file) =>
      readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .flatMap((text, index) =>
          /setCPUThrottlingRate|emulateCPUThrottling/.test(text)
            ? [
                `${file}:${index + 1} slows this machine's CPU to stand in for a phone; a phone's figures come from the phone (the A20e), so measure there or measure this machine as it runs.`,
              ]
            : [],
        ),
    );

const MODEL_IO = "apps/game/scripts/lib/model-io.mjs";

const findModelReadersOfTheirOwn = () =>
  globSync(["apps/game/src/**/*.{ts,tsx}", "apps/game/scripts/**/*.{mjs,js,ts}"], { cwd: REPO })
    .filter((file) => file !== MODEL_IO && file !== LINT_GUARDS)
    .flatMap((file) =>
      readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .flatMap((text, index) =>
          /["'](draco3d|meshopt)\.decoder["']/.test(text)
            ? [
                `${file}:${index + 1} a model is read through createModelIO (${MODEL_IO}), which decodes every compression a shipped model uses; a reader of its own breaks when a model changes compression.`,
              ]
            : /0x(46546c67|4e4f534a|004e4942)\b|readUInt32LE\(12\)/i.test(text)
              ? [
                  `${file}:${index + 1} parses a GLB's header or chunks itself; read and write it with parseGlb and encodeGlb (${MODEL_IO}).`,
                ]
              : /\.readBinary\(/.test(text)
                ? [
                    `${file}:${index + 1} reads a model from its bytes alone; read it by its path with io.read(path), which also loads the shared-textures files the models of a folder name (compress-models.mjs).`,
                  ]
                : [],
        ),
    );

const CONTRACT_REASONS = contractRefusals();

const isPieceOfAContractReason = (text) =>
  text.trim().split(/\s+/).length >= 3 && CONTRACT_REASONS.some((reason) => reason.includes(text));

const findContractReasonsReadFromMessages = () =>
  globSync("apps/game/src/**/*.{ts,tsx}", { cwd: REPO })
    .filter((file) => !/\.test\.tsx?$|-fixtures\.tsx?$|\/lab\/|\/testing\//.test(file))
    .flatMap((file) => {
      const code = readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join("\n");
      if (code.includes("contractReasonOf(") && !/\.message\b/.test(code)) return [];
      const piece = [...code.matchAll(/"([^"\n]+)"/g)].map(([, text]) => text).find(isPieceOfAContractReason);
      return piece
        ? [
            `${file} picks words by the contract's reason "${piece}", but an error's message is the words table's line: read the reason only with contractReasonOf(error) (@bibliothecadao/provider), never the message.`,
          ]
        : [];
    });

const SIZED_TO_THE_SCREEN = "apps/game/src/{shell,ui/design-system,ui/features/game-entry}/**/*.{ts,tsx,css}";

const findHeightsUnderAPhonesToolbar = () =>
  globSync(SIZED_TO_THE_SCREEN, { cwd: REPO })
    .filter((file) => !/\.test\./.test(file))
    .flatMap((file) =>
      readFileSync(resolve(REPO, file), "utf8")
        .split("\n")
        .flatMap((text, index) =>
          /\b\d+vh\b|\b(?:min-|max-)?h-screen\b/.test(text)
            ? [
                `${file}:${index + 1} sizes itself in vh, which on Android runs under Chrome's toolbar; use dvh, the visible screen.`,
              ]
            : [],
        ),
    );

const hits = [
  ...errors.filter((error) => !isBaselined(error)).map(line),
  ...baselinedHits,
  ...findLoneKitElements(),
  ...findBannedInDocs(REPO).map(
    ({ file, line, rule }) =>
      `${file}:${line} Plain words: avoid "${rule.banned}" in player docs; use "${rule.use}" instead.`,
  ),
  ...findUnownedKitSheetClasses(),
  ...findDottedThemeKeys(),
  ...findShortInAmber(),
  ...findPageLeavesOutsidePageNavigation(),
  ...findMaterialsOutsideTheOutput(),
  ...findBuffersSentEveryFrame(),
  ...findCpuSlowdowns(),
  ...findModelReadersOfTheirOwn(),
  ...findContractReasonsReadFromMessages(),
  ...findPythonFixedWaits(REPO),
  ...findHeightsUnderAPhonesToolbar(),
];
for (const hit of hits) console.log(hit);
console.log(`lint guards: ${hits.length} hit(s)`);
process.exitCode = hits.length > 0 ? 1 : 0;
