import { MESSAGE_MAX_LENGTH } from "@bibliothecadao/types";
import { useContext, useState } from "react";

import { windowKit } from "@/three/game-ui/window-kit";
import { row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { useChatMap, useChatPlaceReader } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import type { MentionablePlayer } from "@/ui/features/social/realtime-chat/hooks/use-chat-mentions";
import { insertMention, mentionChoices, typedMention } from "@/ui/features/social/realtime-chat/model/mentions";
import { placeMetadata, type SharedPlace } from "@/ui/features/social/realtime-chat/model/place";
import { replyMetadata } from "@/ui/features/social/realtime-chat/model/reply";

import { ChatStand } from "./chat-frame";
import { aspectTint, placeChip } from "./chat-lines";

const MENTIONS = "chat-mentions";

interface Answered {
  id: string;
  playerId: string;
  name: string;
  content: string;
}

interface ComposerOptions {
  conversation: string;
  to: string;
  players: readonly MentionablePlayer[];
  disabled: boolean;
  away?: boolean;
  answered: Answered | null;
  forgetAnswered: () => void;
  send: (content: string, metadata?: Record<string, unknown>) => Promise<void>;
}

export const useComposer = (options: ComposerOptions): (() => UiChildren) => {
  const { conversation, to, players, disabled, away, answered, forgetAnswered } = options;
  const { docked, called } = useContext(ChatStand);
  const map = useChatMap();
  const readPlace = useChatPlaceReader();
  const [place, setPlace] = useState<SharedPlace | null>(null);
  const draft = useRealtimeChatSelector(({ drafts }) => drafts[conversation] ?? "");
  const { writeDraft } = useRealtimeChatActions();
  const setDraft = (text: string) => writeDraft(conversation, text);
  const [caret, setCaret] = useState(0);
  const names = players.map(({ name }) => name);
  const mention = useMentionChoice(names, draft, caret);
  const content = draft.trim() || (place?.name ?? "");
  const isCalled = !disabled && (docked || called > 0 || answered !== null);

  const send = async () => {
    if (!content || disabled) return;
    try {
      await options.send(content, metadataOf(answered, place));
      setDraft("");
      setPlace(null);
      mention.follow("", 0);
      forgetAnswered();
    } catch (error) {
      console.error("chat_send_failed", { error: error instanceof Error ? error.message : error });
    }
  };
  const pick = (name: string) => {
    const next = mention.written(name);
    setDraft(next.text);
    setCaret(next.caret);
  };
  const onKey = (key: string): boolean => {
    if (mention.steer(key, pick)) return true;
    if (key !== "Enter") return false;
    void send();
    return true;
  };

  return () => [
    answered && answeredLine(answered, forgetAnswered),
    mention.choices.length > 0 &&
      windowKit().menu({
        id: MENTIONS,
        label: words.chat.mention,
        active: mention.active,
        choices: mention.choices.map((name) => ({
          label: name,
          tint: aspectTint(players.find((player) => player.name === name)?.aspect ?? null, "ink"),
          press: () => pick(name),
        })),
      }),
    place && placeLine(placeChip(place, readPlace), () => setPlace(null)),
    row(
      [
        row(
          [
            map &&
              windowKit().iconButton(words.chat.sharePlace, courtIcon("location"), () => setPlace(map.selected), {
                kind: "quiet",
                disabled: disabled || !map.selected,
              }),
            windowKit().typingField({
              label: `${words.chat.message} ${to}`,
              labelUnseen: true,
              placeholder: away ? words.offlineBanner.reconnecting : `${words.chat.message} ${to}`,
              value: away ? "" : draft,
              mostLetters: MESSAGE_MAX_LENGTH,
              disabled,
              grow: 1,
              focusWhen: isCalled ? `${called}/${answered?.id ?? ""}` : undefined,
              onType: (typed, at) => {
                setDraft(typed);
                mention.follow(typed, at);
                setCaret(at);
              },
              onCaret: setCaret,
              onKey,
            }),
          ],
          { grow: 1, align: "end" },
        ),
        windowKit().button(words.chat.send, send, { kind: "send", disabled: disabled || !content }),
      ],
      { gap: 4, align: "end" },
    ),
  ];
};

const useMentionChoice = (names: readonly string[], draft: string, caret: number) => {
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const [chosen, setChosen] = useState({ query: "", index: 0 });
  const typed = typedMention(draft, caret);
  const choices = typed && typed.at !== closedAt ? mentionChoices(names, typed.query) : [];
  const active = typed && chosen.query === typed.query ? Math.min(chosen.index, Math.max(choices.length - 1, 0)) : 0;

  const follow = (text: string, at: number) => {
    if (typedMention(text, at)?.at !== closedAt) setClosedAt(null);
  };
  const written = (name: string) => {
    setClosedAt(typed!.at);
    return insertMention(draft, typed!.at, caret, name);
  };
  const steer = (key: string, pick: (name: string) => void): boolean => {
    if (!typed || choices.length === 0) return false;
    if (key === "ArrowDown" || key === "ArrowUp") {
      const step = key === "ArrowDown" ? 1 : -1;
      setChosen({ query: typed.query, index: (active + step + choices.length) % choices.length });
      return true;
    }
    if (key === "Escape") {
      setClosedAt(typed.at);
      return true;
    }
    if (key !== "Enter" && key !== "Tab") return false;
    pick(choices[active]!);
    return true;
  };
  return { choices, active, follow, written, steer };
};

const metadataOf = (answered: Answered | null, place: SharedPlace | null): Record<string, unknown> | undefined =>
  answered || place ? { ...(answered && replyMetadata(answered)), ...(place && placeMetadata(place)) } : undefined;

const placeLine = (chip: UiBox, remove: () => void): UiBox =>
  row(
    [
      chip,
      windowKit().iconButton(words.chat.removePlace, courtIcon("close"), remove, { kind: "quiet", size: "small" }),
    ],
    {
      gap: 6,
      align: "center",
    },
  );

const answeredLine = ({ name, content }: Answered, forget: () => void): UiBox =>
  windowKit().quote({
    strong: true,
    told: [
      windowKit().name({ name, size: "small", tint: "gold" }),
      text(content, windowKit().look.type.label, windowKit().look.tone.muted, {
        lines: 1,
        shrink: true,
        grow: 1,
        writtenByPlayer: true,
      }),
      windowKit().iconButton(words.chat.cancelReply, courtIcon("close"), forget, { kind: "quiet", size: "small" }),
    ],
  });
