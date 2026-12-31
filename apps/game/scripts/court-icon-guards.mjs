import meanings from "../asset-sources/facets/semantic-map.json" with { type: "json" };

export const COURT_ICON_RULE = "court/icons";
const chrome = new Set([
  "Controls",
  "Places",
  "Statuses",
  "Actions",
  "Shell",
  "Resources",
  "Minimap",
  "Research",
  "HUD",
  "Combat",
  "Banes",
  "Quests",
  "Triumphs",
]);
export const isCourtMark = (name) => chrome.has(meanings[name]?.family);
const badge = (name) => meanings[name]?.family === "Troops" && name.endsWith("-t1");
const icons = {
  create(context) {
    const names = new Set(["iconUrl"]);
    return {
      Literal(node) {
        if (badge(node.value))
          context.report({ node, message: "Use troopTypeMeaning or readTroopMeaning for army portraits." });
      },
      ImportSpecifier(node) {
        if (node.imported.name === "troopMeaning")
          context.report({ node, message: "Use troopTypeMeaning or readTroopMeaning for army portraits." });
        if (node.imported.name === "iconUrl") names.add(node.local.name);
      },
      CallExpression(node) {
        if (!names.has(node.callee.name ?? node.callee.property?.name)) return;
        const name = node.arguments[0];
        if (name?.type === "Literal" && !isCourtMark(name.value)) return;
        context.report({ node, message: "Use courtIcon for match and launcher marks. It preserves painted art." });
      },
    };
  },
};
export const courtIconGuard = {
  files: [
    "apps/game/src/three/managers/strategic-marker-layer.ts",
    "apps/game/src/three/utils/labels/hex-hover-label.ts",
    "apps/game/src/ui/features/debug/kit-lab/hud-lab.tsx",
    "apps/game/src/ui/features/event-feed/feed-screen.ts",
    "apps/game/src/{launcher,three/ui,ui/features/frontier}/**/*.{ts,tsx}",
  ],
  ignores: ["**/*.test.{ts,tsx}", "**/launcher/match-chat/**", "**/ui/features/frontier/frame/court-icons.ts"],
  plugins: { court: { rules: { icons } } },
  rules: { [COURT_ICON_RULE]: "error" },
};
