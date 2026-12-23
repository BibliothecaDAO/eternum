import { cn } from "@/ui/design-system/atoms/lib/utils";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode, useRef } from "react";
import { Link, type To, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";

import { paintingSources, type Painting } from "./paintings";
import { useModalLayer } from "./modal-layer";
import { words as wordTable } from "./words";
import { SealHolderMark } from "@/ui/shared/components/seal-holder-mark";

/**
 * The app's elements: every page outside a game, each built only from the app scope of the token file (src/tokens.ts:
 * APP_TYPE, APP_SHEET) by its classes (app-sheet.css). A page takes these and gives them words and values, never a look
 * of its own. /lab/kit/app shows each in every state, beside what the app draws today. They render under
 * `data-surface="shell"`, where the `--app-*` values live.
 *
 * Pictures carry the meaning with the words (owner, 18 October 2026: "have you ever seen a game with just words?"): a
 * place, a panel, a verb and a figure take their painted icon (`Icon`), a game its age's painting, and every page stands
 * on its painting under the frame.
 */

type Tone = "good" | "bad" | "warn";

type AppButtonLook = { kind: "secondary"; tone?: "bad" } | { kind: "primary" | "quiet" | "danger"; tone?: never };

type AppButtonProps = AppButtonLook & {
  /** lg: the page's one verb at the size it leads with (Play's Resume, the lobby's Pay and join). */
  size?: "md" | "lg";
  icon?: IconMeaning;
  /** The screen's one step: Enter presses it on a desktop, and its key shows beside its word. */
  step?: boolean;
  /** Its step is on its way: this word in place of its own, and no second press. */
  busy?: string;
  /** A verb that leads somewhere: the route it opens, after `onClick` has run. */
  to?: To;
  children?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>;

/** A button: primary is a page's one verb, secondary sits beside it, quiet is a way out. */
export const AppButton = ({ to, step = false, ...button }: AppButtonProps) => {
  const face =
    to === undefined ? <AppButtonFace {...button} step={step} /> : <RouteButton {...button} step={step} to={to} />;
  // The desktop's Enter presses the button under the screen's step mark (shell/frame/desktop-keys.ts).
  return step ? (
    <span data-role="step" className="contents">
      {face}
    </span>
  ) : (
    face
  );
};

const RouteButton = ({ to, onClick, ...button }: Omit<AppButtonProps, "to"> & { to: To }) => {
  const navigate = useNavigate();
  return (
    <AppButtonFace
      {...button}
      onClick={(event) => {
        onClick?.(event);
        navigate(to);
      }}
    />
  );
};

const AppButtonFace = ({
  kind,
  size = "md",
  icon,
  step,
  busy,
  tone,
  children,
  disabled,
  className,
  ...rest
}: Omit<AppButtonProps, "to">) => (
  <button
    type="button"
    {...rest}
    disabled={disabled || busy !== undefined}
    aria-busy={busy !== undefined || undefined}
    className={cn("app-button", className)}
    data-kind={kind}
    data-size={size}
    data-tone={tone}
  >
    {/* Busy, the sheet's one spinner stands in its icon's place: the press is under way, not refused. */}
    {busy !== undefined ? (
      <span className="ui-spinner" aria-hidden="true" />
    ) : (
      icon && <Icon name={icon} size={size === "lg" ? 26 : 20} />
    )}
    <span className="app-button__label">{busy ?? children}</span>
  </button>
);

/** A button that is only its icon, square: its label is its name to assistive technology and its tip on hover. */
export const AppIconButton = ({
  icon,
  label,
  kind = "quiet",
  disabled,
  onClick,
}: {
  icon: IconMeaning;
  label: string;
  kind?: "secondary" | "quiet";
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className="app-button"
    data-kind={kind}
    data-size="icon"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
  >
    <Icon name={icon} size={20} />
  </button>
);

/** A link from the app: the app's own pages (a path) open in place, another site (its address) in a new tab. */
export const AppLink = ({ to, ...rest }: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) =>
  to.startsWith("/") ? <Link to={to} {...rest} /> : <a href={to} target="_blank" rel="noopener noreferrer" {...rest} />;

/** One place of the app's bar: where it leads, its word, its icon (or the player's portrait), and whether it is here. */
type AppBarPlace = {
  to: string;
  /** A place that opens over the page instead of leading anywhere (Connect), lit when it stands in the page's place. */
  onSelect?: () => void;
  /** What the place does, by name (`data-action`), for a script to find it whatever its word or position: "connect". */
  action?: "connect";
  label: string;
  icon?: IconMeaning;
  /** The player's portrait: the place shows the player (their name and portrait) instead of its word and icon. */
  portrait?: string;
  /** The place's own word where it shows the player ("You"): what assistive technology names it, with the player. */
  place?: string;
  badge?: ReactNode;
  sealed?: boolean;
  current: boolean;
  pending?: boolean;
};

/**
 * The desktop's bar across the top of every page, over the page's painting: the app's mark, its places with their icons
 * and the current one in the accent, then at its right end the page's notice (offline, an update, install) and the
 * player, who opens You. A full-screen step keeps the mark and the notice alone.
 */
export const AppTopBar = ({
  mark,
  places,
  player,
  end,
  notice,
}: {
  mark: ReactNode;
  places: readonly AppBarPlace[];
  player: AppBarPlace | null;
  end?: ReactNode;
  notice?: ReactNode;
}) => (
  <header data-band="bar" className="app-bar">
    <span data-role="lockup">{mark}</span>
    <nav aria-label={wordTable.appState.tabs} className="app-bar__places">
      {places.map((place) => (
        <AppBarLink key={place.to} place={place} />
      ))}
    </nav>
    <span className="app-bar__end">
      {notice ? <div data-band="notice">{notice}</div> : null}
      {end}
      {player && <AppBarLink place={player} />}
    </span>
  </header>
);

const AppBarLink = ({ place }: { place: AppBarPlace }) =>
  place.pending ? (
    <span data-role="tab" data-state="unknown" aria-busy="true" className="app-bar__place">
      <span className="app-skeleton w-20" aria-hidden="true">
        <i />
      </span>
    </span>
  ) : place.onSelect ? (
    <button
      type="button"
      data-role="tab"
      data-action={place.action}
      aria-current={place.current ? "page" : undefined}
      onClick={place.onSelect}
      className="app-bar__place"
    >
      {place.icon && <Icon name={place.icon} size={24} />}
      {place.label}
    </button>
  ) : (
    <AppLink
      to={place.to}
      data-role="tab"
      aria-current={place.current ? "page" : undefined}
      aria-label={place.place !== undefined ? `${place.place}: ${place.label}` : undefined}
      data-player={place.portrait !== undefined || undefined}
      className={cn("app-bar__place", place.portrait !== undefined && "app-bar__player app-bar__well")}
    >
      {place.portrait !== undefined ? (
        <>
          <span className="app-bar__name" title={place.label}>
            {place.label}
          </span>
          <span className="relative inline-flex">
            <AppPortrait src={place.portrait} name={place.label} size="sm" own sealed={place.sealed} />
            {place.badge}
            {place.sealed && (
              <span className="absolute -bottom-1 -right-1">
                <SealHolderMark held size={16} />
              </span>
            )}
          </span>
        </>
      ) : (
        <>
          {place.icon && <Icon name={place.icon} size={24} />}
          {place.label}
        </>
      )}
    </AppLink>
  );

/**
 * The app's one panel: its name (its icon before it, a cue at its end) over a rule, then its body. A panel about one
 * game or mode carries that mode's painting in its head. `flush` lets a list run to its edges; `fill` gives its body the
 * panel's height, for a body that scrolls inside it (a chat). `className` places it, never its look; `label` names it.
 */
export const AppPanel = ({
  title,
  icon,
  painting,
  cue,
  flush = false,
  fill = false,
  className,
  label,
  children,
}: {
  title?: ReactNode;
  icon?: IconMeaning;
  painting?: Painting;
  cue?: ReactNode;
  flush?: boolean;
  fill?: boolean;
  className?: string;
  label?: string;
  children: ReactNode;
}) => (
  <section
    className={cn("app-panel", className)}
    aria-label={label}
    data-flush={flush || undefined}
    data-fill={fill || undefined}
  >
    {title !== undefined && (
      <header className="app-panel__head" data-painted={painting !== undefined || undefined}>
        {painting && <img className="app-panel__painting" alt="" {...paintingSources(painting)} sizes="50vw" />}
        {icon && <Icon name={icon} size={26} />}
        <h2>{title}</h2>
        {cue !== undefined && <span className="app-panel__cue">{cue}</span>}
      </header>
    )}
    <div className="app-panel__body">{children}</div>
  </section>
);

/**
 * A figure that is the point of its panel (the countdown, a rank, the seats taken), with what it counts under it. A
 * figure that names a resource, a troop or a rank takes its icon: never a bare number.
 */
export const AppFigure = ({
  value,
  label,
  tone,
  icon,
}: {
  value: ReactNode;
  label?: ReactNode;
  tone?: Tone | "gold";
  icon?: IconMeaning;
}) => (
  <span className="app-figure" data-tone={tone}>
    <span className="app-figure__value">
      {icon && <Icon name={icon} size={44} />}
      {value}
    </span>
    {label !== undefined && <span className="app-figure__label">{label}</span>}
  </span>
);

/**
 * Something the page must say: its icon where one tells it at a glance, its line, why, and what the player can do about
 * it (Try again where trying again can help; Update, Later). Where its icon and actions already say it all (Install),
 * it has no line, only a name for assistive technology, so it stays one row in a desktop's bar and above a phone's tabs.
 */
export const AppNotice = ({
  tone,
  icon,
  actions,
  stacks = false,
  ...words
}: {
  tone?: Tone;
  icon?: IconMeaning;
  actions?: ReactNode;
  stacks?: boolean;
} & ({ line: string } | { label: string })) => (
  <div
    className="app-notice"
    data-tone={tone}
    data-stacks={stacks || undefined}
    role={tone === "bad" ? "alert" : "status"}
    aria-label={"label" in words ? words.label : undefined}
  >
    {icon && <Icon name={icon} size={22} />}
    {"line" in words && <span className="app-notice__words">{words.line}</span>}
    {actions}
  </div>
);

/** A player's portrait in its ring; the player's own ring in the accent. An initial where there is no portrait. */
const AppPortrait = ({
  src,
  name,
  size = "md",
  own = false,
  sealed = false,
}: {
  src?: string;
  name: string;
  /** fill: as wide as its cell (a picker's square). */
  size?: "sm" | "md" | "lg" | "fill";
  own?: boolean;
  sealed?: boolean;
}) => (
  <span
    className="app-portrait"
    data-size={size}
    data-own={own || undefined}
    data-sealed={sealed || undefined}
    title={name}
  >
    {src ? <img src={src} alt="" /> : <span>{name.slice(0, 1).toUpperCase()}</span>}
  </span>
);

export const AppPageHead = ({ title }: { title: ReactNode }) => (
  <header className="app-page-head">
    <h1>{title}</h1>
  </header>
);

/**
 * The one layer that opens over the page (a dialog, Connect, a holding's sheet): the page dimmed behind it and inert
 * while it is open, so neither a pointer nor the keyboard reaches the page until it closes. The keyboard's focus moves
 * into it as it opens, stays in it (Tab and Shift+Tab go round its controls), and goes back to what opened it once it
 * closes. It closes as a sheet does: a press beside it, Escape, or the system back. `sheet` rises from the foot, as wide as the screen, instead of standing
 * in the middle. It is drawn at the body's end, whoever opens it: inside a panel (whose backdrop filter holds fixed
 * children to the panel) it would open in the panel rather than over the page.
 */
export const AppModalLayer = ({
  onClose,
  sheet = false,
  children,
}: {
  onClose: () => void;
  sheet?: boolean;
  children: ReactNode;
}) => {
  const layer = useRef<HTMLDivElement>(null);
  useModalLayer(layer, onClose);
  return createPortal(
    <div
      ref={layer}
      data-surface="shell"
      className={cn("app-scrim", sheet && "app-scrim--sheet")}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {children}
    </div>,
    document.body,
  );
};
