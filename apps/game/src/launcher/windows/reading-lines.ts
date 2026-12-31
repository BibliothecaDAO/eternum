import type { LegalBlock, LegalLine, LegalSection } from "@/shell/legal";
import { windowKit } from "@/three/game-ui/window-kit";
import { column, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

const NUMBER = 24;
const ABOVE = 6;
const BELOW = 8;

export const readingLines = (sections: readonly LegalSection[], follow: (address: string) => void): UiChildren =>
  sections.map(({ title, blocks }, index) =>
    column(
      [
        text(`${index + 1}. ${title}`, windowKit().look.type.heading, windowKit().look.tone.ink, {
          element: { tag: "h2" },
        }),
        ...blocks.map((block) => blockOf(block, follow)),
      ],
      { key: title, gap: 10, pad: [ABOVE, 0, BELOW, 0], element: { tag: "section", label: title } },
    ),
  );

const blockOf = (block: LegalBlock, follow: (address: string) => void): UiBox => {
  const partsOf = (line: LegalLine) =>
    line.map((part) =>
      typeof part === "object" && "href" in part && part.href.startsWith("/")
        ? { ...part, press: () => follow(part.href) }
        : part,
    );
  if ("line" in block) return windowKit().paragraph({ parts: partsOf(block.line) });
  if ("list" in block)
    return column(
      block.list.map((line) => windowKit().paragraph({ parts: partsOf(line), bullet: true })),
      { gap: 6, element: { tag: "ul" } },
    );
  return column(
    block.steps.map((line, index) =>
      row(
        [
          text(`${index + 1}.`, windowKit().look.type.strong, windowKit().look.tone.ink, { width: NUMBER }),
          { ...windowKit().paragraph({ parts: partsOf(line) }), grow: 1 },
        ],
        { element: { tag: "li" } },
      ),
    ),
    { gap: 6, element: { tag: "ol" } },
  );
};
