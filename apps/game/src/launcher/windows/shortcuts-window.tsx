import { chip, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { CHAT_SHORTCUT } from "@/ui/features/world/containers/chat-shortcut";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";

import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const KEY_WIDTH = 92;
const KEY_NAMES: Readonly<Record<string, string>> = { Escape: "Esc", " ": "Space" };

type Shortcut = ReturnType<ReturnType<typeof getShortcutManager>["getShortcuts"]>[number];

export const ShortcutsWindow = ({ onClose }: { onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      title: words.settings.shortcuts,
      close: onClose,
      body: () => [...shortcutMeanings()].map(([key, meanings]) => shortcutRow(key, meanings)),
    }),
  );
  return null;
};

const shortcutMeanings = (): Map<string, string[]> => {
  const bound = new Map<string, string[]>();
  for (const { key, modifiers, description } of [
    ...getShortcutManager().getShortcuts(),
    { ...CHAT_SHORTCUT, modifiers: undefined },
  ]) {
    const named = keyNamed(key, modifiers);
    const meanings = bound.get(named) ?? [];
    if (!meanings.includes(description)) bound.set(named, [...meanings, description]);
  }
  return bound;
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

const shortcutRow = (key: string, meanings: readonly string[]): UiBox =>
  row(
    [
      row([chip(key)], { width: KEY_WIDTH }),
      column(
        meanings.map((meaning) => text(meaning, TYPE.body, TONE.ink)),
        { grow: 1 },
      ),
    ],
    { key, gap: 12, align: "center", element: { tag: "div", attributes: { "data-shortcut": key } } },
  );
