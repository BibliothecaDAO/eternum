import { readFileSync } from "node:fs";
import tseslint from "typescript-eslint";

export const INTERFACE_KIT_RULE = "interface-kit/composes-parts";
export const PRESS_ACTS_RULE = "interface-kit/press-acts";

const KIT = "apps/game/src/three/ui/**";
const PRESSED_SCREENS = [KIT, "apps/game/src/launcher/**", "apps/game/src/ui/features/frontier/frame/**"];
const GALLERY = "apps/game/src/lab/three-kit/**";
const FROM_KIT = /(^|\/)three\/ui\/|^\.\.?\/ui\//;
const REM_PX = 16;
const COLOUR_MAKERS = new Set(["blend", "colorOf", "fainter", "withAlpha"]);
const LETTERS = new Set(["family", "line", "size", "spacing", "weight"]);
const TEXT_ROLES = /^type$/i;
const FACES = new Set(["hover", "paint"]);
const ROOMS = new Set(["gap", "leastSidePad", "pad"]);
const DRAWN = /(Mesh|Material)$/;
const FRAMED_BY = ["box", "options"];
const PRESSED_TAGS = new Set(["a", "button"]);

const messages = {
  face: "A screen paints no plate of its own: use a part of the interface kit (src/three/ui), or give the kit the part that is missing.",
  frame:
    "A screen frames nothing by hand: use the kit's element that is already framed (panel, card, chip, notice, messageCard), or give the kit the one that is missing.",
  press:
    "A screen builds no button or link of its own: use the kit's button, iconButton, listRow or card, or give the kit the part that is missing.",
  colour: "A screen makes no colour of its own: name a tint or a tone of the interface kit's look.",
  letters: "A screen sets no letters of its own: use a text role of the interface kit's look (type.body, type.label).",
  room: "A screen's gaps and pads are steps of the spacing scale (SPACING in src/tokens.ts).",
  mesh: "A screen of the interface draws no mesh of its own: the kit's parts are drawn by src/three/ui.",
};

const nameOf = ({ key }) => key?.name ?? key?.value;
const calledName = ({ callee }) => callee.name ?? callee.property?.name;

const literalsIn = (node) =>
  node.type === "ConditionalExpression"
    ? [...literalsIn(node.consequent), ...literalsIn(node.alternate)]
    : [node.expression ?? node].filter(({ type }) => type === "Literal").map(({ value }) => value);

export const readSpacingSteps = (source = readFileSync(new URL("../src/tokens.ts", import.meta.url), "utf8")) => {
  const { ast } = tseslint.parser.parseForESLint(source);
  const scale = ast.body
    .flatMap(({ declaration }) => declaration?.declarations ?? [])
    .find(({ id }) => id.name === "SPACING")?.init;
  const steps = (scale?.expression ?? scale)?.properties ?? [];
  if (steps.length === 0) throw new Error("No spacing scale read from src/tokens.ts");
  return new Set(
    steps.map(({ value }) => parseFloat(value.value) * (String(value.value).endsWith("rem") ? REM_PX : 1)),
  );
};

const SPACING_STEPS = readSpacingSteps();

const isRoleTable = (node) => TEXT_ROLES.test(node.name ?? node.property?.name ?? "");
const spreadsRole = ({ type, argument }) =>
  type === "SpreadElement" && argument.type === "MemberExpression" && isRoleTable(argument.object);

const numbersIn = (node) => {
  if (node.type === "Literal") return typeof node.value === "number" ? [node] : [];
  if (node.type === "ArrayExpression") return node.elements.flatMap((element) => (element ? numbersIn(element) : []));
  if (node.type === "ConditionalExpression") return [...numbersIn(node.consequent), ...numbersIn(node.alternate)];
  return [];
};

const composesParts = {
  meta: { messages },
  create: (context) => {
    let readsKit = false;
    const hits = [];
    const hit = (node, messageId) => hits.push({ node, messageId });
    return {
      ImportDeclaration({ source }) {
        readsKit ||= FROM_KIT.test(source.value);
      },
      Property(node) {
        const name = nameOf(node);
        if (FACES.has(name)) hit(node, "face");
        if (LETTERS.has(name) && node.parent.properties.some(spreadsRole)) hit(node, "letters");
        if (name === "tag" && literalsIn(node.value).some((tag) => PRESSED_TAGS.has(tag))) hit(node, "press");
        if (ROOMS.has(name))
          for (const number of numbersIn(node.value)) if (!SPACING_STEPS.has(number.value)) hit(number, "room");
      },
      CallExpression(node) {
        if (COLOUR_MAKERS.has(node.callee.name)) hit(node, "colour");
        if (calledName(node) === "plate" && node.arguments.length <= FRAMED_BY.length) hit(node, "frame");
      },
      NewExpression(node) {
        if (DRAWN.test(node.callee.name ?? "")) hit(node, "mesh");
      },
      "Program:exit"() {
        if (readsKit) hits.forEach((found) => context.report(found));
      },
    };
  },
};

const BUTTONS = /^(bigButton|button|iconButton)$/;
const isHandedToAHook = ({ parent }) => parent.type === "CallExpression" && !BUTTONS.test(calledName(parent));
const doesNothing = ({ body }) =>
  body.type === "BlockStatement" ? body.body.length === 0 : body.type === "Identifier" && body.name === "undefined";

const pressActs = {
  meta: {
    messages: {
      empty:
        "A button never takes a press that does nothing: give button or bigButton null and it shows it waits, or null with disabled: true and it shows it is off; an iconButton is not drawn until it has something to do.",
      checksFirst:
        "A press that checks first does nothing when the check fails: check outside it, and hand the button null until there is something to do.",
    },
  },
  create: (context) => ({
    [`CallExpression:matches([callee.name=${BUTTONS}], [callee.property.name=${BUTTONS}]) ArrowFunctionExpression`](
      node,
    ) {
      if (doesNothing(node)) context.report({ node, messageId: "empty" });
    },
    "ArrowFunctionExpression[params.length=0] > LogicalExpression.body[operator='&&'][right.type='CallExpression']"(
      node,
    ) {
      if (!isHandedToAHook(node.parent)) context.report({ node, messageId: "checksFirst" });
    },
  }),
};

const INTERFACE_KIT = { rules: { "composes-parts": composesParts, "press-acts": pressActs } };

export const interfaceKitGuardConfigs = [
  {
    files: PRESSED_SCREENS.map((folder) => `${folder}/*.{ts,tsx}`),
    ignores: ["apps/game/src/**/*.test.{ts,tsx}"],
    plugins: { "interface-kit": INTERFACE_KIT },
    rules: { [PRESS_ACTS_RULE]: "error" },
  },
  {
    files: ["apps/game/src/**/*.{ts,tsx}"],
    ignores: [KIT, GALLERY, "apps/game/src/**/*.test.{ts,tsx}"],
    plugins: { "interface-kit": INTERFACE_KIT },
    rules: { [INTERFACE_KIT_RULE]: "error" },
  },
];
