import "./frontier-bar.css";

import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudSegment } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useHudLayout, useHudSideways } from "@/hooks/helpers/use-compact-hud";
import { useHudFrame } from "@/ui/layouts/hud-for";
import { usePartShown } from "../opening/opening-context";

import {
  layerEntries,
  type LayerEntry,
  type LayerKey,
  type PlaceSwitchProps,
  shownLayerKey,
} from "../frame/use-switch-view";
import { useHudPopover } from "./hud-popover";

const LayerMenuList = ({ entries, onClose }: { entries: readonly LayerEntry[]; onClose: () => void }) => (
  <div role="tablist" aria-label={words.mapView} data-surface-deep-switch className="frontier-place-menu__list">
    {entries.map((entry) => (
      <button
        key={entry.key}
        type="button"
        role="tab"
        className="ui-row frontier-place-row"
        data-depth={entry.depth === undefined ? undefined : String(entry.depth)}
        data-locked={entry.locked || undefined}
        aria-label={entry.label}
        aria-selected={entry.selected}
        disabled={entry.locked}
        onClick={() => {
          onClose();
          entry.choose();
        }}
      >
        <Icon name={entry.locked ? "lock" : entry.mark} size={26} />
        <span className="frontier-place-row__text">
          <span className="frontier-place-row__name">{entry.label}</span>
          {entry.line && <span className="frontier-place-row__line">{entry.line}</span>}
        </span>
        {entry.selected && <Icon name="check" size={16} className="frontier-place-row__check" />}
      </button>
    ))}
  </div>
);

const usePlaceSwitchState = (
  props: PlaceSwitchProps & { lines?: Partial<Record<LayerKey, string>> },
  placement: "below" | "above" = "below",
) => {
  const depthsShown = usePartShown("depth-tabs");
  const entries = layerEntries(props, useHudFrame())
    .filter((entry) => entry.depth === undefined || depthsShown)
    .map((entry) => ({ ...entry, line: entry.locked ? entry.line : props.lines?.[entry.key] }));
  const shownKey = shownLayerKey(props.layers);
  const shown = entries.find((entry) => entry.key === shownKey) ?? entries[0]!;
  const inRealm = !props.isMapView;
  const { open, close, triggerProps, popover } = useHudPopover(placement);
  const layout = useHudLayout();
  return { entries, shown, inRealm, open, close, triggerProps, popover, layout, single: entries.length === 1 };
};

const pillPress = ({
  single,
  shown,
  triggerProps,
}: {
  single: boolean;
  shown: LayerEntry;
  triggerProps: ReturnType<typeof useHudPopover>["triggerProps"];
}) => (single ? { onClick: shown.choose } : { ...triggerProps, "aria-haspopup": "true" as const });

export const PlaceSwitch = ({
  realm,
  lines,
  ...props
}: PlaceSwitchProps & { realm?: { mark: IconMeaning }; lines?: Partial<Record<LayerKey, string>> }) => {
  const { entries, shown, inRealm, open, close, triggerProps, popover, layout, single } = usePlaceSwitchState({
    ...props,
    lines,
  });
  return (
    <div
      role="group"
      aria-label={words.mapView}
      data-place-switch=""
      data-place={inRealm ? words.realm : shown.label}
      data-hud-part=""
      className="ui-popover frontier-place-switch pointer-events-auto"
    >
      <button
        type="button"
        aria-label={words.realm}
        aria-pressed={inRealm}
        disabled={props.canOpenRealm === false}
        className="ui-pick frontier-place-switch__realm"
        onClick={() => {
          close();
          props.onGoRealm();
        }}
      >
        <Icon name={realm?.mark ?? "realm"} size={22} />
        <span className="frontier-place-switch__word">{words.realm}</span>
      </button>
      <HudSegment
        {...pillPress({ single, shown, triggerProps })}
        aria-label={`${words.mapView}, ${shown.label}`}
        data-place-pill=""
        className="frontier-place-pill"
      >
        <Icon name={shown.mark} size={22} />
        <span className="frontier-place-pill__name">{shown.label}</span>
        {!single && <Icon name={open ? "chevron-up" : "chevron-down"} size={14} />}
      </HudSegment>
      {popover(<LayerMenuList entries={entries} onClose={close} />, {
        className: "ui-popover frontier-place-popover",
        layout,
      })}
    </div>
  );
};

export const PhonePlaceTabs = ({
  realm,
  lines,
  surfaceOpen = false,
  ...props
}: PlaceSwitchProps & {
  realm?: { mark: IconMeaning };
  lines?: Partial<Record<LayerKey, string>>;
  surfaceOpen?: boolean;
}) => {
  const sideways = useHudSideways();
  const { entries, shown, inRealm, open, close, triggerProps, popover, layout, single } = usePlaceSwitchState(
    { ...props, lines },
    sideways ? "below" : "above",
  );
  return (
    <div
      role="group"
      aria-label={words.mapView}
      data-place-switch=""
      data-place={inRealm ? words.realm : shown.label}
      className="contents"
    >
      <button
        type="button"
        aria-label={words.realm}
        aria-current={inRealm && !surfaceOpen ? "page" : undefined}
        disabled={props.canOpenRealm === false}
        className="frontier-tab frontier-place-switch__realm"
        onClick={() => {
          close();
          props.onGoRealm();
        }}
      >
        <span className="frontier-tab__icon">
          <Icon name={realm?.mark ?? "realm"} size={24} loading="eager" decoding="sync" />
        </span>
        <span className="frontier-tab__label">{words.realm}</span>
      </button>
      <button
        type="button"
        {...pillPress({ single, shown, triggerProps })}
        aria-label={`${words.mapView}, ${shown.label}`}
        aria-current={!inRealm && !surfaceOpen ? "page" : undefined}
        data-place-pill=""
        className="frontier-tab frontier-tab--layer"
      >
        <span className="frontier-tab__icon">
          <Icon name={shown.mark} size={24} loading="eager" decoding="sync" />
        </span>
        <span className="frontier-tab__label frontier-tab__label--layer">
          <span>{shown.label}</span>
          {!single && <Icon name={open ? "chevron-up" : "chevron-down"} size={11} />}
        </span>
      </button>
      {popover(<LayerMenuList entries={entries} onClose={close} />, {
        className: "ui-popover frontier-place-popover",
        layout,
      })}
    </div>
  );
};
