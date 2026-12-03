import { describe, expect, it } from "vitest";

import { cardCapture } from "./card-image";

const drawnBox = (sizes: Record<string, string>, text?: string) => {
  const box = document.createElement("div");
  for (const [name, value] of Object.entries(sizes)) box.style.setProperty(name, value);
  if (text) box.append(text);
  return box;
};

describe("a card's capture", () => {
  it("lets every box holding text grow past the size the page drew it at, and leaves the card and boxes with no text as drawn", () => {
    const frozen = { width: "288px", height: "52px" };
    const card = drawnBox({ width: "1200px", height: "675px" });
    const column = drawnBox(frozen);
    const headline = drawnBox(frozen, "Camp cleared");
    const painting = drawnBox({ width: "300px", height: "300px" });
    column.append(headline, painting);
    card.append(column);

    cardCapture({ width: 1200, height: 675 }).onCloneNode(card);

    for (const box of [column, headline]) {
      expect(box.style.cssText).toBe("min-width: 288px; min-height: 52px;");
    }
    expect(painting.style.cssText).toBe("width: 300px; height: 300px;");
    expect(card.style.cssText).toBe("width: 1200px; height: 675px;");
  });
});
