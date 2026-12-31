import meanings from "../asset-sources/facets/semantic-map.json" with { type: "json" };

export const COURT_ICON_RULE = "court/icons";
const chrome = new Set(["Controls", "Places", "Statuses", "Actions", "Shell"]);
const icons = {
  create(context) {
    const names = new Set(["iconUrl"]);
    return {
      ImportSpecifier(node) {
        if (node.imported.name === "iconUrl") names.add(node.local.name);
      },
      CallExpression(node) {
        if (!names.has(node.callee.name ?? node.callee.property?.name)) return;
        const name = node.arguments[0];
        if (name?.type === "Literal" && !chrome.has(meanings[name.value]?.family)) return;
        context.report({ node, message: "Use courtIcon for match and launcher marks. It preserves painted art." });
      },
    };
  },
};
export const courtIconGuard = {
  files: ["apps/game/src/{launcher,three/ui,ui/features/frontier}/**/*.{ts,tsx}"],
  ignores: ["**/*.test.{ts,tsx}", "**/launcher/match-chat/**", "**/ui/features/frontier/frame/court-icons.ts"],
  plugins: { court: { rules: { icons } } },
  rules: { [COURT_ICON_RULE]: "error" },
};
