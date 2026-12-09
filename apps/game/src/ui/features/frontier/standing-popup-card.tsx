import "./standing-popup-card.css";

import type { ReactNode } from "react";

import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudButton, HudModalLayer } from "@/ui/design-system/kit/hud-elements";
import { type Painting, paintingSources } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";
import type { StandingPrompt } from "@/shell/standing-prompts";

export const StandingPopupCard = ({
  prompt,
  title,
  painting,
  focus,
  medal,
  lines,
  action,
  notNow,
}: {
  prompt: StandingPrompt | "whats-new";
  title: string;
  painting: Painting;
  focus: string;
  medal: IconMeaning;
  lines: ReactNode;
  action: ReactNode;
  notNow: () => void;
}) => (
  <HudModalLayer onClose={notNow}>
    <section
      className="ui-confirm standing-popup"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-standing-popup={prompt}
    >
      <div className="standing-popup__scroll">
        <div className="standing-popup__art">
          <img {...paintingSources(painting)} sizes="26rem" alt="" style={{ objectPosition: focus }} />
          <span className="standing-popup__medal" data-popup-medal>
            <Icon name={medal} size={52} />
          </span>
        </div>
        <div className="ui-confirm__body standing-popup__body">
          <span className="ui-confirm__question" data-popup-title>
            {title}
          </span>
          {lines}
        </div>
      </div>
      <footer className="ui-window__foot ui-actions">
        <HudButton kind="secondary" onClick={notNow}>
          {words.notNow}
        </HudButton>
        {action}
      </footer>
    </section>
  </HudModalLayer>
);
