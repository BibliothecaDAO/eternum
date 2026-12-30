import { useLanguage } from "@/language";
import { useEventsFilter } from "@/hooks/store/use-events-filter-store";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words as wordTable } from "@/ui/design-system/kit/words";
import type { EventsFilter } from "./event-stories";

export const EventsFilterSwitch = () => {
  useLanguage();
  const [lens, onLens] = useEventsFilter();
  const { lenses, lensTips } = wordTable.events;
  return (
    <span role="group" aria-label={wordTable.events.lens} className="inline-flex items-center gap-1">
      {(Object.keys(lenses) as EventsFilter[]).map((id) => (
        <HudButton
          key={id}
          kind="quiet"
          size="sm"
          aria-pressed={lens === id}
          data-tip={lensTips[id]}
          onClick={() => onLens(id)}
        >
          {lenses[id]}
        </HudButton>
      ))}
    </span>
  );
};
