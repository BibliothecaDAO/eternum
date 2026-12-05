import "./standing-popup-card.css";

import type { ReactNode } from "react";

import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudButton, HudModalLayer } from "@/ui/design-system/kit/hud-elements";
import { type Painting, paintingSources } from "@/ui/design-system/kit/paintings";
import { NOT_NOW } from "@/ui/design-system/kit/words";

export const StandingPopupCard = ({
  title,
  painting,
  medal,
  lines,
  action,
  notNow,
}: {
  title: string;
  painting: Painting;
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
      data-standing-popup
    >
      <div className="standing-popup__art">
        <img {...paintingSources(painting)} sizes="26rem" alt="" />
        <span className="standing-popup__medal">
          <Icon name={medal} size={52} />
        </span>
      </div>
      <div className="ui-confirm__body standing-popup__body">
        <span className="ui-confirm__question">{title}</span>
        {lines}
      </div>
      <footer className="ui-window__foot ui-actions">
        <HudButton kind="secondary" onClick={notNow}>
          {NOT_NOW}
        </HudButton>
        {action}
      </footer>
    </section>
  </HudModalLayer>
);
