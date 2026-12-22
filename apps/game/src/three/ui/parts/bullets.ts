import type { UiLook } from "../ui-look";
import { column, row, text, type UiBox } from "../ui-node";

const DOT = 5;

export const bulletsOf =
  ({ type, tone }: UiLook) =>
  (lines: readonly string[]): UiBox => {
    const dot = () =>
      column([column([], { width: DOT, height: DOT, paint: { fill: tone.muted, radius: DOT / 2 } })], {
        pad: [(type.body.line - DOT) / 2, 0, 0, DOT],
      });
    return column(
      lines.map((line) =>
        row([dot(), text(line, type.body, tone.muted, { shrink: true })], {
          key: line,
          gap: 10,
          align: "start",
          element: { tag: "li" },
        }),
      ),
      { gap: 4, element: { tag: "ul", attributes: { role: "list" } } },
    );
  };
