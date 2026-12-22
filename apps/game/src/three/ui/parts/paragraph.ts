import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode, type UiTextStyle } from "../ui-node";
import { flowingWords } from "../ui-type";

interface UiParagraphLink {
  link: string;
  href: string;
  iconUrl?: string;
  press?: () => void;
}

type UiParagraphPart = string | { bold: string } | { word: string; tint: UiTint } | UiParagraphLink;

interface UiParagraphOptions extends Pick<UiBox, "key" | "width"> {
  parts: readonly UiParagraphPart[];
  role?: "body" | "label";
  tint?: UiTint;
}

export const paragraphOf =
  (look: UiLook) =>
  ({ parts, role = "body", tint = "ink", ...placement }: UiParagraphOptions): UiBox => {
    const style = look.type[role];

    const words = (value: string, letters: UiTextStyle, color: UiTint): UiNode[] =>
      flowingWords(value).map((word) => text(word, letters, tintOf(look, color)));

    const link = ({ link: word, href, iconUrl, press }: UiParagraphLink): UiBox => {
      const color = look.tone.accent;
      const underLetters = Math.round((style.line - style.size) / 2) - 1;
      const underline = column([], { height: 1, offset: [0, -underLetters], paint: { fill: color } });
      const underlined = column([text(word, style, color), underline], { height: style.line, shrink: true });
      const icon = iconUrl !== undefined && image(iconUrl, style.size);
      return row([underlined, icon], { gap: 2, align: "center", element: { tag: "a", href, press } });
    };

    const nodesOf = (part: UiParagraphPart): UiNode[] => {
      if (typeof part === "string") return words(part, style, tint);
      if ("bold" in part) return words(part.bold, look.type[role === "body" ? "strong" : "labelStrong"], tint);
      if ("word" in part) return words(part.word, style, part.tint);
      return [link(part)];
    };

    return row(parts.flatMap(nodesOf), { ...placement, wrap: true, align: "center", element: { tag: "p" } });
  };
