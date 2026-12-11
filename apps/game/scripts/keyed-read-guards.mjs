const WHOLE_TABLE_READ = new Set(["gameRows", "modelRows", "rowsForGame"]);
const MESSAGE =
  "One row is read by its key, fold.keyedRow(model, keys) (apps/herald/src/world-fold.ts): a find over gameRows or modelRows copies every row of the table for one, and the site route held Herald's loop 1 to 1.7 s that way.";

const calledName = (callee) =>
  callee.type === "Identifier" ? callee.name : callee.type === "MemberExpression" ? callee.property.name : undefined;

const findsInWholeTable = (node) =>
  node.callee.type === "MemberExpression" &&
  node.callee.property.name === "find" &&
  node.callee.object.type === "CallExpression" &&
  WHOLE_TABLE_READ.has(calledName(node.callee.object.callee));

const keyedRead = {
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    CallExpression(node) {
      if (findsInWholeTable(node)) context.report({ node, message: MESSAGE });
    },
  }),
};

export const keyedReadGuardConfigs = [
  {
    files: ["apps/herald/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    plugins: { "keyed-read": { rules: { "by-key": keyedRead } } },
    rules: { "keyed-read/by-key": "error" },
  },
];
