interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

const isElement = (node: HastNode, tagName: string) => node.type === "element" && node.tagName === tagName;

const descendants = (node: HastNode, tagName: string): HastNode[] =>
  (node.children ?? []).flatMap((child) => [
    ...(isElement(child, tagName) ? [child] : []),
    ...descendants(child, tagName),
  ]);

const textOf = (node: HastNode): string =>
  node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(textOf).join("");

const isPlainText = (header: HastNode): boolean =>
  (header.children ?? []).every((child) => child.type === "text" || (child.type === "element" && isPlainText(child)));

const labelReadFrom = (header: HastNode): HastNode => ({
  type: "element",
  tagName: "span",
  properties: { className: ["docs-cell-label"] },
  children: structuredClone(header.children ?? []),
});

function labelCell(cell: HastNode, header: HastNode) {
  if (isPlainText(header)) cell.properties = { ...cell.properties, dataLabel: textOf(header).trim() };
  else cell.children = [labelReadFrom(header), ...(cell.children ?? [])];
}

function labelBodyCells(table: HastNode) {
  const headers = descendants(table, "th");
  for (const row of descendants(table, "tr"))
    descendants(row, "td").forEach((cell, column) => {
      const header = headers[column];
      if (header) labelCell(cell, header);
    });
}

const boxed = (table: HastNode): HastNode => ({
  type: "element",
  tagName: "div",
  properties: { className: ["docs-table"] },
  children: [table],
});

function boxAndLabelTables(node: HastNode) {
  node.children = (node.children ?? []).map((child) => {
    if (!isElement(child, "table")) {
      boxAndLabelTables(child);
      return child;
    }
    labelBodyCells(child);
    return boxed(child);
  });
}

export const labelledTables = () => boxAndLabelTables;
