import "./standing-popup-card.css";

import type { ReactElement, ReactNode } from "react";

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
  dismiss = words.notNow,
  close,
}: {
  prompt: StandingPrompt;
  title: string;
  painting: Painting;
  focus: string;
  medal: IconMeaning | ReactElement;
  lines: ReactNode;
  action?: ReactNode;
  dismiss?: string;
  close: () => void;
}) => (
  <HudModalLayer onClose={close}>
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
            {typeof medal === "string" ? <Icon name={medal} size={52} /> : medal}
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
        {action ? (
          <>
            <HudButton kind="secondary" onClick={close}>
              {dismiss}
            </HudButton>
            {action}
          </>
        ) : (
          <HudButton kind="primary" onClick={close}>
            {words.ok}
          </HudButton>
        )}
      </footer>
    </section>
  </HudModalLayer>
);
