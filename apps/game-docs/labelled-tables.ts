interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

export const TABLE_BOX_CLASS = "docs-table";

const isElement = (node: HastNode, tagName: string) => node.type === "element" && node.tagName === tagName;

const descendants = (node: HastNode, tagName: string): HastNode[] =>
  (node.children ?? []).flatMap((child) => [
    ...(isElement(child, tagName) ? [child] : []),
    ...descendants(child, tagName),
  ]);

const textOf = (node: HastNode): string =>
  node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(textOf).join("");

function labelBodyCells(table: HastNode) {
  const labels = descendants(table, "th").map((header) => textOf(header).trim());
  for (const row of descendants(table, "tr"))
    descendants(row, "td").forEach((cell, column) => {
      cell.properties = { ...cell.properties, dataLabel: labels[column] };
    });
}

const boxed = (table: HastNode): HastNode => ({
  type: "element",
  tagName: "div",
  properties: { className: [TABLE_BOX_CLASS] },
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
