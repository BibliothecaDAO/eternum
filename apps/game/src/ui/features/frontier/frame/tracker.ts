import type { FramePart } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { courtMark, kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { HUD_PART } from "./frame-marks";
import { questAttributes, type QuestView } from "./top-bar";

const GUIDE = courtMark("M3 3h26v3H3zM6 8h20v15l-10 7-10-7zm10 1-2 6-5 2 5 2 2 6 2-6 5-2-5-2z");
const GAP = 4;

interface Task {
  title: string;
  objective: string;
  icon: string;
  press: () => void;
  attributes: Readonly<Record<string, string>>;
  content: FramePart | null;
}

export const tracker = (
  look: HudLook,
  width: number,
  height: number,
  lesson: FramePart | null,
  quest: QuestView | null,
  card: FramePart | null,
): UiBox => {
  const guide = lesson?.tracker;
  const notice = lesson && !guide ? lesson.build({ look, width, height }) : null;
  const tasks: Task[] = [];
  if (guide)
    tasks.push({
      title: words.opening.tutorial,
      objective: guide.objective,
      icon: GUIDE,
      press: guide.toggle,
      attributes: { ...HUD_PART, "data-tracker-tutorial": "" },
      content: guide.open && !quest?.open ? lesson : null,
    });
  if (quest)
    tasks.push({
      title: words.dayBanner.quest,
      objective: quest.badge?.value && quest.waits ? quest.badge.value : quest.label,
      icon: quest.iconUrl,
      press: quest.press,
      attributes: questAttributes(quest),
      content: quest.open ? card : null,
    });
  const narrow = look.phone;
  const head = narrow ? 49 : 62;
  const room = Math.max(0, height - tasks.length * (head + GAP));
  const span = notice || tasks.some((task) => task.content) ? width : Math.min(width, narrow ? 160 : 232);
  return column([notice, ...tasks.map((task) => taskRow(look, task, span, head, room))], {
    width: span,
    gap: GAP,
    maxHeight: height,
    scroll: {},
    element: { tag: "div", attributes: { "data-tracker": "" } },
  });
};

const taskRow = (look: HudLook, task: Task, width: number, height: number, room: number): UiBox => {
  const { type, tone } = look;
  const kit = kitOf(look);
  const open = task.content !== null;
  const compact = look.phone;
  const heading = kit.panel({
    face: open ? "panel" : "bare",
    chosen: open,
    width,
    height,
    justify: "center",
    pad: compact ? [0, 6, 0, 8] : [0, 14, 0, 14],
    label: task.title,
    attributes: { ...task.attributes, "aria-expanded": String(open) },
    press: task.press,
    body: [
      row(
        [
          image(task.icon, compact ? 22 : 30),
          column(
            [
              text(task.title, type.task, tone.ink, { lines: 1, shrink: true }),
              text(task.objective, type.objective, tone.gold, { lines: 1, shrink: true }),
            ],
            { grow: 1 },
          ),
          kit.turnSign(open ? "up" : "down", tone.gold),
        ],
        { gap: compact ? 4 : 10, align: "center" },
      ),
    ],
  });
  if (!task.content) return kit.panel({ face: "pane", width, body: [heading] });
  const body = task.content.build({ look, width: width - 2, height: room });
  return kit.panel({
    face: "pane",
    chosen: true,
    width,
    body: [
      heading,
      column([body], {
        pad: [0, 1, 1, 1],
        paint: { fill: look.surface.pane.rest.fill, fillTo: look.surface.pane.rest.fillTo },
      }),
    ],
  });
};
