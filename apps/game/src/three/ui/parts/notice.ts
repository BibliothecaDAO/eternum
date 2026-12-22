import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode } from "../ui-node";

export interface NoticeOptions {
  tint: UiTint;
  iconUrl?: string;
  line: string | UiNode;
  action?: UiNode;
  face?: "plain" | "boxed";
  urgent?: boolean;
}

const EDGE = 3;

export const noticeOf =
  (look: UiLook) =>
  ({ tint, iconUrl, line, action, face = "boxed", urgent = false }: NoticeOptions): UiBox => {
    const { type, tone, radius, notice } = look;
    const color = tintOf(look, tint);
    const boxed = face === "boxed";
    const words =
      typeof line === "string"
        ? text(line, boxed ? notice.type : type.labelLight, boxed ? tone.ink : color, { shrink: true })
        : line;
    const element = { tag: "div", attributes: { role: urgent ? "alert" : "status" } } as const;
    const inside = [iconUrl && image(iconUrl, boxed ? notice.iconSize : 16), row([words], { grow: 1 }), action];
    if (!boxed) return row(inside, { gap: 6, align: "center", element });
    return row(
      [
        column([], { width: EDGE, paint: { fill: color, radius: EDGE / 2 } }),
        row(inside, { grow: 1, gap: notice.gap, pad: notice.pad, align: "center" }),
      ],
      {
        align: "stretch",
        paint: { fill: notice.fill, border: tone.line, borderWidth: 1, radius: radius.control },
        element,
      },
    );
  };
