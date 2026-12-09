import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { aspects } from "@bibliothecadao/types";
import { ASPECT_HEX } from "@/tokens";

const SRC = join(__dirname, "../../..");

const SURFACE_ROOTS = [
  "ui/features/social/realtime-chat/ui",
  "ui/features/event-feed",
  "ui/features/news-headlines",
  "ui/features/frontier",
  "shell",
] as const;

const ASPECT_NAME_TAG = "HudAspectName";
const VISIBLE_TEXT_ATTRS = new Set(["title"]);
const IGNORED_COMPONENTS = new Set([
  "HudAspectName",
  "HudButton",
  "HudChip",
  "HudPill",
  "HudPortrait",
  "HudSheet",
  "AppPortrait",
  "PlayerSeatMark",
  "VisitFoot",
]);

interface ScopeTaint {
  values: Set<string>;
  functions: Set<string>;
  collections: Set<string>;
}

const cloneScope = (scope: ScopeTaint): ScopeTaint => ({
  values: new Set(scope.values),
  functions: new Set(scope.functions),
  collections: new Set(scope.collections),
});

const isPlayerNameCall = (node: ts.Expression, scope: ScopeTaint): boolean => {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  if (ts.isIdentifier(callee)) {
    return (
      callee.text === "usePlayerDisplayName" || callee.text === "usePlayerName" || scope.functions.has(callee.text)
    );
  }
  if (ts.isPropertyAccessExpression(callee)) {
    const object = callee.expression.getText();
    return (
      (callee.name.text === "nameOf" && object === "people") || (callee.name.text === "text" && object === "names")
    );
  }
  return false;
};

const isPlayerNameCollectionExpr = (expr: ts.Expression, scope: ScopeTaint): boolean => {
  const inner = unwrapExpr(expr);
  if (ts.isIdentifier(inner)) return scope.collections.has(inner.text);
  if (ts.isCallExpression(inner)) {
    const callee = inner.expression;
    if (ts.isIdentifier(callee) && callee.text === "mentionChoices") return true;
    if (ts.isPropertyAccessExpression(callee) && (callee.name.text === "keys" || callee.name.text === "values")) {
      return isPlayerNameCollectionExpr(callee.expression, scope);
    }
  }
  if (ts.isNewExpression(inner) && ts.isIdentifier(inner.expression) && inner.expression.text === "Map") {
    return (inner.arguments ?? []).some((arg) => isPlayerNameCollectionExpr(arg, scope));
  }
  if (ts.isConditionalExpression(inner)) {
    return isPlayerNameCollectionExpr(inner.whenTrue, scope) || isPlayerNameCollectionExpr(inner.whenFalse, scope);
  }
  if (ts.isBinaryExpression(inner)) {
    return isPlayerNameCollectionExpr(inner.left, scope) || isPlayerNameCollectionExpr(inner.right, scope);
  }
  if (ts.isPropertyAccessExpression(inner)) {
    return isPlayerNameCollectionExpr(inner.expression, scope);
  }
  return false;
};

const isDirectPlayerNameExpr = (expr: ts.Expression, scope: ScopeTaint): boolean => {
  if (isPlayerNameCall(expr, scope)) return true;
  if (ts.isPropertyAccessExpression(expr)) {
    const text = expr.getText();
    return (
      text === "guard.owner" ||
      text === "slot.owner" ||
      text === "run.name" ||
      text === "quote.name" ||
      text === "replying.name"
    );
  }
  return false;
};

const unwrapExpr = (expr: ts.Expression): ts.Expression => {
  if (ts.isParenthesizedExpression(expr)) return unwrapExpr(expr.expression);
  if (ts.isNonNullExpression(expr)) return unwrapExpr(expr.expression);
  if (ts.isAsExpression(expr)) return unwrapExpr(expr.expression);
  return expr;
};

const derivesFromPlayerName = (expr: ts.Expression, scope: ScopeTaint): boolean => {
  const inner = unwrapExpr(expr);
  if (isDirectPlayerNameExpr(inner, scope)) return true;
  if (ts.isIdentifier(inner)) return scope.values.has(inner.text);
  if (ts.isPropertyAccessExpression(inner) && ts.isIdentifier(inner.expression)) {
    return scope.values.has(inner.expression.text) && inner.name.text === "text";
  }
  if (ts.isTemplateExpression(inner)) {
    return inner.templateSpans.some((span) => derivesFromPlayerName(span.expression, scope));
  }
  if (ts.isBinaryExpression(inner)) {
    return derivesFromPlayerName(inner.left, scope) || derivesFromPlayerName(inner.right, scope);
  }
  if (ts.isConditionalExpression(inner)) {
    return derivesFromPlayerName(inner.whenTrue, scope) || derivesFromPlayerName(inner.whenFalse, scope);
  }
  return false;
};

const functionReturnsPlayerName = (
  fn: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration,
  scope: ScopeTaint,
): boolean => {
  if (!fn.body) return false;
  if (!ts.isBlock(fn.body)) return derivesFromPlayerName(fn.body, scope);
  let returnsName = false;
  const visit = (node: ts.Node) => {
    if (returnsName) return;
    if (node !== fn && (ts.isFunctionLike(node) || ts.isClassLike(node))) return;
    if (ts.isReturnStatement(node) && node.expression && derivesFromPlayerName(node.expression, scope)) {
      returnsName = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(fn.body);
  return returnsName;
};

const enclosingJsxContext = (node: ts.Node): string | null => {
  let cursor: ts.Node | undefined = node.parent;
  while (cursor) {
    if (ts.isJsxAttribute(cursor)) {
      const attrName = cursor.name.getText();
      return VISIBLE_TEXT_ATTRS.has(attrName) ? `${attrName}=` : null;
    }
    if (ts.isJsxElement(cursor)) return cursor.openingElement.tagName.getText();
    if (ts.isJsxFragment(cursor)) return "<>";
    cursor = cursor.parent;
  }
  return null;
};

const isUnavailablePlaceholder = (node: ts.Node): boolean => {
  let cursor: ts.Node | undefined = node.parent;
  while (cursor) {
    if (ts.isJsxElement(cursor)) {
      const attrs = cursor.openingElement.attributes.properties;
      return attrs.some((prop) => {
        if (!ts.isJsxAttribute(prop) || prop.name.getText() !== "aria-label" || !prop.initializer) return false;
        const text = prop.initializer.getText();
        return text.includes("words.nameUnavailable") || text.includes("words.nameWaiting");
      });
    }
    cursor = cursor.parent;
  }
  return false;
};

const componentNameOf = (fn: ts.Node): string | null => {
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) && fn.name) return fn.name.text;
  if (ts.isArrowFunction(fn) && ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) {
    return fn.parent.name.text;
  }
  return null;
};

const seedParamBindings = (
  fn: ts.SignatureDeclaration,
  componentName: string | null,
  taintedProps: ReadonlySet<string>,
  taintedCollectionProps: ReadonlySet<string>,
  scope: ScopeTaint,
) => {
  if (
    ts.isCallExpression(fn.parent) &&
    ts.isPropertyAccessExpression(fn.parent.expression) &&
    fn.parent.expression.name.text === "map" &&
    isPlayerNameCollectionExpr(fn.parent.expression.expression, scope) &&
    fn.parameters.length > 0 &&
    ts.isIdentifier(fn.parameters[0]!.name)
  ) {
    scope.values.add(fn.parameters[0]!.name.text);
  }
  if (!componentName || fn.parameters.length === 0) return;
  const first = fn.parameters[0]!.name;
  if (ts.isObjectBindingPattern(first)) {
    for (const element of first.elements) {
      if (!ts.isIdentifier(element.name)) continue;
      const propName = element.propertyName ? element.propertyName.getText() : element.name.text;
      const key = `${componentName}.${propName}`;
      if (taintedProps.has(key)) scope.values.add(element.name.text);
      if (taintedCollectionProps.has(key)) scope.collections.add(element.name.text);
    }
  }
};

const collectLocalBindings = (fn: ts.Node, scope: ScopeTaint) => {
  const visit = (node: ts.Node) => {
    if (node !== fn && (ts.isFunctionLike(node) || ts.isClassLike(node))) {
      if (ts.isFunctionDeclaration(node) && node.name && functionReturnsPlayerName(node, scope)) {
        scope.functions.add(node.name.text);
      }
      return;
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const init = unwrapExpr(node.initializer);
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
        if (functionReturnsPlayerName(init, scope)) scope.functions.add(node.name.text);
      } else {
        if (derivesFromPlayerName(init, scope)) scope.values.add(node.name.text);
        if (isPlayerNameCollectionExpr(init, scope)) scope.collections.add(node.name.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(fn);
};

interface ParsedFile {
  filename: string;
  sf: ts.SourceFile;
}

const findUncoloredPlayerNamesAcross = (files: readonly { filename: string; source: string }[]): string[] => {
  const parsed: ParsedFile[] = files.map(({ filename, source }) => ({
    filename,
    sf: ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX),
  }));

  const taintedProps = new Set<string>();
  const taintedCollectionProps = new Set<string>(["MessageComposer.mentions"]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const { sf } of parsed) {
      const scanCalls = (fn: ts.Node, outer: ScopeTaint) => {
        const scope = cloneScope(outer);
        if (ts.isFunctionLike(fn)) {
          seedParamBindings(fn, componentNameOf(fn), taintedProps, taintedCollectionProps, scope);
        }
        collectLocalBindings(fn, scope);

        const visit = (node: ts.Node) => {
          if (node !== fn && (ts.isFunctionLike(node) || ts.isClassLike(node))) {
            scanCalls(node, scope);
            return;
          }
          if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
            const tag = node.tagName.getText(sf);
            if (/^[A-Z]/.test(tag) && !IGNORED_COMPONENTS.has(tag)) {
              for (const prop of node.attributes.properties) {
                if (!ts.isJsxAttribute(prop) || !prop.initializer || !ts.isJsxExpression(prop.initializer)) continue;
                if (!prop.initializer.expression) continue;
                const key = `${tag}.${prop.name.getText(sf)}`;
                if (derivesFromPlayerName(prop.initializer.expression, scope) && !taintedProps.has(key)) {
                  taintedProps.add(key);
                  grew = true;
                }
                if (
                  isPlayerNameCollectionExpr(prop.initializer.expression, scope) &&
                  !taintedCollectionProps.has(key)
                ) {
                  taintedCollectionProps.add(key);
                  grew = true;
                }
              }
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(fn);
      };
      scanCalls(sf, { values: new Set(), functions: new Set(), collections: new Set() });
    }
  }

  const violations: string[] = [];
  for (const { filename, sf } of parsed) {
    const checkFunction = (fn: ts.Node, outer: ScopeTaint) => {
      const scope = cloneScope(outer);
      if (ts.isFunctionLike(fn)) {
        seedParamBindings(fn, componentNameOf(fn), taintedProps, taintedCollectionProps, scope);
      }
      collectLocalBindings(fn, scope);

      const scanJsx = (node: ts.Node) => {
        if (node !== fn && (ts.isFunctionLike(node) || ts.isClassLike(node))) {
          checkFunction(node, scope);
          return;
        }
        if (ts.isJsxExpression(node) && node.expression) {
          const tag = enclosingJsxContext(node);
          if (
            tag !== null &&
            tag !== ASPECT_NAME_TAG &&
            derivesFromPlayerName(node.expression, scope) &&
            !isUnavailablePlaceholder(node)
          ) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            violations.push(`${filename}:${line + 1} renders ${node.expression.getText(sf)} inside <${tag}>`);
          }
        }
        if (
          ts.isPropertyAssignment(node) &&
          ts.isIdentifier(node.name) &&
          node.name.text === "label" &&
          derivesFromPlayerName(node.initializer, scope)
        ) {
          let cursor: ts.Node | undefined = node.parent;
          while (cursor) {
            if (ts.isJsxAttribute(cursor) && cursor.name.getText(sf) === "items") {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              violations.push(`${filename}:${line + 1} renders ${node.initializer.getText(sf)} in menu item label`);
              break;
            }
            cursor = cursor.parent;
          }
        }
        ts.forEachChild(node, scanJsx);
      };
      scanJsx(fn);
    };
    checkFunction(sf, { values: new Set(), functions: new Set(), collections: new Set() });
  }
  return violations;
};

const collectSurfaceTsx = (dir: string): string[] => {
  const results: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "lab" || name === "debug" || name === "node_modules") continue;
      results.push(...collectSurfaceTsx(full));
      continue;
    }
    if (name.endsWith(".tsx") && !name.endsWith(".test.tsx")) results.push(full);
  }
  return results;
};

describe("player-name Aspect color surface guard", () => {
  const surfaceFiles = SURFACE_ROOTS.flatMap((root) => collectSurfaceTsx(join(SRC, root)));

  it("ensures no JSX expression in any chat, feed, headline, leaderboard, Deep, or shell surface renders a player name outside HudAspectName", () => {
    const files = surfaceFiles.map((file) => ({
      filename: relative(SRC, file).replace(/\\/g, "/"),
      source: readFileSync(file, "utf8"),
    }));
    expect(findUncoloredPlayerNamesAcross(files)).toEqual([]);
  });

  it("forbids hand-copied Aspect hex literals in player-name UI surfaces", () => {
    const hexes = aspects.map(({ id }) => ASPECT_HEX[id].toLowerCase());
    const offenders: string[] = [];
    for (const file of surfaceFiles) {
      const rel = relative(SRC, file).replace(/\\/g, "/");
      const source = readFileSync(file, "utf8").toLowerCase();
      for (const hex of hexes) {
        if (source.includes(hex)) offenders.push(`${rel}:${hex}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("catches uncolored player names across sibling components, props, templates, wrappers, conditionals, and mention menus", () => {
    expect(
      findUncoloredPlayerNamesAcross([
        {
          filename: "mixed.tsx",
          source: `
            export const Good = ({ player }: { player: string }) => <LordName account={player} />;
            export const BadChip = ({ player }: { player: string }) => {
              const name = usePlayerDisplayName(player) ?? "—";
              return <span className="truncate">{name}</span>;
            };
          `,
        },
      ]),
    ).toEqual(["mixed.tsx:5 renders name inside <span>"]);

    expect(
      findUncoloredPlayerNamesAcross([
        {
          filename: "chat-parent.tsx",
          source: `
            export const Panel = ({ people, id }: { people: { nameOf: (id: string) => string }; id: string }) => {
              const senderName = people.nameOf(id);
              return <PlayerCard name={senderName} />;
            };
          `,
        },
        {
          filename: "player-card.tsx",
          source: `export const PlayerCard = ({ name }: { name: string }) => <p>{name}</p>;`,
        },
      ]),
    ).toEqual(["player-card.tsx:1 renders name inside <p>"]);

    expect(
      findUncoloredPlayerNamesAcross([
        {
          filename: "template-and-wrapper.tsx",
          source: `
            export const BadWrapped = ({ people, id }: { people: { nameOf: (id: string) => string }; id: string }) => {
              const nameOf = (who: string) => people.nameOf(who);
              const name = nameOf(id);
              return <div><span>{nameOf(id)}</span><span>{\`\${name} joined\`}</span></div>;
            };
          `,
        },
      ]),
    ).toEqual([
      "template-and-wrapper.tsx:5 renders nameOf(id) inside <span>",
      "template-and-wrapper.tsx:5 renders `${name} joined` inside <span>",
    ]);

    expect(
      findUncoloredPlayerNamesAcross([
        {
          filename: "mention-menu.tsx",
          source: `
            export const MessageComposer = ({ mentions }: { mentions: { name: string }[] }) => {
              const choices = mentionChoices(mentions, "");
              return <HudMenu items={choices.map((name) => ({ label: name }))} />;
            };
          `,
        },
      ]),
    ).toEqual(["mention-menu.tsx:4 renders name in menu item label"]);

    expect(
      findUncoloredPlayerNamesAcross([
        {
          filename: "rival-skip.tsx",
          source: `
            export const BadBranch = ({ people, id, own, aspect }: { people: { nameOf: (id: string) => string }; id: string; own: boolean; aspect: number | null }) => {
              const name = people.nameOf(id);
              return own ? <HudAspectName aspect={aspect}>{name}</HudAspectName> : <span>{name}</span>;
            };
          `,
        },
      ]),
    ).toEqual(["rival-skip.tsx:4 renders name inside <span>"]);
  });
});
