import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");

const WALLET_MODULES = [
  "launcher/hall/hall-screen.ts",
  "launcher/shop/pay/token-row.ts",
  "launcher/shop/pay/wallets-window.tsx",
  "launcher/windows/add-backup.tsx",
  "launcher/windows/use-send-form.ts",
  "launcher/windows/wallet-backup-window.tsx",
  "launcher/windows/wallet-code-window.ts",
  "launcher/windows/wallet-tokens-window.ts",
  "shell/value/season-reward-surfaces.tsx",
  "shell/value/use-wallet-action.ts",
  "ui/features/frontier/value/withdraw-sheet.tsx",
];

const ADDRESS_FORMATTER = resolve(SRC, "ui/design-system/kit/address");
const GAMEPLAY_ACCOUNT = [resolve(SRC, "hooks/store/use-account-store"), resolve(SRC, "hooks/context/game-context")];
const SHOWN_ATTRIBUTES = new Set(["title", "aria-label", "alt", "placeholder", "value", "label"]);
const ADDRESS_NAME = /address$/i;
const ACCOUNT_NAME = /(address|owner|account|realmsid)$/i;
const HELD_ACCOUNT_NAME = /(owner|account|realmsid)$/i;
const HEX = /\b0x(?:[0-9a-f]{16,}|$)/i;
const ROUTE_PARAMETER = /\/:\w*(address|owner|account|realmsid)\b/i;
const LINK_ATTRIBUTES = new Set(["to", "href"]);
const NAVIGATIONS = new Set(["navigate", "open", "assign"]);

const FORMATTER_MESSAGE =
  "A player sees one kind of address, a wallet's: only the wallet modules in address-guards.mjs format one.";
const ACCOUNT_MESSAGE =
  "A wallet module never reads the gameplay account: its address is on the shard, and funds sent to it are lost.";
const LINK_MESSAGE =
  "No route or link carries an account, a Realms id or 0x-hex: a player's page is keyed by playerKeyOf (player-route.ts).";
const SHOWN_MESSAGE =
  "No address is shown or copied outside the wallet modules in address-guards.mjs: the gameplay account's is never shown.";

const resolveImport = (importer, source) => {
  const base = source.startsWith("@/")
    ? resolve(SRC, source.slice(2))
    : source.startsWith(".")
      ? resolve(dirname(importer), source)
      : null;
  return base?.replace(/\.(tsx?|jsx?|mjs)$/, "").replace(/\/index$/, "") ?? null;
};

const STRING_METHODS = new Set(["toString", "toLowerCase", "toUpperCase", "slice", "padStart"]);

const isAccountText = (node) =>
  isNamed(ACCOUNT_NAME, node) ||
  (node?.type === "TemplateLiteral" && node.expressions.some(isAccountText)) ||
  (node?.type === "CallExpression" && isStringOfAccount(node));

const isStringOfAccount = (call) =>
  (call.callee.type === "Identifier" && call.callee.name === "String" && isAccountText(call.arguments[0])) ||
  (call.callee.type === "MemberExpression" &&
    STRING_METHODS.has(call.callee.property.name) &&
    isAccountText(call.callee.object));

const WORDS_TABLE = /^(?:words|wordTable|sharedWords|\w*WORDS)$/;
const rootOf = (node) => (node.type === "MemberExpression" ? rootOf(node.object) : node);
const isTableRead = (node) => rootOf(node).type === "Identifier" && WORDS_TABLE.test(rootOf(node).name);

const isNamed = (pattern, node) =>
  (node?.type === "Identifier" && pattern.test(node.name)) ||
  (node?.type === "MemberExpression" &&
    !node.computed &&
    !isTableRead(node.object) &&
    pattern.test(node.property.name ?? "")) ||
  (node?.type === "ChainExpression" && isNamed(pattern, node.expression));

const isBuiltWithAccount = (node) =>
  isNamed(ACCOUNT_NAME, node) ||
  (node?.type === "TemplateLiteral" && node.expressions.some(isBuiltWithAccount)) ||
  (node?.type === "BinaryExpression" && (isBuiltWithAccount(node.left) || isBuiltWithAccount(node.right)));

const isHex = (node) =>
  (node?.type === "Literal" && typeof node.value === "string" && HEX.test(node.value)) ||
  (node?.type === "TemplateLiteral" && node.quasis.some((quasi) => HEX.test(quasi.value.cooked ?? "")));

const carriesAccount = (node) =>
  isNamed(HELD_ACCOUNT_NAME, node) ||
  isHex(node) ||
  (node?.type === "MemberExpression" && !node.computed && ADDRESS_NAME.test(node.property.name ?? "")) ||
  ((node?.type === "TemplateLiteral" || node?.type === "BinaryExpression") && isBuiltWithAccount(node));

const isRoutePattern = (node) =>
  (node.type === "Literal" && typeof node.value === "string" && ROUTE_PARAMETER.test(node.value)) ||
  (node.type === "TemplateElement" && ROUTE_PARAMETER.test(node.value.cooked ?? ""));

const isNavigation = (call) =>
  (call.callee.type === "Identifier" && NAVIGATIONS.has(call.callee.name)) ||
  (call.callee.type === "MemberExpression" && NAVIGATIONS.has(call.callee.property.name));

const isShownPlace = (container) =>
  container.parent.type === "JSXElement" ||
  container.parent.type === "JSXFragment" ||
  (container.parent.type === "JSXAttribute" && SHOWN_ATTRIBUTES.has(container.parent.name.name));

const isLinkPlace = (container) =>
  container.parent.type === "JSXAttribute" && LINK_ATTRIBUTES.has(container.parent.name.name);

const isCopy = (call) =>
  (call.callee.type === "Identifier" && call.callee.name === "copy") ||
  (call.callee.type === "MemberExpression" && call.callee.property.name === "writeText");

const isWalletModule = (filename) => WALLET_MODULES.some((module) => filename === resolve(SRC, module));

const walletOnly = {
  meta: { type: "problem", schema: [] },
  create: (context) => {
    const wallet = isWalletModule(context.filename);
    return {
      ImportDeclaration(node) {
        const target = resolveImport(context.filename, String(node.source.value));
        if (!wallet && target === ADDRESS_FORMATTER) context.report({ node, message: FORMATTER_MESSAGE });
        if (wallet && GAMEPLAY_ACCOUNT.includes(target)) context.report({ node, message: ACCOUNT_MESSAGE });
      },
      JSXExpressionContainer(node) {
        if (wallet) return;
        if (isShownPlace(node) && isAccountText(node.expression)) context.report({ node, message: SHOWN_MESSAGE });
        if (isLinkPlace(node) && carriesAccount(node.expression)) context.report({ node, message: LINK_MESSAGE });
      },
      CallExpression(node) {
        if (wallet) return;
        if (isCopy(node) && node.arguments.some(isAccountText)) context.report({ node, message: SHOWN_MESSAGE });
        if (isNavigation(node) && carriesAccount(node.arguments[0])) context.report({ node, message: LINK_MESSAGE });
      },
      JSXAttribute(node) {
        if (!wallet && LINK_ATTRIBUTES.has(node.name.name) && isHex(node.value))
          context.report({ node, message: LINK_MESSAGE });
      },
      "Literal, TemplateElement"(node) {
        if (isRoutePattern(node)) context.report({ node, message: LINK_MESSAGE });
      },
    };
  },
};

export const addressGuardConfigs = [
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "apps/game/src/ui/design-system/kit/address.ts"],
    plugins: { address: { rules: { "wallet-only": walletOnly } } },
    rules: { "address/wallet-only": "error" },
  },
];
