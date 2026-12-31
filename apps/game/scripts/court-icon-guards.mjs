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
export const isCourtMark = (name) => meanings[name]?.vector || chrome.has(meanings[name]?.family);
const badge = (name) => meanings[name]?.family === "Troops" && name.endsWith("-t1");
const icons = {
  create(context) {
    const frontier = context.filename.includes("/ui/features/frontier/");
    const portraits = frontier || /\/(launcher|ui\/features\/event-feed)\//.test(context.filename);
    const resolvers = new Set(["iconUrl", "courtIcon", "placePicture", "compactIconUrl"]);
    const inline = new Set(["courtMark", "drawnUrl", "markUrl", "placePicture"]);
    const reject = (node) => context.report({ node, message: "Resolve pictures with iconUrl in the design system." });
    return {
      Program(node) {
        if (
          frontier &&
          /\/court-icons\.tsx?$/.test(context.filename) &&
          !node.body.every(
            (item) =>
              item.type === "ExportNamedDeclaration" && item.source?.value === "@/ui/design-system/icon-meaning",
          )
        )
          reject(node);
      },
      Literal(node) {
        if (portraits && badge(node.value)) reject(node);
      },
      ImportSpecifier(node) {
        if (portraits && node.imported.name === "troopMeaning") reject(node);
        if (resolvers.has(node.imported.name)) resolvers.add(node.local.name);
        if (inline.has(node.imported.name)) inline.add(node.local.name);
      },
      CallExpression(node) {
        if (inline.has(node.callee.name ?? node.callee.property?.name)) reject(node);
      },
      VariableDeclarator(node) {
        if (!frontier) return;
        let table = node.init;
        while (table?.type === "TSAsExpression" || table?.type === "TSSatisfiesExpression") table = table.expression;
        if (table?.type !== "ObjectExpression" || !table.properties.length) return;
        if (
          table.properties.every(
            ({ value }) =>
              value?.type === "CallExpression" && resolvers.has(value.callee.name ?? value.callee.property?.name),
          )
        )
          reject(table);
      },
    };
  },
};
export const courtIconGuard = {
  files: ["apps/game/src/{launcher,three,ui}/**/*.{ts,tsx}"],
  ignores: ["**/*.test.{ts,tsx}", "**/three/ui/parts/**", "**/ui/design-system/**", "**/army/oath-pick-screen.ts"],
  plugins: { court: { rules: { icons } } },
  rules: { [COURT_ICON_RULE]: "error" },
};
