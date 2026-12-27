import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode, type UiTextStyle } from "../ui-node";
import { flowingWords } from "../ui-type";

interface UiParagraphLink {
  link: string;
  href: string;
  iconUrl?: string;
  press?: () => void;
}

type UiParagraphWords = string | { bold: string; tint?: UiTint } | { word: string; tint: UiTint } | { drawn: UiNode };
export type UiParagraphPart = UiParagraphWords | UiParagraphLink;

type UiParagraphOptions = Pick<UiBox, "key" | "width"> & {
  role?: "body" | "label";
  tint?: UiTint;
  lines?: number;
} & (
    | { parts: readonly UiParagraphPart[]; bullet?: boolean; press?: never }
    | { parts: readonly UiParagraphWords[]; bullet?: never; press: () => void }
  );

const DOT = 5;

export const paragraphOf =
  (look: UiLook) =>
  ({ parts, role = "body", tint = "ink", bullet = false, press, lines, ...placement }: UiParagraphOptions): UiBox => {
    const style = look.type[role];

    const words = (value: string, letters: UiTextStyle, color: UiTint): UiNode[] =>
      flowingWords(value).map((word) => text(word, letters, tintOf(look, color)));

    const link = ({ link: word, href, iconUrl, press }: UiParagraphLink): UiBox => {
      const color = look.tone.accent;
      const underLetters = Math.round((style.line - style.size) / 2) - 1;
      const underline = column([], { height: 1, offset: [0, -underLetters], paint: { fill: color } });
      const underlined = column([text(word, style, color), underline], { height: style.line, shrink: true });
      const icon = iconUrl !== undefined && image(iconUrl, style.size, { sign: true });
      return row([underlined, icon], { gap: 2, align: "center", element: { tag: "a", href, press } });
    };

    const nodesOf = (part: UiParagraphPart): UiNode[] => {
      if (typeof part === "string") return words(part, style, tint);
      if ("bold" in part)
        return words(part.bold, look.type[role === "body" ? "strong" : "labelStrong"], part.tint ?? tint);
      if ("word" in part) return words(part.word, style, part.tint);
      if ("drawn" in part) return [part.drawn];
      return [link(part)];
    };

    const said = parts.flatMap(nodesOf);
    if (!bullet) {
      const drawn = {
        ...placement,
        element: press ? { tag: "button", press } : { tag: "p" },
      } satisfies Partial<UiBox>;
      const line = {
        wrap: true,
        align: "center",
        ...(lines !== undefined && { maxHeight: lines * style.line, clipped: true }),
      } satisfies Partial<UiBox>;
      return row(said, { ...drawn, ...line });
    }
    const dot = column(
      [column([], { width: DOT, height: DOT, paint: { fill: tintOf(look, tint), radius: DOT / 2 } })],
      {
        pad: [(style.line - DOT) / 2, 0, 0, DOT],
      },
    );
    return row([dot, row(said, { wrap: true, align: "center", shrink: true })], {
      ...placement,
      gap: 10,
      align: "start",
      element: { tag: "li" },
    });
  };
