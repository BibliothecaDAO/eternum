import appStyles from "@/index.css?raw";

export const installSelectionRules = () => {
  const style = document.createElement("style");
  style.textContent = [...appStyles.matchAll(/[^{}]*\{[^{}]*user-select[^{}]*\}/g)].map(([rule]) => rule).join("\n");
  document.head.append(style);
  return () => style.remove();
};

export const isSelectable = (element: Element) => getComputedStyle(element).getPropertyValue("user-select") === "text";
