import { cardCapture, heldStill, holdsText, type CardSize } from "@/utils/card-image";
import { lateLoads } from "@/utils/late-loads";

export interface TextFault {
  text: string;
  fault: string;
}

interface TextBox {
  text: string;
  box: DOMRect;
  lines: number;
  lineHeight: number;
  element: Element;
}

const TOLERANCE_PX = 1;
const METRIC_DRIFT = "0.04em";

const drifted = (size: CardSize) => {
  const capture = cardCapture(size);
  return {
    ...capture,
    onCloneEachNode: (cloned: Node) => {
      if (!holdsText(cloned)) return;
      cloned.style.letterSpacing = `calc(${cloned.style.letterSpacing || "0px"} + ${METRIC_DRIFT})`;
    },
  };
};

export async function cardTextFaults(card: HTMLElement, size: CardSize): Promise<TextFault[]> {
  const { domToForeignObjectSvg } = await lateLoads.load(() => import("modern-screenshot"));
  const drawing = await heldStill(card, () => domToForeignObjectSvg(card, drifted(size)));
  const stage = document.body.appendChild(document.createElement("div"));
  stage.style.cssText = "position: fixed; inset: 0 auto auto 0; opacity: 0; pointer-events: none";
  stage.appendChild(drawing);
  try {
    const boxes = [...drawing.querySelectorAll("*")].filter(holdsText).map(textBox);
    return [...boxes.flatMap(spills), ...overlaps(boxes)];
  } finally {
    stage.remove();
  }
}

function textBox(element: Element): TextBox {
  const tops = new Set(
    [...element.childNodes]
      .filter((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
      .flatMap((child) => {
        const range = document.createRange();
        range.selectNodeContents(child);
        return [...range.getClientRects()].filter(({ height }) => height > 0).map(({ top }) => Math.round(top));
      }),
  );
  const style = getComputedStyle(element);
  const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
  return {
    text: element.textContent!.trim(),
    box: element.getBoundingClientRect(),
    lines: tops.size,
    lineHeight,
    element,
  };
}

const spills = ({ text, box, lines, lineHeight }: TextBox): TextFault[] =>
  lines * lineHeight > box.height + lineHeight / 2
    ? [{ text, fault: `${lines} lines spill out of a box ${Math.round(box.height)}px high` }]
    : [];

function overlaps(boxes: TextBox[]): TextFault[] {
  const faults: TextFault[] = [];
  boxes.forEach((first, index) =>
    boxes.slice(index + 1).forEach((second) => {
      if (first.element.contains(second.element) || second.element.contains(first.element)) return;
      if (intersect(first.box, second.box)) faults.push({ text: first.text, fault: `drawn over "${second.text}"` });
    }),
  );
  return faults;
}

const intersect = (a: DOMRect, b: DOMRect): boolean =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE_PX &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE_PX;
