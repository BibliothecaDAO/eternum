import { AudioCategory, useAudio } from "@/audio";
import { setAppMusic, useAppMusic } from "@/shell/app-music";
import { sizeRow, switchNode } from "@/three/ui/ui-kit";
import { column, row, type UiBox } from "@/three/ui/ui-node";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { isCoarsePointer } from "@/utils/pointer";

import { settingRow } from "./setting-row";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const SLIDE_EDGE = 16;

const EFFECTS = Object.values(AudioCategory).filter((category) => category !== AudioCategory.MUSIC);

interface Volume {
  label: string;
  lead: IconMeaning;
  share: number;
  change: (share: number) => void;
  playing?: { on: boolean; change: (on: boolean) => void };
}

export const SoundWindow = ({ inMatch, onClose }: { inMatch: boolean; onClose: () => void }) => {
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
  ];
  useSmallWindow(
    smallWindow({
      title: words.settings.sound,
      close: onClose,
      body: () => [
        settingRow({
          lead: "mute",
          title: words.settings.mute,
          controls: [
            switchNode({
              label: words.settings.mute,
              on: audioState?.muted ?? false,
              disabled: !audioState,
              change: setMuted,
            }),
          ],
        }),
        ...volumes.map((volume) => volumeRow(volume, !audioState)),
      ],
    }),
  );
  return null;
};

const volumeRow = ({ label, lead, share, change, playing }: Volume, unread: boolean): UiBox => {
  const value = Math.round(share * 100);
  return column(
    [
      settingRow({
        lead,
        title: label,
        value: unread ? undefined : String(value),
        controls: playing && [switchNode({ label, on: playing.on, change: playing.change })],
      }),
      row(
        [
          sizeRow({
            label,
            words: null,
            value,
            most: 100,
            disabled: unread || playing?.on === false,
            touch: isCoarsePointer(),
            onSize: (size) => change(size / 100),
          }),
        ],
        { pad: [0, SLIDE_EDGE, 0, SLIDE_EDGE], align: "center" },
      ),
    ],
    { key: label, gap: 4 },
  );
};
