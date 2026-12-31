import { textWidth } from "@/three/ui/ui-type";
import { withPaneLetters } from "@/three/ui/ui-look";
import { AudioCategory, useAudio } from "@/audio";
import { AMBIENT_CATEGORIES } from "@/audio/config/volumes";
import { setAppMusic, useAppMusic } from "@/shell/app-music";
import { paneLine, sizeRow, switchNode, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { isCoarsePointer } from "@/utils/pointer";

const titleLetters = withPaneLetters({ type: TYPE }).title;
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

export const useSoundLines = (inMatch: boolean): UiChildren => {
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
  const labelWidth = Math.ceil(Math.max(...volumes.map(({ label }) => textWidth(label, titleLetters))));
  return [
    paneLine({
      lead: iconUrl("mute"),
      title: words.settings.mute,
      end: [
        switchNode({
          label: words.settings.mute,
          on: audioState?.muted ?? false,
          disabled: !audioState,
          change: setMuted,
        }),
      ],
    }),
    ...volumes.map((volume) => volumeLine(volume, !audioState, labelWidth)),
  ];
};

const volumeLine = ({ label, lead, share, change, playing }: Volume, unread: boolean, titleWidth: number): UiBox => {
  const value = Math.round(share * 100);
  return paneLine({
    lead: iconUrl(lead),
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
      row([text(unread ? "" : String(value), TYPE.label, TONE.muted)], { width: FIGURE_WIDTH, justify: "end" }),
      playing && switchNode({ label, on: playing.on, change: playing.change }),
    ],
  });
};
