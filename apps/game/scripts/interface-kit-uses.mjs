import tseslint from "typescript-eslint";

const KIT_MODULE = /(^|\/)three\/ui\/ui-kit$|^\.\.?\/ui\/ui-kit$/;
const NO_SCREEN = /\.test\.tsx?$|^apps\/game\/src\/(three\/ui|lab|testing|shell\/lab|ui\/features\/debug)\//;

export const SINGLE_USES = {
  menu: {
    comparedWith: "list",
    reason: "Chat suggestions keep focus in the composer while an active option follows the arrow keys",
  },
  hexagon: { comparedWith: "panel", reason: "The minimap's ground is hexagons; a panel has four corners" },
  mapMark: { comparedWith: "mark", reason: "The minimap's marks scale with the map; a mark has fixed sizes" },
  messageCard: {
    comparedWith: "frame",
    reason: "Every message goes through one caller, launcher/windows/message-card",
  },
  chatFrame: {
    comparedWith: "frame",
    reason: "Chat keeps its composer in place while messages scroll to the latest",
  },
  speech: { comparedWith: "listRow", reason: "A player's words hold buttons of their own; a list's row is one press" },
  tree: { comparedWith: "list", reason: "Research alone draws lines from a card to the cards it opens" },
  shelf: { comparedWith: "list", reason: "Skins' row of cards slides sideways; a list's rows stand downward" },
  placeBar: { comparedWith: "tabs", reason: "On phones the launcher links to other places around Home" },
};

const nodesOf = function* (node) {
  if (typeof node?.type !== "string") return;
  yield node;
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent") continue;
    for (const child of Array.isArray(value) ? value : [value]) yield* nodesOf(child);
  }
};
const parsed = (source, path) => [
  ...nodesOf(tseslint.parser.parseForESLint(source, { ecmaFeatures: { jsx: path.endsWith("x") } }).ast),
];
const unwrapped = (node) => (node?.type?.startsWith("TS") && node.expression ? unwrapped(node.expression) : node);
const nameOf = (key) => key?.name ?? key?.value;
const pairsOf = (pattern) =>
  pattern.properties
    .filter(({ type }) => type === "Property")
    .map(({ key, value }) => ({ name: nameOf(key), as: value.name }));

const kitElementsIn = (gallery) => {
  const table = parsed(gallery, "gallery.ts").find(
    ({ type, id }) => type === "VariableDeclarator" && id.name === "GALLERY",
  );
  const names = (unwrapped(table?.init)?.properties ?? []).map(({ key }) => nameOf(key));
  if (names.length === 0) throw new Error("No kit element read from the kit's gallery");
  return names;
};

const kitExportsIn = (kit) => {
  const drawn = parsed(kit, "ui-kit.ts").find(
    ({ type, id, init }) => type === "VariableDeclarator" && id.type === "ObjectPattern" && init?.name === "APP_KIT",
  );
  if (!drawn) throw new Error("No kit exports read from APP_KIT");
  return new Map(pairsOf(drawn.id).map(({ name, as }) => [as, name]));
};

const elementsUsedIn = (source, path, kitExports) => {
  if (!source.includes("ui-kit") && !source.includes("window-kit")) return [];
  const nodes = parsed(source, path);
  const imported = nodes
    .filter((node) => node.type === "ImportDeclaration" && KIT_MODULE.test(node.source.value))
    .flatMap(({ specifiers }) => specifiers.map(({ imported: from }) => kitExports.get(nameOf(from))));
  const isKitCall = (node) =>
    node?.type === "CallExpression" && (node.callee.name === "kitOf" || node.callee.name === "windowKit");
  const held = nodes.filter(({ type, init }) => type === "VariableDeclarator" && isKitCall(init));
  const kits = new Set(held.map(({ id }) => id.name));
  const opened = held.flatMap(({ id }) => (id.type === "ObjectPattern" ? pairsOf(id).map(({ name }) => name) : []));
  const reached = nodes
    .filter(({ type, object }) => type === "MemberExpression" && (isKitCall(object) || kits.has(object.name)))
    .map(({ property }) => nameOf(property));
  return [...imported, ...opened, ...reached];
};

export const kitUses = ({ gallery, kit, screens }) => {
  const kitExports = kitExportsIn(kit);
  const uses = new Map(kitElementsIn(gallery).map((element) => [element, []]));
  for (const { path, source } of screens.filter((screen) => !NO_SCREEN.test(screen.path)))
    for (const element of new Set(elementsUsedIn(source, path, kitExports))) uses.get(element)?.push(path);
  return uses;
};

export const loneElements = (uses, { allowed, standing }) =>
  [...uses].flatMap(([element, screens]) => {
    const reason = allowed[element];
    if (reason && screens.length > 1)
      return [`${element}: ${screens.length} screens use it now, take it off SINGLE_USES`];
    if (standing.includes(element) && screens.length > 1)
      return [`${element}: ${screens.length} screens use it now, take it off interface-kit-lone-elements.json`];
    if (reason && !uses.has(reason.comparedWith))
      return [`${element}: its SINGLE_USES line compares it with ${reason.comparedWith}, which is no kit element`];
    if (screens.length > 1 || (reason && screens.length === 1) || standing.includes(element)) return [];
    const where = screens.length === 0 ? "no screen uses it" : `only ${screens[0]} uses it`;
    return [`${element}: ${where}. Make it an option of an element that exists, or ask the kit's owner`];
  });

export const stillLone = (uses, standing) =>
  standing.filter((element) => uses.has(element) && uses.get(element).length < 2);
