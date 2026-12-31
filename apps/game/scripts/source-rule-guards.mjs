import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE_SCAN_RULE = "source-rule/no-source-scan-test";
export const UNSWEPT_NOISE_RULE = "source-rule/noise-in-the-heavy-call-sweep";
const POINT_LIGHT_RULE = "source-rule/no-point-light";

const THREE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/three");
const SWEEP = resolve(THREE_DIR, "heavy-shader-calls.test.ts");
const NOISE = /^mx_(noise|fractal|worley|cell)/;

let swept = null;
const sweptModules = () => (swept ??= readSweptModules());
const readSweptModules = () => {
  const source = readFileSync(SWEEP, "utf8");
  const table = source.slice(source.indexOf("const SWEPT"));
  return new Set(
    [...table.slice(0, table.indexOf("\n};")).matchAll(/^\s*"([\w/.-]+\.tsx?)":/gm)].map(([, file]) => file),
  );
};

const SOURCE_FILE = /\.tsx?$/;
const SOURCE_EXTENSION_PATTERN = /\\\.\(?tsx?\b|\bts\|tsx\b/;

const ITERATIONS = new Set(["map", "flatMap", "forEach", "filter", "some", "every", "find", "reduce"]);

const iteratedBy = (fn) => {
  const call = fn.parent;
  const isIteration =
    call?.type === "CallExpression" &&
    call.arguments.includes(fn) &&
    call.callee.type === "MemberExpression" &&
    ITERATIONS.has(call.callee.property.name);
  return isIteration ? call.callee.object : null;
};

const valueOf = (scope, name) => {
  for (let at = scope; at; at = at.upper) {
    const definition = at.set.get(name)?.defs[0];
    if (!definition) continue;
    if (definition.type === "Parameter") return iteratedBy(definition.node);
    return definition.node.init ?? null;
  }
  return null;
};

const namesSource = (node, scope, seen = new Set()) => {
  if (!node || seen.has(node)) return false;
  seen.add(node);
  const inner = (child) => namesSource(child, scope, seen);
  switch (node.type) {
    case "Literal":
      return typeof node.value === "string" && SOURCE_FILE.test(node.value);
    case "TemplateLiteral":
      return SOURCE_FILE.test(node.quasis.at(-1).value.cooked ?? "") || node.expressions.some(inner);
    case "Identifier":
      return inner(valueOf(scope, node.name));
    case "BinaryExpression":
      return inner(node.left) || inner(node.right);
    case "ArrayExpression":
      return node.elements.some(inner);
    case "CallExpression":
    case "NewExpression":
      return node.arguments.some(inner);
    default:
      return false;
  }
};

const namesSourceExtension = (node) =>
  (node.type === "Literal" && typeof node.value === "string" && SOURCE_FILE.test(node.value)) ||
  (node.type === "Literal" && node.regex !== undefined && SOURCE_EXTENSION_PATTERN.test(node.regex.pattern)) ||
  (node.type === "TemplateElement" && SOURCE_FILE.test(node.value.cooked ?? ""));

const calledName = ({ callee }) => (callee.type === "Identifier" ? callee.name : callee.property?.name);

const isListing = (node) => ["readdirSync", "globSync"].includes(calledName(node));

const isSourceRead = (node, scope) =>
  calledName(node) === "readFileSync" && node.arguments.some((argument) => namesSource(argument, scope));

const selectorRule = (selector, message) => ({
  create: (context) => ({ [selector]: (node) => context.report({ node, message }) }),
});

const RULES = {
  "noise-in-the-heavy-call-sweep": {
    create: (context) => {
      const module = relative(THREE_DIR, context.filename);
      if (sweptModules().has(module)) return {};
      return {
        ImportDeclaration(node) {
          if (node.specifiers.some((specifier) => NOISE.test(specifier.imported?.name ?? "")))
            context.report({
              node,
              message:
                "A module that builds MaterialX noise is compiled by src/three/heavy-shader-calls.test.ts, where a heavy call its shader repeats fails CI: add a builder for it to SWEPT there.",
            });
        },
      };
    },
  },
  "no-source-scan-test": {
    create: (context) => {
      const message =
        "A test that reads the client's source and matches its text passes once the text moves: hold the rule in lint:guards (scripts/source-rule-guards.mjs) or in a type, and test behaviour here.";
      const listings = [];
      let walksSource = false;
      return {
        CallExpression(node) {
          if (isSourceRead(node, context.sourceCode.getScope(node))) context.report({ node, message });
          else if (isListing(node)) listings.push(node);
        },
        "Literal, TemplateElement"(node) {
          walksSource ||= namesSourceExtension(node);
        },
        "Program:exit"() {
          if (walksSource) for (const node of listings) context.report({ node, message });
        },
      };
    },
  },
  "no-point-light": selectorRule(
    "NewExpression:matches([callee.name=/^(PointLight|SpotLight)$/], [callee.property.name=/^(PointLight|SpotLight)$/])",
    "Every lit pixel pays for a point or spot light, idle or not, about 5 ms a frame each on the A20e: a scene has one at most, claimed through sceneLightOf (src/three/scene-light.ts) where the backend affords it; else light the ground through GroundLights (src/three/terrain/ground-lights.ts) or draw an unlit glow.",
  ),
  "one-renderer-start": selectorRule(
    ":matches(ImportDeclaration[importKind='value'] > ImportSpecifier[importKind='value'][imported.name='WebGPURenderer'], ObjectPattern > Property[key.name='WebGPURenderer'], MemberExpression[property.name='WebGPURenderer'])",
    "A renderer starts through createWebGPURendererBackend (three/webgpu-renderer-backend.ts), which falls back to WebGL2 on a weak device and reports a lost one.",
  ),
  "starts-the-client-renderer": selectorRule(
    ":matches(ImportDeclaration[source.value='three/webgpu'] > ImportSpecifier[importKind='value'][imported.name='WebGPURenderer'], ImportExpression[source.value='three/webgpu'])",
    "Start the client's WebGPURenderer (three/webgpu-renderer.ts), not three's own: three's lights the sky with a shine that pales every surface.",
  ),
  "one-season-reader": selectorRule(
    ":matches(Identifier[name='season_number'], Literal[value='season_number'])",
    "seasonTitle (shell/season.ts) is the one reader of the directory's season number: name a season through it.",
  ),
  "one-name-formatter": selectorRule(
    "CallExpression:matches([callee.name='displayPlayerName'], [callee.property.name='displayPlayerName'])",
    "The client turns a profile into a shown name in one place, services/identity/player-profiles.ts: read the name through it.",
  ),
  "launcher-wears-the-worn-look": selectorRule(
    "ImportDeclaration[importKind='value'] > ImportSpecifier[importKind='value'][imported.name=/^(APP_LOOK|SKIN_LOOK|KIT_FACES|UI_SKIN|matchLook|useMatchLook|lookNow)$/]",
    "A launcher screen names no look: it takes the kit's parts, TONE or appLook() from three/ui/ui-kit.ts for the shared look.",
  ),
  "match-uses-frame-kit": selectorRule(
    "ImportDeclaration[importKind='value'][source.value=/ui-kit$/] > :matches(ImportNamespaceSpecifier, ImportSpecifier[importKind='value']:not([imported.name=/^(kitOf|courtArt|courtMark|placePicture|dayMark|sceneTarget|icon|COMPUTER_BAR|PANE_LEAD)$/]))",
    "Match screens take their parts from kitOf(look) using the look supplied by the frame.",
  ),
  "match-look-keeps-its-least-letter": selectorRule(
    "ImportDeclaration[importKind='value'] > ImportSpecifier[importKind='value'][imported.name='hudLook']",
    "A match's screen takes its look from matchLook (three/game-ui/match-look.ts) or useMatchLook, which keep its letters readable at the screen's scale.",
  ),
  "core-names-by-resolver": selectorRule(
    "CallExpression[callee.name='displayPlayerName']:not([arguments.1.callee.name='playerName']):not([arguments.1.expression.callee.name='resolvePlayerName'])",
    "Core names a player only from the resolver the client hands it (playerName or resolvePlayerName?.()): a name it read itself shows the stand-in for an unavailable one.",
  ),
};

const RENDERER_STARTERS = [
  "apps/game/src/three/webgpu-renderer-backend.ts",
  "apps/game/src/three/debug/procedural-terrain-debug-renderer.ts",
  "apps/game/src/ui/features/debug/kit-lab/picture-renderer.ts",
  "apps/game/src/ui/features/debug/kit-lab/render-model.ts",
];

const plugins = { "source-rule": { rules: RULES } };

export const sourceRuleGuardConfigs = [
  {
    files: [
      "apps/game/src/ui/features/frontier/**/*.{ts,tsx}",
      "apps/game/src/launcher/match-chat/**/*.{ts,tsx}",
      "apps/game/src/launcher/windows/match-*.tsx",
      "apps/game/src/launcher/shop/{shop-shelf,shop-screen,shop-window,reward-rows,offers,pay-seat,*-window}.{ts,tsx}",
      "apps/game/src/launcher/shop/pay/**/*.{ts,tsx}",
      "apps/game/src/launcher/windows/{chat-*,messages-window,room-window,use-composer,settings-sheet,small-window,link-lines,device-lines,graphics-lines,alert-lines,deletion-lines,shortcut-lines,service-failure}.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}"],
    plugins,
    rules: { "source-rule/match-uses-frame-kit": "error" },
  },
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [
      "**/*.test.{ts,tsx}",
      "apps/game/src/shell/season.ts",
      "apps/game/src/shell/lab/app-lab-fixtures.ts",
      "apps/game/src/lab/game/lab-chain.ts",
    ],
    plugins,
    rules: { "source-rule/one-season-reader": "error" },
  },
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "apps/game/src/services/identity/player-profiles.ts"],
    plugins,
    rules: { "source-rule/one-name-formatter": "error" },
  },
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [
      "**/*.test.{ts,tsx}",
      "apps/game/src/three/test-utils/**",
      "apps/game/src/three/webgpu-renderer.ts",
      ...RENDERER_STARTERS,
    ],
    plugins,
    rules: { "source-rule/one-renderer-start": "error" },
  },
  {
    files: ["apps/game/src/launcher/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "apps/game/src/launcher/match-chat/**"],
    plugins,
    rules: { "source-rule/launcher-wears-the-worn-look": "error" },
  },
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [
      "**/*.test.{ts,tsx}",
      "apps/game/src/lab/**",
      "apps/game/src/testing/**",
      "apps/game/src/shell/share/day-card.ts",
      "apps/game/src/three/game-ui/match-look.ts",
      "apps/game/src/three/ui/poster.ts",
    ],
    plugins,
    rules: { "source-rule/match-look-keeps-its-least-letter": "error" },
  },
  {
    files: RENDERER_STARTERS,
    plugins,
    rules: { "source-rule/starts-the-client-renderer": "error" },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    plugins,
    rules: { "source-rule/core-names-by-resolver": "error" },
  },
  {
    files: ["apps/game/src/three/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    plugins,
    rules: { [UNSWEPT_NOISE_RULE]: "error" },
  },
  {
    files: ["apps/game/src/**/*.test.{ts,tsx}", "packages/*/src/**/*.test.{ts,tsx}"],
    plugins,
    rules: { [SOURCE_SCAN_RULE]: "error" },
  },
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "apps/game/src/three/scene-light.ts"],
    plugins,
    rules: { [POINT_LIGHT_RULE]: "error" },
  },
];
