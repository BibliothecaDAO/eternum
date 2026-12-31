import { windowKit } from "@/three/game-ui/window-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { SceneName } from "@/three/types/common";
import { words } from "@/ui/design-system/kit/words";
import { CHAT_SHORTCUT } from "../match-chat/chat-shortcut";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";

const KEY_WIDTH = 92;
const KEY_NAMES: Readonly<Record<string, string>> = { Escape: "Esc", " ": "Space" };

type Shortcut = ReturnType<ReturnType<typeof getShortcutManager>["getShortcuts"]>[number];

const VIEWS = [
  {
    scene: SceneName.WorldMap,
    get word() {
      return words.mapView;
    },
  },
  {
    scene: SceneName.Hexception,
    get word() {
      return words.realm;
    },
  },
];

export const shortcutLines = (): UiBox[] => {
  const shortcuts = getShortcutManager().getShortcuts();
  const everywhere = shortcuts.filter(({ scene }) => scene === undefined);
  return [
    shortcutRow(CHAT_SHORTCUT),
    ...everywhere.map(shortcutRow),
    ...VIEWS.flatMap(({ scene, word }) => {
      const inView = shortcuts.filter((shortcut) => shortcut.scene === scene);
      return inView.length === 0 ? [] : [windowKit().rule({ word }), ...inView.map(shortcutRow)];
    }),
  ];
};

const keyNamed = (key: string, modifiers: Shortcut["modifiers"]): string =>
  [
    modifiers?.ctrl && "Ctrl",
    modifiers?.alt && "Alt",
    modifiers?.meta && "Meta",
    modifiers?.shift && "Shift",
    KEY_NAMES[key] ?? (key.length === 1 ? key.toLocaleUpperCase("en-US") : key),
  ]
    .filter(Boolean)
    .join("+");

const shortcutRow = ({ key, modifiers, description }: Pick<Shortcut, "key" | "modifiers" | "description">): UiBox => {
  const named = keyNamed(key, modifiers);
  return row(
    [
      row([windowKit().chip(named)], { width: KEY_WIDTH }),
      text(description, windowKit().look.type.body, windowKit().look.tone.ink),
    ],
    {
      gap: 12,
      align: "center",
      element: { tag: "div", attributes: { "data-shortcut": named } },
    },
  );
};
