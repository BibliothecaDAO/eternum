import type { windowsOf } from "../ui-window";
import type { UiLook } from "../ui-look";
import { column, row, text, type UiBox, type UiNode, type UiPress } from "../ui-node";

type VerbKind = "primary" | "secondary" | "danger";
type DrawButton = (
  label: string,
  press: UiPress,
  options: { kind: VerbKind | "quiet"; disabled?: boolean; busy?: string; focusWhen?: string },
) => UiBox;
type DrawIconButton = (
  label: string,
  iconUrl: string,
  press: () => void,
  options: { kind: "primary"; busy?: string },
) => UiBox;
type DrawWindow = ReturnType<typeof windowsOf>["frame"];
type ConfirmOptions = {
  title: string;
  lines?: readonly string[];
  loss?: UiNode;
  verb: string;
  keepWord: string;
  keep: () => void;
  act: () => void;
  busy?: string;
  window?: Pick<Parameters<DrawWindow>[0], "width" | "maxHeight" | "phone">;
} & ({ kind: VerbKind; verbIcon?: never } | { kind: "primary"; verbIcon: string });

const ASKS = { role: "alertdialog" };

export const confirmOf =
  (look: UiLook, button: DrawButton, iconButton: DrawIconButton, frame: DrawWindow) =>
  ({ title, lines = [], loss, verb, verbIcon, keepWord, kind, keep, act, busy, window }: ConfirmOptions): UiBox => {
    const { type, tone } = look;
    const said = [
      ...lines.map((line) => text(line, type.body, window ? tone.muted : tone.ink, { element: { tag: "p" } })),
      loss,
    ];
    const verbs = [
      button(keepWord, keep, { kind: "quiet", disabled: busy !== undefined, focusWhen: title }),
      verbIcon ? iconButton(verb, verbIcon, act, { kind, busy }) : button(verb, act, { kind, busy }),
    ];
    const question = text(title, look.windowTitle(0), kind === "danger" ? tone.bad : tone.gold, {
      element: { tag: "h2" },
    });
    if (window)
      return frame({
        ...window,
        title,
        context: question,
        body: [column(said, { gap: 8 })],
        actions: verbs,
        attributes: ASKS,
      });
    return column([question, ...said, row(verbs, { gap: 8, justify: "end", wrap: true, pad: [4, 0, 0, 0] })], {
      action: true,
      gap: 8,
      element: { tag: "section", label: title, attributes: ASKS },
    });
  };
