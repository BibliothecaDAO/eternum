import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { insideFrame } from "../ui-faces";
import { barOf } from "./bar";
import { column, image, row, text, type UiBox, type UiColor, type UiNode, withAlpha } from "../ui-node";

interface NoticeOptions {
  tint: UiTint;
  iconUrl?: string;
  eyebrow?: string;
  title?: string;
  line?: string | UiNode;
  action?: UiNode;
  face?: "plain" | "boxed" | "washed";
  stands?: boolean;
  urgent?: boolean;
  dense?: boolean;
  lastsMs?: number;
}

const LASTS = 3;
const RIM = 2;
const SOFT = {
  power: 0.55,
  fades: 12,
  picture: 40,
  stands: 37,
  gap: 10,
  pad: [0, 0, 0, 0],
  words: [4, 0, 4, 0],
} as const;
const WASHED = { power: 0.13, picture: 48, gap: 12, pad: [4, 12, 4, 12] } as const;
const DENSE = { gap: 10, pad: [4, 10, 4, 10] } as const;

const standing = (iconUrl: string): UiBox =>
  column([image(iconUrl, SOFT.picture)], { width: SOFT.picture, height: SOFT.stands, clipped: true });

export const noticeOf =
  (look: UiLook) =>
  ({
    tint,
    iconUrl,
    eyebrow,
    title,
    line,
    action,
    face,
    stands = false,
    urgent = false,
    dense = false,
    lastsMs,
  }: NoticeOptions): UiBox => {
    const { type, tone, notice } = look;
    const color = tintOf(look, tint);
    const warns = urgent || tint === "bad";
    const isSoft = face === undefined && !warns;
    const boxed = face !== "plain";
    const { gap, pad } = isSoft ? SOFT : dense ? DENSE : notice;
    const ink = warns || face === "washed" ? color : tone.ink;
    const letters = dense ? type.label : notice.type;
    const said =
      typeof line === "string"
        ? title === undefined
          ? text(line, boxed ? letters : type.labelLight, boxed ? ink : color, { shrink: true })
          : text(line, type.label, tone.muted, { shrink: true })
        : line;
    const words =
      title === undefined
        ? said
        : column(
            [
              eyebrow !== undefined && text(eyebrow, type.label, color),
              text(title, type.strong, ink, { shrink: true }),
              said,
            ],
            { grow: 1, shrink: true },
          );
    const element = { tag: "div", attributes: { role: urgent ? "alert" : "status" } } as const;
    const message = [
      iconUrl && (stands ? standing(iconUrl) : image(iconUrl, boxed ? notice.iconSize : 16)),
      row([words], { grow: 1, pad: isSoft ? SOFT.words : undefined }),
    ];
    if (face === "washed")
      return row([iconUrl && image(iconUrl, WASHED.picture), row([words], { grow: 1 }), action], {
        gap: WASHED.gap,
        pad: WASHED.pad,
        align: "center",
        paint: { fill: withAlpha(color, WASHED.power) },
        element,
      });
    const inside = [...message, action];
    if (!boxed) return row(inside, { gap: 6, align: "center", element });
    const left =
      lastsMs !== undefined &&
      row([barOf(look)({ value: 1, max: 1, tint, height: LASTS, grow: 1 })], { runsOut: lastsMs });
    const buttonUnder =
      isSoft && !stands && action
        ? column([row(message, { gap, align: "center" }), row([action], { justify: "end" })], { gap: 4, pad })
        : undefined;
    const told = [row(inside, { grow: 1, gap, pad, align: stands ? "end" : "center", squeezed: buttonUnder }), left];
    if (isSoft) {
      const dark = withAlpha(look.shade.top, SOFT.power);
      const clear = withAlpha(dark, 0);
      const end = (fill: UiColor, fillTo: UiColor): UiBox =>
        column([], { width: SOFT.fades, paint: { fill, fillTo, fillAcross: true } });
      return row([end(clear, dark), column(told, { grow: 1, paint: { fill: dark } }), end(dark, clear)], {
        align: "stretch",
        element,
      });
    }
    return column(told, {
      pad: insideFrame(look.frame.notice, [0, 0, 0, 0], look.ends.notice),
      paint: warns ? { ...look.surface.well.rest, border: color, borderWidth: RIM } : look.surface.notice.rest,
      element,
    });
  };
