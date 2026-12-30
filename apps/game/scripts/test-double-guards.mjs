import { globSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

export const TEST_DOUBLE_RULE = "test-double/no-module-fake";
export const FACTORY_IMPORT_RULE = "test-double/no-factory-import";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const workspaceGlobs = () =>
  readFileSync(resolve(REPO, "pnpm-workspace.yaml"), "utf8")
    .split("\n\n")[0]
    .split("\n")
    .flatMap((line) => line.match(/^\s+-\s+"?([^"]+)"?$/)?.slice(1) ?? []);

const WORKSPACE_PACKAGES = workspaceGlobs()
  .flatMap((glob) => globSync(`${glob}/package.json`, { cwd: REPO }))
  .map((file) => JSON.parse(readFileSync(resolve(REPO, file), "utf8")).name)
  .filter(Boolean);

const isWorkspacePackage = (specifier) =>
  WORKSPACE_PACKAGES.some((name) => specifier === name || specifier.startsWith(`${name}/`));

const isInRepo = (specifier) =>
  specifier.startsWith(".") || specifier.startsWith("@/") || isWorkspacePackage(specifier);

const isBoundaryModule = (specifier) => !isInRepo(specifier);

export const BOUNDARY_EXPORTS = {
  "@bibliothecadao/eternum/game-client": [
    "configureGameplayAccountSubmits",
    "fetchHeraldDayRanks",
    "fetchHeraldGameHistory",
    "readHerald",
    "requireShard",
    "waitForSettledActionReceipt",
  ],
  "@bibliothecadao/eternum/shard": ["readHerald"],
  "@bibliothecadao/types": ["RealtimeClient"],
  "@realms-world/chain": ["ekuboExactIn", "ekuboLordsPurchase"],
  "@realms-world/identity": ["createIdentityClient", "fetchIdentityProfiles"],
  "@realms-world/value-ledger": ["readConfirmedLedgerHead", "readFinalLedgerHead", "readRegisteredShard", "rpcAt"],
  "@realms-world/value-ledger/shard": ["ShardOperator"],
  "apps/game/src/audio/core/AudioManager": ["AudioManager"],
  "apps/game/src/hooks/context/identity-session": ["identityClient"],
  "apps/game/src/hooks/context/starknet-provider": ["StarknetProvider"],
  "apps/game/src/init/bootstrap": ["attachGameClient"],
  "apps/game/src/runtime/l2-rpc": ["l2Provider"],
  "apps/game/src/runtime/world/shards": ["openDirectoryShard", "requireOpenShard"],
  "apps/game/src/sync/active-game-client": ["requireActiveGameClient", "startRealmVisit"],
  "apps/game/src/three/terrain/creatures/biome-creature-assets": ["loadBiomeCreature"],
  "apps/game/src/three/utils/contact-shadow": ["disposeContactShadowResources", "getContactShadowResources"],
  "apps/game/src/three/utils/utils": ["gltfLoader", "loadKtx2Texture"],
  "apps/game/src/ui/config": ["IS_MOBILE"],
  "apps/game/src/utils/card-image": ["cardFile", "cardJpeg"],
  "apps/game/src/utils/shard-rpc-provider": ["getShardRpcProvider"],
  "apps/realms/server/l2": ["identityProvider"],
  "apps/value-relay/src/environment": ["ledgerAddress", "ledgerContractOf"],
  "apps/value-relay/src/shard-rpc": ["ShardReader"],
  "apps/value-relay/src/shard-snapshot": ["readConfirmedSnapshot"],
  "packages/value-ledger/src/rpc": ["rpcAt", "rpcBatch"],
};

const appOf = (file) => file.split("/").slice(0, 2).join("/");

const moduleIdOf = (filename, specifier) => {
  if (isWorkspacePackage(specifier)) return specifier;
  const file = relative(REPO, filename);
  const path = specifier.startsWith("@/")
    ? join(appOf(file), "src", specifier.slice(2))
    : join(dirname(file), specifier);
  return path.replace(/\.[cm]?[jt]sx?$/, "");
};

const MOCKERS = new Set(["mock", "doMock"]);

const isModuleMock = ({ callee }) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "vi" &&
  MOCKERS.has(callee.property.name);

const specifierOf = (node) => {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
  if (node?.type === "ImportExpression") return specifierOf(node.source);
  return null;
};

const isFunction = (node) => node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const childrenOf = (node) =>
  Object.entries(node)
    .filter(([key]) => key !== "parent")
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter((value) => value && typeof value.type === "string");

const someNode = (node, test) => test(node) || childrenOf(node).some((child) => someNode(child, test));

const callsOriginal = (factory) => {
  const original = factory.params[0]?.type === "Identifier" ? factory.params[0].name : null;
  return someNode(
    factory.body,
    (node) =>
      node.type === "CallExpression" &&
      ((original !== null && node.callee.type === "Identifier" && node.callee.name === original) ||
        (node.callee.type === "MemberExpression" &&
          node.callee.object.name === "vi" &&
          node.callee.property.name === "importActual")),
  );
};

const spreadObjects = (factory) => {
  const found = [];
  someNode(factory.body, (node) => {
    if (node.type === "ObjectExpression" && node.properties.some(({ type }) => type === "SpreadElement"))
      found.push(node);
    return false;
  });
  return found;
};

const keyName = ({ key, computed }) =>
  computed ? null : key.type === "Identifier" ? key.name : typeof key.value === "string" ? key.value : null;

const replacedExports = (spread) => spread.properties.filter(({ type }) => type !== "SpreadElement").map(keyName);

const BOUNDARY_TABLE = "BOUNDARY_EXPORTS in apps/game/scripts/test-double-guards.mjs";

const message = (specifier, how) =>
  `${how} "${specifier}", a module of this repo: the test checks the fake, not the code. Run the real module, or spread importOriginal() and override only a boundary call (network, browser, WebGL, a third-party SDK) named in ${BOUNDARY_TABLE}, or give only such calls without loading the module.`;

const returnedObject = ({ body }) => {
  if (body.type === "ObjectExpression") return body;
  const returned = body.type === "BlockStatement" ? body.body.findLast(({ type }) => type === "ReturnStatement") : null;
  return returned?.argument?.type === "ObjectExpression" ? returned.argument : null;
};

const fakedBeyondBoundary = (filename, specifier, names) => {
  const boundary = BOUNDARY_EXPORTS[moduleIdOf(filename, specifier)] ?? [];
  return names.filter((name) => !boundary.includes(name));
};

const fakedMessage = (specifier, faked) =>
  message(specifier, `A factory replaces ${faked.map((name) => name ?? "a computed export").join(", ")} of`);

const boundaryOnlyVerdict = (filename, specifier, factory) => {
  const given = returnedObject(factory);
  const spelledOut = given !== null && given.properties.length > 0;
  if (!spelledOut || given.properties.some(({ type }) => type === "SpreadElement"))
    return message(specifier, "A factory replaces");
  const faked = fakedBeyondBoundary(filename, specifier, given.properties.map(keyName));
  return faked.length === 0 ? null : fakedMessage(specifier, faked);
};

const spreadVerdict = (filename, specifier, factory) => {
  const spread = spreadObjects(factory)[0];
  if (!callsOriginal(factory) || spread === undefined) return boundaryOnlyVerdict(filename, specifier, factory);
  const replaced = replacedExports(spread);
  if (replaced.length === 0) return `A factory keeps all of "${specifier}" and replaces nothing: delete the mock.`;
  const faked = fakedBeyondBoundary(filename, specifier, replaced);
  return faked.length === 0 ? null : fakedMessage(specifier, faked);
};

const noModuleFake = {
  create: (context) => ({
    CallExpression(node) {
      if (!isModuleMock(node)) return;
      const specifier = specifierOf(node.arguments[0]);
      if (specifier === null || isBoundaryModule(specifier)) return;
      const factory = node.arguments[1];
      if (factory === undefined) return context.report({ node, message: message(specifier, "An automock replaces") });
      if (!isFunction(factory)) return;
      const verdict = spreadVerdict(context.filename, specifier, factory);
      if (verdict !== null) context.report({ node, message: verdict });
    },
  }),
};

const FACTORY_IMPORT_MESSAGE =
  "A mock's factory imports a module. When that module reads the mocked one, directly or through others, each waits for the other: the test file never ends and the whole run hangs. Import it at the top of the file and read it inside the mock's functions, or from a getter.";

const noFactoryImport = {
  create: (context) => ({
    CallExpression(node) {
      const factory = node.arguments[1];
      if (!isModuleMock(node) || !isFunction(factory)) return;
      if (someNode(factory.body, ({ type }) => type === "ImportExpression"))
        context.report({ node, message: FACTORY_IMPORT_MESSAGE });
    },
  }),
};

export const TEST_DOUBLE_FILES = [
  "apps/*/src/**/*.{ts,tsx,mjs,js}",
  "apps/*/server/**/*.{ts,tsx,mjs,js}",
  "apps/game/scripts/**/*.{mjs,js}",
  "packages/*/src/**/*.{ts,tsx,mjs,js}",
];

export const testDoubleGuardConfigs = [
  {
    files: TEST_DOUBLE_FILES,
    languageOptions: { parser: tseslint.parser },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    plugins: { "test-double": { rules: { "no-module-fake": noModuleFake, "no-factory-import": noFactoryImport } } },
    rules: { [TEST_DOUBLE_RULE]: "error", [FACTORY_IMPORT_RULE]: "error" },
  },
];
