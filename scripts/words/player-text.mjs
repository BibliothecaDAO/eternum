import ts from "typescript";

export const NOT_PLAYER_FILES =
  /\.(test|spec)\.[cm]?[jt]sx?$|\.d\.ts$|\/(debug|lab|__fixtures__|gym|benchmark|perf)\/|diagnostics|instrumentation|monitoring|flight-trace|stats-recorder|fixture|-regression\.ts$|\/three\/characters\//;

export const VISIBLE_ATTRIBUTES =
  /^(title|aria-label|ariaLabel|aria-description|label|placeholder|alt|tooltip|tip|data-tip|description|heading|subtitle|caption|message|hint|detail)$/;

export const VISIBLE_KEYS =
  /^(label|ariaLabel|title|text|description|message|tooltip|heading|subtitle|caption|hint|summary|detail|line|reason)$/;

const CODE_ATTRIBUTES =
  /^(className|class|style|key|id|type|href|src|to|role|name|data-(?!tip$)[\w-]+|htmlFor|target|rel)$/;

const CODE_CALLS =
  /^(cn|clsx|classNames|twMerge|cva|require|import|querySelector\w*|getElementById|addEventListener|console\.\w+)$/;

const LOG_CALL = /^(console\.\w+|verboseLog|trace\w*|logger\.\w+)$/;

const CODE_TOKEN =
  /^(?:(?:@\/|\.\.?\/|\/)[\w.$/:-]*|\.[a-z0-9]{1,6}|[a-z0-9_$-]+(?:[_./:][a-z0-9_$-]+)+|[a-z0-9]+-[a-z0-9-]+)$/;

const ERROR_CONSTRUCTOR = /Error$/;

export const calleeName = (call) => {
  const expression = call.expression;
  if (expression.kind === ts.SyntaxKind.ImportKeyword) return "import";
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) {
    const owner = ts.isIdentifier(expression.expression) ? `${expression.expression.text}.` : "";
    return `${owner}${expression.name.text}`;
  }
  return "";
};

export const templateText = (node) =>
  node.head.text + node.templateSpans.map((span) => `7${span.literal.text}`).join("");

const RATE_TAIL = /^\/(?:h|hr|min|m|s|sec)$/;

const endsInARate = (template) => RATE_TAIL.test(template.templateSpans.at(-1).literal.text);

export const isCodeTemplate = (template) =>
  !endsInARate(template) &&
  [template.head.text, ...template.templateSpans.map((span) => span.literal.text)].every(
    (piece) => piece === "" || CODE_TOKEN.test(piece),
  );

const isInsideCodeTemplate = (node) => {
  for (let up = node.parent; up && !ts.isSourceFile(up); up = up.parent) {
    if (ts.isTemplateSpan(up) && isCodeTemplate(up.parent)) return true;
    if (ts.isBlock(up)) break;
  }
  return false;
};

export const isCodeString = (node, { checkCodeTokens = false } = {}) => {
  const parent = node.parent;
  if (!parent) return true;
  const isSimpleLiteral = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
  if (isSimpleLiteral && !checkCodeTokens && CODE_TOKEN.test(node.text)) return true;
  if (isSimpleLiteral && isInsideCodeTemplate(node)) return true;
  if (
    ts.isCallExpression(parent) &&
    parent.arguments[0] === node &&
    /^(message|originalMessage|otherForms)$/.test(calleeName(parent)) &&
    /^[\w-]+\./.test(ts.isTemplateExpression(node) ? node.head.text : node.text)
  )
    return true;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isExternalModuleReference(parent))
    return true;
  if (ts.isLiteralTypeNode(parent) || (ts.isPropertyAssignment(parent) && parent.name === node)) return true;
  if (ts.isElementAccessExpression(parent) || ts.isCaseClause(parent)) return true;
  if (ts.isBinaryExpression(parent) && /=== |!== |== |!= /.test(` ${parent.operatorToken.getText()} `)) return true;
  if (ts.isJsxAttribute(parent) || (ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent))) {
    const attribute = ts.isJsxAttribute(parent) ? parent : parent.parent;
    return CODE_ATTRIBUTES.test(attribute.name.getText());
  }
  for (let up = parent; up; up = up.parent) {
    if (ts.isCallExpression(up) && CODE_CALLS.test(calleeName(up))) return true;
    if (ts.isNewExpression(up) && calleeName(up) === "RegExp") return true;
    if (ts.isJsxAttribute(up)) return CODE_ATTRIBUTES.test(up.name.getText());
    if (ts.isBlock(up) || ts.isSourceFile(up)) break;
  }
  return false;
};

export const inConsole = (node) => {
  for (let up = node.parent; up && !ts.isSourceFile(up); up = up.parent) {
    if (ts.isCallExpression(up) && LOG_CALL.test(calleeName(up))) return true;
  }
  return false;
};

export const inDiagnostic = (node) => {
  if (inConsole(node)) return true;
  for (let up = node.parent; up && !ts.isSourceFile(up); up = up.parent) {
    if (ts.isThrowStatement(up)) return true;
    if (ts.isNewExpression(up) && ERROR_CONSTRUCTOR.test(up.expression.getText())) return true;
  }
  return false;
};

const TEXT_NAME = /(?:Label|Name|Text|Title|Line|Words?|Copy|Message)$/;

const NOTICE_CALL = /^toast(\.\w+)?$/;

const passesThrough = (up, child) =>
  (ts.isBinaryExpression(up) && /^(\+|\?\?|\|\|)$/.test(up.operatorToken.getText())) ||
  (ts.isConditionalExpression(up) && up.condition !== child) ||
  ts.isParenthesizedExpression(up) ||
  ts.isAsExpression(up) ||
  ts.isNonNullExpression(up);

const readingSite = (node) => {
  let child = node;
  let up = node.parent;
  while (up && !ts.isSourceFile(up) && passesThrough(up, child)) {
    child = up;
    up = up.parent;
  }
  return up && !ts.isSourceFile(up) ? { up, child } : undefined;
};

export const namedFunction = (node) =>
  (ts.isFunctionDeclaration(node) && node.name?.text) ||
  (ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer &&
    (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
    node.name.text) ||
  undefined;

const enclosingFunctionName = (node) => {
  for (let up = node.parent; up && !ts.isSourceFile(up); up = up.parent) {
    if (ts.isFunctionDeclaration(up) || ts.isArrowFunction(up) || ts.isFunctionExpression(up))
      return ts.isFunctionDeclaration(up) ? up.name?.text : namedFunction(up.parent);
  }
  return undefined;
};

export const readsAsText = (node) => {
  const site = readingSite(node);
  if (!site) return false;
  const { up, child } = site;
  if (ts.isJsxExpression(up))
    return ts.isJsxAttribute(up.parent) ? VISIBLE_ATTRIBUTES.test(up.parent.name.getText()) : true;
  if (ts.isJsxAttribute(up)) return VISIBLE_ATTRIBUTES.test(up.name.getText());
  if (ts.isTemplateSpan(up)) return !isCodeTemplate(up.parent) && !isCodeString(up.parent);
  if (ts.isPropertyAssignment(up)) return up.initializer === child && VISIBLE_KEYS.test(up.name.getText());
  if (ts.isVariableDeclaration(up)) return up.initializer === child && TEXT_NAME.test(up.name.getText());
  if (ts.isReturnStatement(up) || (ts.isArrowFunction(up) && up.body === child)) {
    const fn = ts.isReturnStatement(up) ? enclosingFunctionName(up) : namedFunction(up.parent);
    return TEXT_NAME.test(fn ?? "");
  }
  return false;
};

const isNoticeArgument = (node) => {
  const site = readingSite(node);
  return (
    site !== undefined &&
    ts.isCallExpression(site.up) &&
    NOTICE_CALL.test(calleeName(site.up)) &&
    site.up.arguments.includes(site.child)
  );
};

const isShownSite = (node) => ts.isJsxText(node) || readsAsText(node) || isNoticeArgument(node);

const initializedName = (node) => {
  const site = readingSite(node);
  return site &&
    ts.isVariableDeclaration(site.up) &&
    site.up.initializer === site.child &&
    ts.isIdentifier(site.up.name)
    ? site.up.name.text
    : undefined;
};

export const playerTextOf = (node, { checkCodeTokens = false } = {}) => {
  if (ts.isJsxText(node)) {
    const text = node.text.trim();
    return text || null;
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return !isCodeString(node, { checkCodeTokens }) && !inDiagnostic(node) ? node.text : null;
  }
  if (ts.isTemplateExpression(node)) {
    return !isCodeString(node, { checkCodeTokens }) && !isCodeTemplate(node) && !inDiagnostic(node)
      ? templateText(node)
      : null;
  }
  return null;
};

const parse = (source, fileName) =>
  ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? 4 : 3);

const playerTexts = (file, options) => {
  const texts = [];
  const visit = (node) => {
    const text = playerTextOf(node, options);
    if (text !== null) texts.push({ node, text });
    ts.forEachChild(node, visit);
  };
  visit(file);
  return texts;
};

const positionOf = (file, node) => {
  const pos = file.getLineAndCharacterOfPosition(node.getStart(file));
  return { line: pos.line + 1, column: pos.character };
};

export const scanPlayerText = (source, fileName, rules, { checkCodeTokens = false } = {}) => {
  const file = parse(source, fileName);
  return playerTexts(file, { checkCodeTokens }).flatMap(({ node, text }) => {
    const rule = rules.find((each) => (each.pattern ?? each.forbidden)?.test(text));
    return rule ? [{ rule, ...positionOf(file, node), text: text.slice(0, 120) }] : [];
  });
};

export const findShownText = (source, fileName) => {
  const file = parse(source, fileName);
  const texts = playerTexts(file);
  const shownNames = new Set();
  const collectShownNames = (node) => {
    if (ts.isIdentifier(node) && isShownSite(node)) shownNames.add(node.text);
    ts.forEachChild(node, collectShownNames);
  };
  collectShownNames(file);
  return texts
    .filter(({ node }) => isShownSite(node) || shownNames.has(initializedName(node)))
    .map(({ node, text }) => ({ text, typed: !ts.isJsxText(node), ...positionOf(file, node) }));
};
