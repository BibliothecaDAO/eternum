import { chip, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { SceneName } from "@/three/types/common";
import { words } from "@/ui/design-system/kit/words";
import { CHAT_SHORTCUT } from "../match-chat/chat-shortcut";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";

import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const KEY_WIDTH = 92;
const KEY_NAMES: Readonly<Record<string, string>> = { Escape: "Esc", " ": "Space" };

type Shortcut = ReturnType<ReturnType<typeof getShortcutManager>["getShortcuts"]>[number];

const VIEWS = [
  { scene: SceneName.WorldMap, word: words.mapView },
  { scene: SceneName.Hexception, word: words.realm },
];

export const ShortcutsWindow = ({ onClose }: { onClose: () => void }) => {
  useSmallWindow(smallWindow({ title: words.settings.shortcuts, close: onClose, body: shortcutLines }));
  return null;
};

const shortcutLines = (): UiBox[] => {
  const shortcuts = getShortcutManager().getShortcuts();
  const everywhere = shortcuts.filter(({ scene }) => scene === undefined);
  return [
    shortcutRow(CHAT_SHORTCUT),
    ...everywhere.map(shortcutRow),
    ...VIEWS.flatMap(({ scene, word }) => {
      const inView = shortcuts.filter((shortcut) => shortcut.scene === scene);
      return inView.length === 0 ? [] : [rule({ word }), ...inView.map(shortcutRow)];
    }),
  ];
};

const keyNamed = (key: string, modifiers: Shortcut["modifiers"]): string =>
  [
    modifiers?.ctrl && "Ctrl",
    modifiers?.alt && "Alt",
    modifiers?.meta && "Meta",
    modifiers?.shift && "Shift",
    KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key),
  ]
    .filter(Boolean)
    .join("+");

const shortcutRow = ({ key, modifiers, description }: Pick<Shortcut, "key" | "modifiers" | "description">): UiBox => {
  const named = keyNamed(key, modifiers);
  return row([row([chip(named)], { width: KEY_WIDTH }), text(description, TYPE.body, TONE.ink)], {
    gap: 12,
    align: "center",
    element: { tag: "div", attributes: { "data-shortcut": named } },
  });
};
