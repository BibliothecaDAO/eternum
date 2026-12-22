import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode } from "../ui-node";

interface NoticeOptions {
  tint: UiTint;
  iconUrl?: string;
  title?: string;
  line?: string | UiNode;
  action?: UiNode;
  face?: "plain" | "boxed";
  urgent?: boolean;
}

const FRAME = 4;

export const noticeOf =
  (look: UiLook) =>
  ({ tint, iconUrl, title, line, action, face = "boxed", urgent = false }: NoticeOptions): UiBox => {
    const { type, tone, notice } = look;
    const color = tintOf(look, tint);
    const boxed = face === "boxed";
    const said =
      typeof line === "string"
        ? title === undefined
          ? text(line, boxed ? notice.type : type.labelLight, boxed ? tone.ink : color, { shrink: true })
          : text(line, type.label, tone.muted, { shrink: true })
        : line;
    const words =
      title === undefined
        ? said
        : column([text(title, type.strong, tone.ink, { shrink: true }), said], { grow: 1, shrink: true });
    const element = { tag: "div", attributes: { role: urgent ? "alert" : "status" } } as const;
    const inside = [iconUrl && image(iconUrl, boxed ? notice.iconSize : 16), row([words], { grow: 1 }), action];
    if (!boxed) return row(inside, { gap: 6, align: "center", element });
    return row([row(inside, { grow: 1, gap: notice.gap, pad: notice.pad, align: "center" })], {
      pad: [FRAME, FRAME, FRAME, FRAME],
      paint: (urgent || tint === "bad" ? look.surface.danger : look.surface.notice).rest,
      element,
    });
  };
