import { useAudio } from "@/audio";
import { type CategorySlider, categoriesOf } from "@/audio/config/sliders";
import { words } from "@/ui/design-system/kit/words";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudSlider } from "@/ui/design-system/kit/hud-elements";

const MASTER = { label: words.settings.master, icon: "volume" } as const satisfies Volume;

/** Under Master, in order; each shows its first category's level and sets all of its categories. */
const CATEGORY_VOLUMES = [
  { slider: "music", label: words.settings.music, icon: "music" },
  { slider: "effects", label: words.settings.effects, icon: "notifications" },
  { slider: "ambient", label: words.settings.ambient, icon: "trees" },
] as const satisfies readonly (Volume & { slider: CategorySlider })[];

interface Volume {
  label: string;
  icon: IconMeaning;
}

const percent = (share: number | undefined) => Math.round((share ?? 0) * 100);

export function VolumeSliders() {
  const { setCategoryVolume, setMasterVolume, audioState } = useAudio();
  return (
    <div className="ui-settings__volumes">
      <VolumeSlider
        volume={MASTER}
        value={percent(audioState?.masterVolume)}
        onChange={(value) => setMasterVolume(value / 100)}
      />
      {CATEGORY_VOLUMES.map((volume) => {
        const categories = categoriesOf(volume.slider);
        return (
          <VolumeSlider
            key={volume.slider}
            volume={volume}
            value={percent(audioState?.categoryVolumes[categories[0]])}
            onChange={(value) => categories.forEach((category) => setCategoryVolume(category, value / 100))}
          />
        );
      })}
    </div>
  );
}

function VolumeSlider({
  volume,
  value,
  onChange,
}: {
  volume: Volume;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="ui-settings__volume">
      <Icon name={volume.icon} size={18} />
      <span className="ui-settings__volume-name">{volume.label}</span>
      <HudSlider label={volume.label} value={value} max={100} onChange={onChange} />
      <b className="ui-settings__volume-value">{value}</b>
    </div>
  );
}
