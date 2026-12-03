import appStyles from "@/index.css?raw";

export const installSelectionRules = () => {
  const style = document.createElement("style");
  style.textContent = [...appStyles.matchAll(/[^{}]*\{[^{}]*user-select[^{}]*\}/g)].map(([rule]) => rule).join("\n");
  document.head.append(style);
  return () => style.remove();
};

export const isSelectable = (element: Element) => getComputedStyle(element).getPropertyValue("user-select") === "text";

const kindOf = (element: Element): string => {
  const own = element
    .getAttributeNames()
    .reduce(
      (kind, name) => (name === "class" ? `${kind}.${element.getAttribute("class")}` : `${kind}[${name}]`),
      element.tagName,
    );
  return element.parentElement ? `${kindOf(element.parentElement)} > ${own}` : own;
};

export const oneOfEachKind = (elements: readonly Element[]): Element[] => [
  ...new Map(elements.map((element) => [kindOf(element), element] as const)).values(),
];
