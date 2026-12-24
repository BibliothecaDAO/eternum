import { icon, listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";

const LEAD_ICON = 32;
const LEAD_WIDTH = 38;
const ARROW = 18;

interface SettingRow {
  key?: string;
  lead: IconMeaning | UiNode;
  title: string;
  danger?: boolean;
  detail?: string;
  value?: string;
  mark?: UiNode;
  bare?: boolean;
  controls?: UiChildren;
  press?: () => void;
  opens?: boolean;
}

export const settingRow = ({
  lead,
  title,
  key = title,
  danger,
  value,
  mark,
  opens,
  bare,
  ...rest
}: SettingRow): UiBox =>
  listRow({
    ...rest,
    bare,
    wraps: bare,
    key,
    lead: [
      row([typeof lead === "string" ? icon(iconUrl(lead), LEAD_ICON) : lead], {
        width: bare ? LEAD_ICON : LEAD_WIDTH,
        justify: "center",
      }),
    ],
    title: text(title, TYPE.strong, danger ? TONE.bad : TONE.ink, { lines: 2 }),
    end: [
      mark,
      value !== undefined && text(value, TYPE.strong, TONE.gold, { lines: 1, shrink: true }),
      opens && icon(iconUrl("arrow-right"), ARROW),
    ],
  });
