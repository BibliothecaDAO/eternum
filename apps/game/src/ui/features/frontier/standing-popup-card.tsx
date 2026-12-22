import "./standing-popup-card.css";

import type { ReactNode } from "react";

import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudModalLayer } from "@/ui/design-system/kit/hud-elements";
import { paintingSources } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

import type { StandingPopup } from "./popups/standing-popup-screen";

export const StandingPopupCard = ({
  prompt,
  title,
  painting,
  focus: [x, y],
  medal,
  lines,
  action,
  dismiss = words.notNow,
  close,
  children,
}: StandingPopup & { children?: ReactNode }) => (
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
          <img
            {...paintingSources(painting)}
            sizes="26rem"
            alt=""
            style={{ objectPosition: `${x * 100}% ${y * 100}%` }}
          />
          <span className="standing-popup__medal" data-popup-medal>
            <Icon name={medal} size={52} />
          </span>
        </div>
        <div className="ui-confirm__body standing-popup__body">
          <span className="ui-confirm__question" data-popup-title>
            {title}
          </span>
          {lines.map((line) => (
            <span key={line.text} className={line.strong ? "standing-popup__note" : undefined} data-popup-line="">
              {line.text}
            </span>
          ))}
          {children}
        </div>
      </div>
      <footer className="ui-window__foot ui-actions">
        {action ? (
          <>
            <HudButton kind="secondary" onClick={close}>
              {dismiss}
            </HudButton>
            <HudButton kind="primary" icon={action.icon} busy={action.busy} onClick={action.press}>
              {action.label}
            </HudButton>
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
