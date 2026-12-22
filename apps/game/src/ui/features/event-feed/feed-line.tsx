import { HudAspectName, HudRanked, HudSealMark } from "@/ui/design-system/kit/hud-elements";
import { storyMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { formatClockTime } from "@bibliothecadao/types";

import type { ToldPart, ToldStory } from "./told-stories";

const OUTCOME_TONES = { good: "text-hud-good", bad: "text-hud-bad", neutral: "text-hud-muted" } as const;

export const FeedLine = ({ told: { story, parts, own, reward, open } }: { told: ToldStory }) => {
  const line = (
    <>
      <span className="ui-feed-line__tile flex size-9 shrink-0 items-center justify-center rounded-md border border-hud-divider bg-hud-surface">
        <Icon name={storyMeaning(story.story)} size={24} className="ui-event__icon" />
      </span>
      <span className="ui-feed-line__told flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="ui-event__text">
          {parts.map((part, index) => (
            <Part key={index} part={part} />
          ))}
        </span>
        <span className="ui-event__time">{formatClockTime(story.timestampMs / 1000)}</span>
      </span>
    </>
  );
  return (
    <div
      className="ui-event ui-feed-line items-center py-2"
      data-feed-line
      data-story={story.story}
      data-own={own || undefined}
    >
      {open ? (
        <button type="button" className="ui-event__open items-center" onClick={open}>
          {line}
        </button>
      ) : (
        line
      )}
      {reward && (
        <span className="ui-feed-line__reward" data-tip={reward.name}>
          <Icon name={reward.icon} size={16} alt={reward.name} className="ui-feed-line__glyph" />
          {reward.amountText}
        </span>
      )}
    </div>
  );
};

const Part = ({ part }: { part: ToldPart }) => {
  if (typeof part === "string") return <>{part}</>;
  if ("name" in part)
    return (
      <HudAspectName as="strong" aspect={part.aspect}>
        {part.name}
      </HudAspectName>
    );
  if ("picture" in part) return <Icon name={part.picture} size={16} className="ui-feed-line__glyph" />;
  if ("seal" in part) return <HudSealMark size={14} />;
  if ("rank" in part) return <HudRanked words={[part]} />;
  return <span className={OUTCOME_TONES[part.tone]}>{part.outcome}</span>;
};
