import { textWidth } from "@/three/ui/ui-type";
import { type UiLook, withPaneLetters } from "@/three/ui/ui-look";
import { AudioCategory, useAudio } from "@/audio";
import { AMBIENT_CATEGORIES } from "@/audio/config/volumes";
import { setAppMusic, useAppMusic } from "@/shell/app-music";
import { kitOf } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { isCoarsePointer } from "@/utils/pointer";

const FIGURE_WIDTH = 28;

const EFFECTS = Object.values(AudioCategory).filter(
  (category) => category !== AudioCategory.MUSIC && !AMBIENT_CATEGORIES.includes(category),
);

interface Volume {
  label: string;
  lead: IconMeaning;
  share: number;
  change: (share: number) => void;
  playing?: { on: boolean; change: (on: boolean) => void };
}

export const useSoundLines = (inMatch: boolean): ((look: UiLook) => UiBox | null) => {
  const { audioState, setMasterVolume, setCategoryVolume, setMuted } = useAudio();
  const appMusic = useAppMusic();
  const shareOf = (category: AudioCategory) => audioState?.categoryVolumes[category] ?? 0;
  const volumes: Volume[] = [
    {
      label: words.settings.master,
      lead: "volume",
      share: audioState?.masterVolume ?? 0,
      change: setMasterVolume,
    },
    {
      label: words.settings.music,
      lead: "music",
      share: shareOf(AudioCategory.MUSIC),
      change: (share) => setCategoryVolume(AudioCategory.MUSIC, share),
      playing: inMatch ? undefined : { on: appMusic, change: setAppMusic },
    },
    {
      label: words.settings.effects,
      lead: "notifications",
      share: shareOf(AudioCategory.UI),
      change: (share) => EFFECTS.forEach((category) => setCategoryVolume(category, share)),
    },
    {
      label: words.settings.ambient,
      lead: "sun",
      share: shareOf(AudioCategory.AMBIENT),
      change: (share) => AMBIENT_CATEGORIES.forEach((category) => setCategoryVolume(category, share)),
    },
  ];
  return (look) => {
    const { paneGroup, paneLine, sizeRow, switch: switchNode } = kitOf(look);
    const letters = withPaneLetters(look);
    const volumeLine = (
      { label, lead, share, change, playing }: Volume,
      unread: boolean,
      titleWidth: number,
    ): UiBox => {
      const value = Math.round(share * 100);
      return paneLine({
        lead: courtIcon(lead),
        title: label,
        titleWidth,
        end: [
          sizeRow({
            label,
            words: null,
            value,
            most: 100,
            disabled: unread || playing?.on === false,
            touch: isCoarsePointer(),
            onSize: (size) => change(size / 100),
          }),
          row([text(unread ? "" : String(value), look.type.label, look.tone.muted)], {
            width: FIGURE_WIDTH,
            justify: "end",
          }),
          playing && switchNode({ label, on: playing.on, change: playing.change }),
        ],
      });
    };
    const labelWidth = Math.ceil(Math.max(...volumes.map(({ label }) => textWidth(label, letters.title))));
    const heading = row(
      [
        text(words.settings.sound, letters.head, look.tone.gold, { element: { tag: "h2" } }),
        text(words.settings.mute, letters.title, look.tone.ink, { grow: 1, align: "end", lines: 2 }),
        switchNode({
          label: words.settings.mute,
          on: audioState?.muted ?? false,
          disabled: !audioState,
          change: setMuted,
        }),
      ],
      { align: "center", gap: 10, pad: [0, 6, 0, 6] },
    );
    return paneGroup(
      words.settings.sound,
      volumes.map((volume) => volumeLine(volume, !audioState, labelWidth)),
      { heading },
    );
  };
};
