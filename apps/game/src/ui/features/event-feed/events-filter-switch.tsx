import { useEventsFilter } from "@/hooks/store/use-events-filter-store";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { aspects } from "@bibliothecadao/types";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import type { EventsFilter, FeedLens } from "./event-stories";

type LensWords<Lens extends string> = { names: Record<Lens, string>; tips: Record<Lens, string> };

/** Blitz's Events and Log: Important, then All. */
const EVENTS_LENSES: LensWords<EventsFilter> = { names: wordTable.events.lenses, tips: wordTable.events.lensTips };

const LensSwitch = <Lens extends string>({
  lens,
  onLens,
  words,
}: {
  lens: Lens;
  onLens: (lens: Lens) => void;
  words: LensWords<Lens>;
}) => (
  <span role="group" aria-label={wordTable.events.lens} className="inline-flex items-center gap-1">
    {(Object.keys(words.names) as Lens[]).map((id) => (
      <HudButton
        key={id}
        kind="quiet"
        size="sm"
        aria-pressed={lens === id}
        data-tip={words.tips[id]}
        onClick={() => onLens(id)}
      >
        {words.names[id]}
      </HudButton>
    ))}
  </span>
);

export const FeedLensSwitch = ({ lens, onLens }: { lens: FeedLens; onLens: (lens: FeedLens) => void }) => (
  <span role="group" aria-label={wordTable.events.lens} className="inline-flex items-center gap-1">
    <HudButton
      kind="quiet"
      size="sm"
      aria-pressed={lens === "all"}
      data-tip={wordTable.events.feedAllTip}
      onClick={() => onLens("all")}
    >
      {wordTable.events.feedAll}
    </HudButton>
    {aspects.map(({ id, name }) => (
      <HudButton
        key={id}
        kind="quiet"
        size="sm"
        aria-pressed={lens === id}
        aria-label={name}
        data-tip={wordTable.events.feedAspectTip(name)}
        data-aspect={id}
        onClick={() => onLens(id)}
      >
        <AspectMark aspect={id} size={18} decorative />
      </HudButton>
    ))}
  </span>
);

/** The player's one lens for Events and the Log: the same choice in both, remembered for them on this device. */
export const EventsFilterSwitch = () => {
  const [filter, choose] = useEventsFilter();
  return <LensSwitch lens={filter} onLens={choose} words={EVENTS_LENSES} />;
};
