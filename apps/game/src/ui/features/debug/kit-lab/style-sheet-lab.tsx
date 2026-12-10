import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words, rankedText } from "@/ui/design-system/kit/words";
import { GameProvider } from "@/hooks/context/game-context";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { useDocumentClass } from "@/hooks/use-document-class";
import { Icon } from "@/ui/design-system/icon";
import AtomButton from "@/ui/design-system/atoms/button";
import { OVERLAY_SURFACE_BASE } from "@/ui/design-system/atoms/overlay-surface";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { TipLine } from "@/ui/design-system/kit/named-tips";
import { Sheet as KitSheet } from "@/ui/design-system/kit/sheet";
import { costLine } from "@/ui/design-system/kit/price-faces";
import { SurfaceFrame } from "@/ui/design-system/molecules/popover";
import { Tooltip } from "@/ui/design-system/molecules/tooltip";
import {
  HudActions,
  HudBubble,
  HudButton,
  HudCheck,
  HudCard,
  HudMedallion,
  HudChip,
  HudConfirm,
  HudCost,
  HudEmpty,
  HudEventRow,
  HudField,
  HudIconButton,
  HudLoading,
  HudMenu,
  HudMeter,
  HudStamina,
  HudNumberField,
  HudMinimapFrame,
  HudNotice,
  HudPanel,
  HudTier,
  HudPill,
  HudPortrait,
  HudRelic,
  HudRing,
  HudRow,
  HudSelect,
  HudSlider,
  HudSetting,
  HudSkeleton,
  HudSwitch,
  HudTableHead,
  HudTableRow,
  HudTabs,
  HudTierChip,
  HudTroopAmount,
  HudTransfer,
  HudSheet,
  HudWindow,
  HudWindowFoot,
} from "@/ui/design-system/kit/hud-elements";
import { LoadingAnimation } from "@/ui/design-system/molecules/loading-animation";
import { playerReadings } from "@/ui/features/world/containers/top-header/identity-chip";
import { HUD_DERIVED, HUD_MODES, HUD_SHEET, HUD_TYPE, type HudMode } from "@/tokens";
import { FeedRowLine } from "@/ui/features/event-feed/feed-row-line";
import { NoticeCardView } from "@/ui/features/event-feed/quick-feed";
import { TriumphBanner } from "@/ui/features/frontier/aspect/triumph-announcements";
import { DEEP_SITE_FACES } from "@/ui/features/frontier/deep/deep-site-faces";
import {
  buildDeepAttackHeadline,
  buildDeepCaptureHeadline,
  type DeepAttackKind,
} from "@/ui/features/news-headlines/capture-headline";
import { HeadlineCard } from "@/ui/features/news-headlines/news-headline-banner";
import { gameStartHeadline } from "@/ui/features/news-headlines/news-headline-bridge";
import { HoldingsList, useHoldings } from "@/ui/features/world/hud/holdings";
import { Medallion } from "@/ui/features/world/hud/medallion";
import { ProductionStatusBadge } from "@/ui/shared";
import { Token } from "@/three/map-plates/map-plate-token";
import { Plate } from "@/three/map-plates/map-plates";
import { plateSideStyle, type ArmyPlate, type StructurePlate } from "@/three/map-plates/map-plate-model";
import { orderTip } from "@/ui/features/frontier/hud/order-tip";
import { ActionType } from "@bibliothecadao/eternum";
import "@/three/map-plates/map-plates.css";
import { AppSurfacesSection } from "./app-surfaces-section";
import { LabTip } from "./lab-tip";
import { DeploySection } from "./deploy-section";
import { GlyphsSection } from "./glyphs-section";
import { MapContextSection } from "./map-context-section";
import { QuestPanelSection } from "./quest-panel-section";
import { DeviceContext, Element, type Device } from "./sheet-element";
import type { GameClientSetup, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { buildingName, BuildingType, DEEP_BEASTS, deepSites, ResourcesIds, siteName } from "@bibliothecadao/types";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { RELIC_KINDS, relicMeaning, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { relicCompactStat, relicName } from "@/ui/features/frontier/relics/relic-catalog";
import { Suspense, type ReactNode, useRef, useState } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { useSearchParams } from "react-router-dom";

import { eventStories, installFixtureGame, PLAYER } from "../../../../testing/frontier/fixture-game";
import { staminaShortfall } from "@/ui/design-system/kit/reasons";

const LAB_DEEP_SITE = deepSites.find(({ key }) => key === "altar")!.name;
const LAB_DEEP_ARCHIVE = deepSites.find(({ key }) => key === "foundation")!.name;
const LAB_TAKER = 0x111n;
const labAttack = (target: DeepAttackKind) =>
  buildDeepAttackHeadline({
    structureId: 1,
    site: { name: LAB_DEEP_SITE, icon: DEEP_SITE_FACES.altar.icon, at: null },
    target,
    aspect: 2,
    at: 0,
  });
const LAB_HEADLINES = [
  labAttack("guard-attacked"),
  labAttack("aspect-site-attacked"),
  labAttack("guard-fell"),
  buildDeepCaptureHeadline({
    structureId: 2,
    site: { name: LAB_DEEP_SITE, icon: DEEP_SITE_FACES.altar.icon, beast: DEEP_BEASTS.altar.name, at: null },
    newOwner: LAB_TAKER,
    takerAspect: 2,
    holderAspect: undefined,
    viewerAspects: new Set([2]),
    at: 0,
  }),
  buildDeepCaptureHeadline({
    structureId: 3,
    site: {
      name: LAB_DEEP_ARCHIVE,
      icon: DEEP_SITE_FACES.foundation.icon,
      beast: DEEP_BEASTS.foundation.name,
      at: null,
    },
    newOwner: LAB_TAKER,
    takerAspect: 3,
    holderAspect: 2,
    viewerAspects: new Set([2]),
    at: 0,
  }),
  gameStartHeadline(0),
];
const LAB_TRIUMPH = {
  aspectId: 2,
  stage: 2,
  name: words.aspectPage.triumph[2],
  rule: words.dayBanner.triumphRule[2](150),
  dayIndex: 4,
  timeLeft: "5h",
} as const;
const LAB_NOTICES = [
  { kind: "error", title: staminaShortfall(10, 30, 24), ttlMs: 6_000 },
  { kind: "success", title: "Transfer sent", description: "Arrives in 4m", ttlMs: 6_000 },
  { kind: "warning", title: "Wheat storage full", ttlMs: 6_000 },
  { kind: "info", title: "Day 2 opens in 1h", ttlMs: 6_000 },
] as const;

const MapContextWorld = lazyComponent(() => import("@/lab/sheet-map/view"), "MapContextWorld");

const STATES = ["rest", "hover", "pressed", "focus", "disabled"] as const;

/** Each game as its age of the lore, and the age's painting (public/images/landscapes). */
const AGE_NAMES: Record<HudMode, string> = {
  blitz: "Blitz · Age I",
  frontier: "Frontier · Age II",
  eternum: "Eternum · Age III",
};
const AGE_PAINTINGS: Record<HudMode, string> = {
  blitz: "/images/landscapes/blitz-spires-800.webp",
  frontier: "/images/landscapes/frontier-mist-800.webp",
  eternum: "/images/landscapes/eternum-restoration-800.webp",
};

type State = (typeof STATES)[number];

/**
 * Dev only: the HUD's style sheet at /lab/kit: the HUD scope of the token file (src/tokens.ts), editable here, its type
 * scale first, then every element built from it in every state, in each game mode and on a phone, each beside the
 * versions the game draws today. The owner iterates on the sheet here; the game takes it once approved.
 */
export const StyleSheetLab = () => {
  useDocumentClass("classic-hud");
  const [store] = useState(installFixtureGame);
  // The lab's Game and Device switches (`mode`, `device`).
  const [params] = useSearchParams();
  const asked = params.get("mode");
  const mode: HudMode = asked !== null && asked in HUD_MODES ? (asked as HudMode) : "blitz";
  const device: Device = params.get("device") === "phone" ? "phone" : "desktop";
  const sheetRef = useRef<HTMLDivElement>(null);
  return (
    <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: PLAYER } as never}>
      <div
        ref={sheetRef}
        data-hud-mode={mode}
        data-hud-device={device === "phone" ? "phone" : undefined}
        className="ui min-h-screen bg-[#0b1418] p-6"
      >
        <header data-lab-chrome className="mb-6 flex flex-wrap items-center gap-4 text-sm text-white/80">
          <h1 className="text-xl font-bold text-white">Style sheet</h1>
          <span>The HUD scope of src/tokens.ts on the left; the type scale, then each element in every state.</span>
          <span>{AGE_NAMES[mode]}</span>
        </header>
        <div className="flex items-start gap-6">
          <TokenEditor key={mode} target={sheetRef} mode={mode} />
          <DeviceContext.Provider value={device}>
            <main
              className={
                device === "phone"
                  ? "flex w-[390px] flex-none flex-col gap-4 rounded-[28px] border border-white/20 p-3"
                  : "flex min-w-0 flex-1 flex-col gap-6"
              }
            >
              <AgesSection />
              <TypeSection />
              <GlyphsSection />
              <ButtonsSection />
              <BubbleSection />
              <AmountSection />
              <TransferSection />
              <FieldSection />
              <MenuSection />
              <SettingsSection />
              <TooltipSection />
              <PanelSection />
              <TabsSection />
              <ChipsSection />
              <RelicSection />
              <RingSection />
              <MeterSection />
              <RowsSection />
              <CardSection />
              <QuestPanelSection />
              <EventsSection store={store} />
              <WindowSection />
              <SheetSection />
              <DeploySection />
              <ConfirmSection />
              <LoadingSection />
              <TopBarSection />
              <PlatesSection />
              <MapContextSection
                world={
                  <Suspense fallback={<p>Loading map comparison…</p>}>
                    <MapContextWorld />
                  </Suspense>
                }
              />
              <MinimapSection />
              <AppSurfacesSection />
            </main>
          </DeviceContext.Provider>
        </div>
        <Tooltip />
      </div>
    </GameProvider>
  );
};

/** One element: what it is for, the sheet's version in its states, and what the game draws today. */
/** A row of one element drawn in each state the lab can force. */
const StateRow = ({ label, render }: { label: string; render: (state: State) => ReactNode }) => (
  <div className="mb-3 grid grid-cols-[6rem_repeat(5,minmax(0,1fr))] items-center gap-3">
    <span data-lab-chrome className="text-xs text-white/60">
      {label}
    </span>
    {STATES.map((state) => (
      <div key={state} className="flex flex-col items-start gap-1">
        {render(state)}
      </div>
    ))}
  </div>
);

const StateHeads = () => (
  <div data-lab-chrome className="mb-2 grid grid-cols-[6rem_repeat(5,minmax(0,1fr))] gap-3 text-xs text-white/50">
    <span />
    {STATES.map((state) => (
      <span key={state}>{state}</span>
    ))}
  </div>
);

/** Today's HUD text sizes (Tailwind classes and stylesheets across the HUD's code), smallest first. */
const TODAY_SIZES = [8, 9, 10, 11, 12, 13, 13.2, 14, 15, 15.6, 16, 17, 18, 20, 22, 24, 34] as const;
/** Each role's class, written out so Tailwind generates it. */
const ROLE_CLASS: Record<keyof typeof HUD_TYPE, string> = {
  hero: "text-hud-hero",
  display: "text-hud-display",
  title: "text-hud-title",
  body: "text-hud-body",
  strong: "text-hud-strong",
  label: "text-hud-label",
  badge: "text-hud-badge",
};
const ROLE_SAMPLES: Record<keyof typeof HUD_TYPE, string> = {
  hero: "Temtinos",
  display: "Military",
  title: "Structure Tile · Guards",
  body: "Sacred Hyperstructure of Destiny, held by The Vanguard",
  strong: "1,576 · Deploy",
  label: "points/min · 3/4 · 13m · 0·103",
  badge: "1.2K",
};

const TypeSection = () => (
  <Element
    name="Type scale"
    rule="A handful of sizes and weights, each named by its role; a HUD text takes a role, never a size."
    sheet={
      <div className="flex flex-col gap-3">
        {(Object.keys(HUD_TYPE) as (keyof typeof HUD_TYPE)[]).map((role) => (
          <div key={role} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-3">
            <span data-lab-chrome className="font-mono text-xs text-white/60">
              {role} {HUD_TYPE[role].size}/{HUD_TYPE[role].weight}
            </span>
            <span className={ROLE_CLASS[role]} style={{ color: "rgb(var(--hud-ink))" }}>
              {ROLE_SAMPLES[role]}
            </span>
          </div>
        ))}
      </div>
    }
    today={
      <div className="flex flex-col gap-1">
        <span data-lab-chrome className="text-xs text-white/50">
          {TODAY_SIZES.length} sizes and 5 weights in the HUD's code today (text-xs is 15.6px there, text-sm 14px):
        </span>
        {TODAY_SIZES.map((size) => (
          <span key={size} style={{ fontSize: `${size}px` }} className="font-ui leading-tight text-gold">
            {size}px · Guards 1,576
          </span>
        ))}
      </div>
    }
  />
);

const forced = (state: State) => (state === "rest" || state === "disabled" ? undefined : state);

const ButtonsSection = () => (
  <Element
    name="Button"
    rule="Primary is a screen's one verb, secondary sits beside it, quiet is a way out; an icon button is a square secondary. A button carries its verb only: what it costs is one compact line beside it, as the order line writes it, never a price on the button. A press that sends holds its button until the send settles, so it cannot send twice."
    sheet={
      <>
        <StateHeads />
        {(["primary", "secondary", "quiet"] as const).map((kind) => (
          <StateRow
            key={kind}
            label={kind}
            render={(state) => (
              <HudButton kind={kind} data-state={forced(state)} disabled={state === "disabled"}>
                {kind === "primary" ? "Deploy" : kind === "secondary" ? "Transfer" : "Cancel"}
              </HudButton>
            )}
          />
        ))}
        <span className="flex items-center gap-3">
          <span data-lab-chrome className="text-xs text-white/50">
            sends (held 2s):
          </span>
          <HudButton kind="primary" onClick={() => new Promise((resolve) => setTimeout(resolve, 2_000))}>
            Swap
          </HudButton>
        </span>
        <StateRow
          label="with icon"
          render={(state) => (
            <HudButton kind="primary" icon="military" data-state={forced(state)} disabled={state === "disabled"}>
              Deploy
            </HudButton>
          )}
        />
        <StateRow
          label="with a count"
          render={(state) => (
            <HudButton kind="primary" icon="notifications" data-state={forced(state)} disabled={state === "disabled"}>
              Attention
              <HudChip tone="bad">3</HudChip>
            </HudButton>
          )}
        />
        <StateRow
          label="icon"
          render={(state) => (
            <HudIconButton
              icon="transfer"
              label="Transfer"
              data-state={forced(state)}
              disabled={state === "disabled"}
            />
          )}
        />
        <StateRow
          label="small"
          render={(state) => (
            <HudButton kind="secondary" size="sm" data-state={forced(state)} disabled={state === "disabled"}>
              Max
            </HudButton>
          )}
        />
        <StateRow
          label="small icon"
          render={(state) => (
            <HudIconButton
              icon="edit"
              label="Rename"
              kind="quiet"
              size="sm"
              data-state={forced(state)}
              disabled={state === "disabled"}
            />
          )}
        />
        <StateRow
          label="toggle"
          render={(state) => (
            <span className="flex gap-2">
              <HudIconButton
                icon="star"
                label="Pin to the top"
                kind="quiet"
                size="sm"
                aria-pressed={false}
                data-state={forced(state)}
              />
              <HudIconButton
                icon="star"
                label="Unpin from the top"
                kind="quiet"
                size="sm"
                aria-pressed
                data-state={forced(state)}
              />
            </span>
          )}
        />
        <StateRow
          label="with its cost"
          render={(state) => (
            <span className="flex flex-col items-center gap-1">
              <HudButton kind="primary" icon="move" data-state={forced(state)} disabled={state === "disabled"}>
                Move
              </HudButton>
              <HudCost
                line={costLine([
                  { of: "stamina", amount: 20 },
                  { of: "wheat", amount: 2 },
                ])}
              />
            </span>
          )}
        />
        <StateRow
          label="busy"
          render={() => (
            <HudButton kind="primary" busy="Sending…">
              Raise an army
            </HudButton>
          )}
        />
        <StateRow
          label="danger"
          render={(state) => (
            <span className="flex gap-2">
              <HudButton kind="danger" data-state={forced(state)} disabled={state === "disabled"}>
                Disband
              </HudButton>
              <HudIconButton
                icon="trash"
                label="Delete army"
                kind="danger"
                size="sm"
                data-state={forced(state)}
                disabled={state === "disabled"}
              />
            </span>
          )}
        />
      </>
    }
    today={
      <>
        {(["default", "primary", "gold", "outline", "secondary", "success", "red", "danger", "opaque"] as const).map(
          (variant) => (
            <AtomButton key={variant} variant={variant}>
              {variant}
            </AtomButton>
          ),
        )}
        <AtomButton variant="outline" size="xs">
          outline xs
        </AtomButton>
        <AtomButton variant="gold" disabled>
          gold disabled
        </AtomButton>
      </>
    }
  />
);

const AmountSection = () => {
  const [value, setValue] = useState(1_000);
  const [today, setToday] = useState(200);
  return (
    <Element
      name="Troop amount"
      rule="How many troops, for a quick deploy: the count typed, out of how many can (that fit, when the army's room runs out first), +500 per press, and Max."
      sheet={
        <div className="flex max-w-xl flex-col gap-3">
          <HudTroopAmount name="Paladins" value={value} most={1_800} held={2_000} onChange={setValue} />
          <HudTroopAmount name="Knights" value={500} most={500} held={500} onChange={() => undefined} />
          <HudTroopAmount name="Archers" value={0} most={0} held={0} disabled onChange={() => undefined} />
        </div>
      }
      today={
        <div className="flex w-full flex-col gap-3">
          <HudTroopAmount name="Troops" value={today} most={500} held={500} onChange={setToday} />
          <HudTroopAmount name="Troops" value={500} most={500} held={500} onChange={() => undefined} />
        </div>
      }
    />
  );
};

const TransferSection = () => {
  const [share, setShare] = useState(35);
  const [troops, setTroops] = useState(120);
  const [rows, setRows] = useState([
    { icon: "wheat" as const, name: "Wheat", held: 6_400, value: 1_200 },
    { icon: "wood" as const, name: "Wood", held: 2_100, value: 0 },
    { icon: "essence" as const, name: "Essence", held: 380, value: 380 },
  ]);
  return (
    <Element
      name="Transfer sliders"
      rule="What a transfer moves: one row per resource, its painting, name and what is held, a slider, quick shares of what is held (25%, 50%, 75%, Max) and the amount typed."
      sheet={
        <div className="max-w-2xl">
          <HudTransfer
            rows={rows.map((row, index) => (index === 1 ? { ...row, state: "hover" } : row))}
            onChange={(index, amount) =>
              setRows((current) => current.map((row, at) => (at === index ? { ...row, value: amount } : row)))
            }
          />
          <div className="mt-4 flex max-w-sm flex-col gap-2">
            <span data-lab-chrome className="text-xs text-white/50">
              The slider on its own (Production&apos;s automation share), and disabled:
            </span>
            <HudSlider label="Labor share" value={share} max={100} onChange={setShare} />
            <HudSlider label="Labor share, closed" value={40} max={100} disabled onChange={() => undefined} />
            <span data-lab-chrome className="text-xs text-white/50">
              From one, stopped where the wheat runs out (Frontier&apos;s deploy):
            </span>
            <HudSlider label="Troops" value={troops} min={1} max={500} stop={320} onChange={setTroops} />
          </div>
        </div>
      }
      today={
        <span className="text-sm text-white/70">
          Today the Transfer window types each amount in a field (economy/transfers/transfer-window.tsx); the owner
          found the sliders it had before worked better.
        </span>
      }
    />
  );
};

const BubbleSection = () => (
  <Element
    name="Action bubble and badge"
    rule="The HUD's round actions: a painting in a disc, its word under it, a count to act on as a badge on the rim."
    sheet={
      <>
        <StateHeads />
        <StateRow
          label="bubble"
          render={(state) => (
            <HudBubble
              icon="military"
              word="Military"
              count={state === "rest" ? 2 : undefined}
              state={forced(state)}
              disabled={state === "disabled"}
            />
          )}
        />
        <StateRow label="open" render={() => <HudBubble icon="transfer" word="Transfer" pressed />} />
        <StateRow
          label="ready"
          render={() => <HudBubble icon="production" word="Production" count={3} countTone="good" />}
        />
        <span className="flex items-center gap-3">
          <span data-lab-chrome className="text-xs text-white/50">
            over snow:
          </span>
          <span data-lab-ground="snow" className="flex items-center gap-3 rounded-lg bg-[#e9eef1] p-3">
            <HudBubble icon="build" word="Build" />
            <HudBubble icon="production" word="Production" />
            <HudPill label="Chat strip" onPress={() => undefined}>
              {[
                <span key="last" className="flex items-center gap-1.5">
                  <Icon name="chat" size={20} />
                  djizus: ohayo
                </span>,
              ]}
            </HudPill>
          </span>
        </span>
      </>
    }
    today={<HudBubble icon="military" word="Military" />}
  />
);

const FieldSection = () => {
  const [name, setName] = useState("Egonal");
  const [amount, setAmount] = useState("1,000");
  const [troops, setTroops] = useState(100);
  const [price, setPrice] = useState(0.25);
  return (
    <Element
      name="Field"
      rule="What is typed (a name, a search, an amount), in a well as wide as its container; focus rings it in the accent. It takes an input's own props (type, inputMode, maxLength, autoFocus, a key handler). A number set in steps has a step down and up either side; every amount reads whole units, its sign and its bounds as typed; a decimal one (a price) its fraction too."
      sheet={
        <div className="grid grid-cols-2 gap-4">
          <HudField value={name} maxLength={30} aria-label="Realm name" onChange={setName} />
          <HudField value="" placeholder="Search a realm" icon="search" onChange={() => undefined} />
          <HudField value="Egonal" state="focus" onChange={() => undefined} />
          <HudField value="Egonal" disabled onChange={() => undefined} />
          <HudField value={amount} inputMode="numeric" aria-label="Wheat to sell" onChange={setAmount} />
          <HudNumberField label="Troops" value={troops} min={1} max={500_000} step={100} onChange={setTroops} />
          <HudNumberField label="Lords per wheat" value={price} max={Infinity} decimals onChange={setPrice} />
        </div>
      }
    />
  );
};

const AUTOMATION = [
  { value: "smart", label: "Smart" },
  { value: "custom", label: "Custom" },
  { value: "off", label: "Off" },
  { value: "idle", label: "Idle", disabled: true, hint: "Level 2" },
] as const;

/** A select that opens: arrows move, Enter chooses, Escape or a press outside closes. */
const LabSelect = () => {
  const [mode, setMode] = useState<(typeof AUTOMATION)[number]["value"]>("smart");
  return <HudSelect label="Automation" value={mode} options={AUTOMATION} onChange={setMode} />;
};

const MenuSection = () => (
  <Element
    name="Select"
    rule="A choice opened from its trigger: the items, the chosen one checked, a rule between groups. As wide as its choice and never wider than where it sits. Never the browser's own select, which draws in its own colours. The map has no menu of orders: a right-click acts at once."
    sheet={
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex flex-col gap-3">
          <LabSelect />
          <HudSelect label="Automation" value="smart" options={AUTOMATION} onChange={() => undefined} state="hover" />
          <HudSelect label="Automation" value="smart" options={AUTOMATION} onChange={() => undefined} state="focus" />
          <HudSelect label="Automation" value="smart" options={AUTOMATION} onChange={() => undefined} disabled />
        </div>
        <HudMenu
          items={[
            { label: "Smart", checked: true },
            { label: "Custom", state: "hover" },
            { label: "Off" },
            { kind: "rule" },
            { label: "Idle", disabled: true, hint: "Level 2" },
          ]}
        />
      </div>
    }
    today={
      <span className="text-sm text-white/70">
        Today: every select on the HUD is this one (a holding's automation, a hyperstructure's access and source, the
        bank's resource, the structure picker), and pnpm hud:check refuses a raw select.
      </span>
    }
  />
);

const SettingsSection = () => {
  const [tips, setTips] = useState(true);
  const [music, setMusic] = useState(false);
  const [checked, setChecked] = useState(true);
  return (
    <Element
      name="Switch, checkbox and settings"
      rule="On or off at once (a switch), one of several chosen together (a checkbox); a setting row names what it sets."
      sheet={
        <div className="flex max-w-md flex-col">
          <HudSetting name="Next up tips">
            <HudSwitch on={tips} label="Next up tips" onChange={setTips} />
          </HudSetting>
          <HudSetting name="Music">
            <HudSwitch on={music} label="Music" onChange={setMusic} state="focus" />
          </HudSetting>
          <HudSetting name="Show armies">
            <HudCheck checked={checked} label="Show armies" onChange={setChecked} />
          </HudSetting>
          <HudSetting name="Sound">
            <HudSwitch on={false} label="Sound" disabled onChange={() => undefined} />
          </HudSetting>
        </div>
      }
    />
  );
};

const MeterSection = () => (
  <Element
    name="Meter"
    rule="How full a thing is: production, a load; the fill in a tone. Stamina is the meter cut into a segment per explore (20 stamina), the same bar on every army, slot, guard and map plate. A medallion is a sign of the day: its painting in a ring, a badge at the bottom right. The sun's ring fills with the day gone, its hours left the badge, toned near the day's end; a Triumph's ring drains with its time left, green; a bane's ring fills with the players who broke it, the badge counting them against those it needs, crimson."
    sheet={
      <div className="flex max-w-xs flex-col gap-3">
        <HudStamina stamina={{ current: 86, max: 140, perExplore: 20 }} />
        <HudStamina stamina={{ current: 86, max: 140, perExplore: 20 }} filling />
        <HudStamina stamina={{ current: 86, max: 140, perExplore: 20 }} gain={36} />
        <HudMeter share={0.35} label="Production" />
        <HudMeter share={0.9} tone="warn" label="Storage" />
        <HudMeter share={0.1} tone="bad" label="Food" />
        <div className="flex gap-3">
          <HudMedallion
            icon="sun"
            label={words.dayBanner.today}
            share={0.3}
            tone="calm"
            badge={words.dayLeftCompact(3 * 3600)}
            size="md"
          />
          <HudMedallion
            icon="sun"
            label={words.dayBanner.today}
            share={0.92}
            tone="ember"
            badge={words.dayLeftCompact(20 * 60)}
            size="md"
          />
          <HudMedallion
            icon="stamina"
            label={words.aspectPage.triumph[2]}
            share={0.6}
            tone="good"
            badge={words.dayLeftCompact(3 * 3600)}
          />
        </div>
      </div>
    }
    today={
      <span className="text-sm text-white/70">
        Today: the stamina bar, the guard slot bars and the store bars, each drawn on its own.
      </span>
    }
  />
);

const ConfirmSection = () => (
  <Element
    name="Confirm"
    rule="Only in Frontier, and only where an action cannot be undone: the question in red, what is lost, the way back, the verb. Blitz and Eternum have none; time is of the essence, so a verb acts at once."
    sheet={
      <div className="flex flex-wrap gap-4">
        <HudConfirm
          question={words.armyManagement.confirmDelete}
          verb={words.armyManagement.remove}
          tone="bad"
          onConfirm={() => undefined}
          onCancel={() => undefined}
        >
          <span className="ui-row__detail">Its 300 Paladins are lost; a deployed army never goes home.</span>
        </HudConfirm>
      </div>
    }
  />
);

const LoadingSection = () => (
  <Element
    name="Loading and empty"
    rule="An answer on its way (a spinner and what is awaited), rows standing in for a list, and nothing yet said once with what would fill it."
    sheet={
      <div className="flex flex-wrap items-start gap-8">
        <HudLoading line="Loading your realms…" />
        <div className="w-56">
          <HudSkeleton rows={3} />
        </div>
        <div className="w-64">
          <HudPanel title="Events">
            <HudEmpty icon="clock" line="Nothing has happened yet." />
          </HudPanel>
        </div>
        <div className="w-64">
          <HudPanel title="Armies">
            <HudEmpty
              icon="military"
              line="No army in the field."
              action={
                <HudButton kind="secondary" size="sm">
                  Raise an army
                </HudButton>
              }
            />
          </HudPanel>
        </div>
      </div>
    }
    today={
      <div className="flex flex-col gap-3">
        <LoadingAnimation />
        <span className="text-sm text-white/70">
          Empty states today: each panel's own sentence and style ("No resources yet.").
        </span>
      </div>
    }
  />
);

/** The game's player chip as it draws today: name, rank, points and the game's goal. */
const LabPlayerPill = () => <HudPill>{playerReadings("clientlane")}</HudPill>;

const TopBarSection = () => (
  <Element
    name="Top bar and portrait"
    rule="The HUD's top line in one rounded strip, a rule between its readings; a portrait centred in its disc."
    sheet={
      <div className="flex flex-col items-start gap-4">
        <HudPill>
          {[
            <span key="p" className="flex items-center gap-2">
              <HudPortrait icon="knight-t1" label="clientlane" />
              <span className="font-semibold">clientlane</span>
            </span>,
            <span key="r" className="ui-row__detail">
              #1 · 310 points
            </span>,
            <span key="t" className="flex items-center gap-1">
              <HudChip>42m left</HudChip>
            </span>,
          ]}
        </HudPill>
      </div>
    }
    today={<LabPlayerPill />}
  />
);

/** The three ages side by side: each its painting, then the same elements in its colours. */
const AgesSection = () => (
  <Element
    name="Ages"
    rule="Each game wears its own accent and surface (Blitz torch amber, Frontier violet, Eternum gold); the elements never change, the primary stays gold."
    sheet={
      <div className="grid grid-cols-3 gap-4">
        {(Object.keys(HUD_MODES) as HudMode[]).map((mode) => (
          <div key={mode} data-hud-mode={mode} className="ui flex flex-col gap-3">
            <img src={AGE_PAINTINGS[mode]} alt={AGE_NAMES[mode]} className="h-28 w-full rounded-lg object-cover" />
            <span data-lab-chrome className="text-sm font-bold text-white">
              {AGE_NAMES[mode]}
            </span>
            <HudPanel title="Structure Tile" cue="3/4">
              <HudRow title="Egonal" detail="Kingdom · 1,455 guarding" selected />
            </HudPanel>
            <HudTabs
              tabs={[
                { key: "a", label: "Realms", count: 3 },
                { key: "b", label: "Camps", count: 1 },
              ]}
              value="a"
              onChange={() => undefined}
            />
            <div className="flex gap-2">
              <HudButton kind="secondary">Transfer</HudButton>
              <HudButton kind="primary">Deploy</HudButton>
            </div>
            <HudMeter share={0.6} label="Production" />
          </div>
        ))}
      </div>
    }
    today={
      <span className="text-sm text-white/70">
        Today: Blitz and Eternum share the War room's teal and gold, Frontier the warm ink; no game has its own colour.
      </span>
    }
  />
);

/** An element that shows today's tooltip on hover the way the game does: through the app's one tooltip store. */
const TodayTipAnchor = ({ label, content }: { label: string; content: ReactNode }) => {
  const setTooltip = useTooltipStore((state) => state.setTooltip);
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <span
      ref={ref}
      className="cursor-help rounded border border-white/20 px-2 py-1 text-xs text-white/80"
      onMouseEnter={() => setTooltip({ content, anchorElement: ref.current ?? undefined, position: "top" })}
      onMouseLeave={() => setTooltip(null)}
    >
      {label}
    </span>
  );
};

/** The map's order line as the game writes it (orderTip): an explore, a move, an attack, a stamina wait. */
const orderStep = (actionType: ActionType, staminaCost?: number) => ({
  hex: { col: 0, row: 0 },
  actionType,
  staminaCost,
});
const ORDER_LINES = [
  { path: [orderStep(ActionType.Move), orderStep(ActionType.Explore)], food: { wheat: 100, fish: 0 } },
  { path: [orderStep(ActionType.Move), orderStep(ActionType.Move, 10), orderStep(ActionType.Move, 10)] },
  { path: undefined, refusal: { reason: "stamina", need: 30 } as const, short: { held: 12, wait: 24 } },
].flatMap((order) => {
  const tip = orderTip({
    exploreStamina: 30,
    food: { wheat: 0, fish: 0 },
    explored: true,
    refusal: undefined,
    short: undefined,
    byRealm: false,
    ...order,
  });
  return tip ? [tip] : [];
});

const TooltipSection = () => (
  <Element
    name="Tooltip and the map's order line"
    rule="One tooltip; its words are its own. A line, what it costs on one compact line under it, why not (and when, to the second), and how, as a cue. The order lines are the game's own (orderTip): the action, then its exact cost."
    sheet={
      <div className="flex flex-wrap items-start gap-4">
        <LabTip line="Wheat, 1,200 held" />
        <LabTip line="Deploy an army here" />
        {ORDER_LINES.map((order) => (
          <LabTip key={rankedText(order.line)} line={order.line} cost={order.cost ?? undefined} />
        ))}
      </div>
    }
    today={
      <>
        <span data-lab-chrome className="w-full text-xs text-white/50">
          Hover each: the game's tooltip, filled as its callers fill it.
        </span>
        <TodayTipAnchor label="named tip (TipLine)" content={<TipLine line={staminaShortfall(10, 30, 24)} />} />
        <TodayTipAnchor label="plain string" content="Deploy an army here. Right-click." />
        <TodayTipAnchor label="caller's gold div" content={<div className="text-gold">Invite to tribe</div>} />
        <TodayTipAnchor
          label="order tip"
          content={
            <>
              <TipLine line="Move here · 2 wheat" />
              <span className="block text-center font-sans text-[11px] leading-snug text-kit-muted">Right-click</span>
            </>
          }
        />
        <span className="rounded border border-white/20 px-2 py-1 text-xs text-white/80" title="Native title tooltip">
          native title
        </span>
      </>
    }
  />
);

const PanelSection = () => (
  <Element
    name="Panel"
    rule="The HUD's one panel: a header band naming it (icon, title, a cue at its end) over a divider, then its body. Its chevron and title fold it, unless it never folds; a panel of parts stacks sections with a divider between each."
    sheet={
      <div className="grid grid-cols-2 gap-4">
        <HudPanel title="Next up" icon="hourglass" cue="1 of 4">
          <HudRow title="Your army can explore" detail="Right-click a tile beside your army" />
        </HudPanel>
        <HudPanel title="Next up" icon="hourglass" cue="1 of 4" defaultCollapsed>
          <HudRow title="Folded: the cue stays" />
        </HudPanel>
        <HudPanel title="Structure Tile · (-4, -3)" cue="1/1" collapsible={false}>
          <HudRow title="djizus" detail="Egonal" />
        </HudPanel>
        <HudPanel collapsible={false}>
          <p className="ui-row__detail">A panel with no header (the minimap's).</p>
        </HudPanel>
        <HudPanel divided>
          <HudPanel kind="section" title="Structure Tile · (-4, -3)" collapsible={false}>
            <HudRow title="djizus" detail="Egonal" />
          </HudPanel>
          <HudPanel kind="section" title="Guards" icon="defend" cue="2/4">
            <HudRow title="1,100 T1 Knights" />
          </HudPanel>
        </HudPanel>
      </div>
    }
    today={
      <div className={cn(OVERLAY_SURFACE_BASE, "w-72 rounded-lg p-3 text-sm text-gold")}>A local overlay surface</div>
    }
  />
);

const TabsSection = () => {
  const [tab, setTab] = useState<"realms" | "camps" | "rifts">("realms");
  return (
    <Element
      name="Tabs"
      rule="A strip of choices; the chosen one in gold over a gold rule, a count as a chip."
      sheet={
        <div className="flex flex-col gap-4">
          <HudTabs
            tabs={[
              { key: "realms", label: "Realms", count: 3, title: "Your realms: 3 of 3 settled" },
              { key: "camps", label: "Camps", count: 1 },
              { key: "rifts", label: "Rifts", count: 0, disabled: true },
            ]}
            value={tab}
            onChange={setTab}
          />
          <HudTabs
            tabs={[
              { key: "realms", label: "Transfer" },
              { key: "camps", label: "Arrivals", count: 2, countTone: "good" },
              { key: "rifts", label: "Balances" },
            ]}
            value="realms"
            onChange={() => undefined}
          />
          <HudTabs
            tabs={[
              { key: "realms", label: "rest" },
              { key: "camps", label: "hover" },
              { key: "rifts", label: "focus" },
            ]}
            value="realms"
            onChange={() => undefined}
            states={{ camps: "hover", rifts: "focus" }}
          />
          <HudPill>
            {[
              <HudTabs
                key="view"
                size="sm"
                tabs={[
                  { key: "realms", label: "Realm" },
                  { key: "camps", label: "World" },
                ]}
                value={tab === "realms" ? "realms" : "camps"}
                onChange={setTab}
              />,
            ]}
          </HudPill>
          <HudTabs
            tabs={[
              { key: "realms", icon: "realm", count: 3, ariaLabel: "Realms, 3" },
              { key: "camps", icon: "camp", count: 1, ariaLabel: "Camps, 1" },
              { key: "rifts", icon: "rift", count: 2, ariaLabel: "Rifts, 2" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
      }
    />
  );
};

const relicChip = (kind: RelicKind, rank: number) => ({
  icon: relicMeaning(kind),
  kind,
  gives: `${relicName({ kind, rank })} · ${relicCompactStat({ kind, rank })}`,
});

const RelicSection = () => (
  <Element
    name="Relic"
    rule="A relic: its painting, what it gives in its kind's colour, then its time (in a tone when it runs short) or how many are held."
    sheet={
      <div className="flex flex-col items-start gap-2">
        {RELIC_KINDS.map((kind, index) => (
          <HudRelic
            key={kind}
            {...relicChip(kind, index + 1)}
            trail={["3h 12m", "4m", "×2", "45m", "×1"][index]}
            trailTone={(["good", "bad", undefined, "warn", undefined] as const)[index]}
          />
        ))}
        <span data-lab-chrome className="mt-2 text-xs text-white/50">
          Held relics: working, ready to set to work (pressable, it breathes), only held:
        </span>
        <span className="flex gap-2">
          <HudRelic {...relicChip(RELIC_KINDS[0], 1)} trail="×1" state="active" />
          <HudRelic
            {...relicChip(RELIC_KINDS[1], 2)}
            trail="×2"
            state="ready"
            onPress={() => undefined}
            label={relicName({ kind: RELIC_KINDS[1], rank: 2 })}
          />
          <HudRelic {...relicChip(RELIC_KINDS[2], 1)} trail="×1" state="held" />
        </span>
      </div>
    }
    today={<span className="ui-row__detail">The game draws no relic chips.</span>}
  />
);

const ChipsSection = () => (
  <Element
    name="Chip"
    rule="A small tag: a count in gold, a state in its tone, a troop tier in its colour; a chest's rarity, common to legendary, its word on its own framed chip; a tier the player levels, its pips on that chip. An amount of something leads with its painting (two overlap), and is named whole for assistive technology."
    sheet={
      <div className="flex flex-wrap items-center gap-3">
        <HudChip>3</HudChip>
        <HudChip>1,455</HudChip>
        <HudChip tone="good">Ready</HudChip>
        <HudChip tone="warn">2m left</HudChip>
        <HudChip tone="bad">Under attack</HudChip>
        <HudChip icons={["wheat"]} label="Wheat">
          1,200
        </HudChip>
        <HudChip icons={["order-enlightenment", "troops"]} label="Returned">
          +40
        </HudChip>
        <HudChip icons={["labor"]} label="Labor" tone="bad" tip="The rest does not fit">
          +12
        </HudChip>
        <HudTierChip tier={1} />
        <HudTierChip tier={2} />
        <HudTierChip tier={3} />
        <HudTier tier={2} />
        <HudTier tier={4} />
      </div>
    }
  />
);

const RingSection = () => (
  <Element
    name="Ring badge"
    rule="A painting in a round well; buildings top left and the time left top right on one line, pushed apart, the amount on the foot; an arc for production."
    sheet={
      <div className="flex items-center gap-6 pb-2">
        <HudRing
          icon={resourceMeaning(ResourcesIds.Wheat)}
          label="Wheat"
          tip="Wheat"
          state="producing"
          corner={3}
          timeLeft={1_020}
          foot="1.2K"
          progress={0.6}
        />
        <HudRing icon={resourceMeaning(ResourcesIds.Essence)} label="Essence" state="idle" foot="6.4K" />
        <HudRing icon={resourceMeaning(ResourcesIds.Labor)} label="Labor" foot="240" />
        <HudRing
          icon={resourceMeaning(ResourcesIds.Wood)}
          label="Wood"
          state="producing"
          corner={2}
          progress={0.3}
          onClick={() => undefined}
        />
      </div>
    }
    today={
      <>
        <ProductionStatusBadge
          resource={ResourcesIds.Wheat}
          isProducing
          timeRemainingSeconds={1020}
          buildings={3}
          amount="1.2K"
        />
        <ProductionStatusBadge
          resource={ResourcesIds.Essence}
          isProducing={false}
          timeRemainingSeconds={null}
          amount="6.4K"
        />
        <Medallion icon="realm" size="lg" corner={2} foot="Lv 2" />
      </>
    }
  />
);

const LabHoldings = () => <HoldingsList holdings={useHoldings()} />;

const TABLE_COLS = "40px 1fr 48px 56px";
/** Rows pressed to choose: each is a button, the chosen one carries the bar; a row that cannot be chosen is faint. */
const LabPickRows = () => {
  const [picked, setPicked] = useState("Hetokamohuti");
  return (
    <div className="mt-3 flex flex-col gap-1" role="group" aria-label="Send to">
      {["Hetokamohuti", "Ilgzhijajilg"].map((name) => (
        <HudRow
          key={name}
          title={name}
          detail="lands in 2 min"
          selected={picked === name}
          onClick={() => setPicked(name)}
        />
      ))}
      <HudRow title="Stolsli" detail="the one sending" disabled onClick={() => undefined} />
    </div>
  );
};

/** A building card in one of its states, as the Build window draws it. */
const LabCard = ({ selected, refusal }: { selected?: boolean; refusal?: string }) => (
  <div className="w-60">
    <HudCard
      title={buildingName(BuildingType.ResourceWheat, true)}
      picture={<Icon name="farm" size={128} />}
      detail={
        <>
          <span>+360 Wheat / min</span>
          <span>10 Labor (you have 5,434)</span>
        </>
      }
      corner={<HudChip>2</HudChip>}
      actions={
        <>
          <HudIconButton icon="build" label="Build" kind="primary" size="sm" disabled={refusal !== undefined} />
          <HudIconButton icon="pause" label="Pause all" size="sm" />
          <HudIconButton icon="trash" label="Destroy building" kind="danger" size="sm" />
        </>
      }
      selected={selected}
      disabled={refusal !== undefined}
      refusal={refusal}
      onClick={() => undefined}
    />
  </div>
);

const CardSection = () => (
  <Element
    name="Card"
    rule="A painting to pick (a building to build), drawn whole on the well: its name and what it says on the foot, its own actions top left and a badge top right, beside the button that chooses it. One that cannot be chosen says why on its foot; one done (a unique built) is flat, its painting's check alone; pressing it shows what it does."
    sheet={
      <div className="flex flex-wrap gap-3">
        <LabCard />
        <LabCard selected />
        <LabCard refusal="Needs a free building tile" />
        <div className="grid w-96 grid-cols-3 gap-1.5">
          <HudCard
            size="sm"
            title={buildingName(BuildingType.ResourceWheat, true)}
            picture={<Icon name="farm" size={26} />}
            detail={<span>10 Labor</span>}
            selected
            onClick={() => undefined}
          />
          <HudCard
            size="sm"
            title={buildingName(BuildingType.Storehouse, true)}
            picture={<Icon name="storehouse" size={26} />}
            done
          />
          <HudCard
            size="sm"
            title={buildingName(BuildingType.ResourceLabor, true)}
            picture={<Icon name="labor" size={26} />}
            detail={<Icon name="lock" size={16} />}
            onClick={() => undefined}
          />
        </div>
      </div>
    }
    today={
      <span className="text-sm text-white/70">
        Today: the Build window&apos;s BuildingCard (settlement/construction/select-preview-building), its own amber,
        green and red buttons over the picture.
      </span>
    }
  />
);

const RowsSection = () => (
  <Element
    name="List row"
    rule="One thing of a list: what it is and what it says, and in full on hover where it has more to say; hover lights it, the chosen one carries a bar in the age's accent."
    sheet={
      <div className="flex w-80 flex-col gap-1">
        <HudRow title="Egonal" detail="Settlement · 1,000 guarding" selected />
        <HudRow title="Noykkuynoyk" detail="City · Undefended" state="hover" />
        <HudRow title="'oak Leukue" detail="Kingdom · 1,455 guarding" />
        <HudRow
          title={buildingName(BuildingType.ResourceWheat, true)}
          detail="Uncommon · 4,000 Essence, 3,000 labor"
          tip="Farm: Fields wheat 1,500 → 1,800/h · Granary limit 18K → 27K"
          onClick={() => undefined}
        />
        <span data-lab-chrome className="mt-3 text-xs text-white/50">
          A row with its own controls: its star, the button that chooses it, its Level up:
        </span>
        <HudRow
          lead={<HudIconButton icon="star" label="Pin to the top" kind="quiet" size="sm" />}
          title="Stolsli"
          detail="Settlement"
          selected
          onClick={() => undefined}
          controls={
            <HudButton kind="secondary" size="sm">
              {words.buildOrder.levelUp}
            </HudButton>
          }
        />
        <span data-lab-chrome className="mt-3 text-xs text-white/50">
          A portrait: a painting, a player&apos;s image, their initial:
        </span>
        <span className="flex gap-2">
          <HudPortrait icon="knight-t1" label="An army of knights" />
          <HudPortrait src="/images/landscapes/blitz-spires-800.webp" label="djizus" />
          <HudPortrait initial="D" label="djizus" />
        </span>
        <LabPickRows />
        <span data-lab-chrome className="mt-3 text-xs text-white/50">
          A table row (the leaderboard), its columns on the caller&apos;s grid:
        </span>
        <HudTableHead cols={TABLE_COLS}>
          <span>Rank</span>
          <span>Name</span>
          <span>Tiles</span>
          <span className="text-right">Points</span>
        </HudTableHead>
        <HudTableRow cols={TABLE_COLS} label="djizus: their points" selected onClick={() => undefined}>
          <span>#1</span>
          <span className="text-hud-strong">djizus</span>
          <span>8</span>
          <span className="text-right text-hud-strong">40</span>
        </HudTableRow>
        <HudTableRow cols={TABLE_COLS} label="clientlane: their points" state="hover" onClick={() => undefined}>
          <span>#2</span>
          <span className="text-hud-strong">clientlane</span>
          <span>3</span>
          <span className="text-right text-hud-strong">15</span>
        </HudTableRow>
        <HudTableRow
          cols={TABLE_COLS}
          label="uxplay: their points"
          title="No surviving realm"
          disabled
          onClick={() => undefined}
        >
          <span>#3</span>
          <span className="text-hud-strong">uxplay</span>
          <span>0</span>
          <span className="text-right text-hud-strong">0</span>
        </HudTableRow>
        <span data-lab-chrome className="mt-3 text-xs text-white/50">
          A row only read, in a reference table: no hover, no cursor:
        </span>
        <div role="table" aria-label="Exploration rewards">
          <HudTableRow cols="1fr 64px" label="Essence: 30 percent" state="hover">
            <span role="cell">Essence</span>
            <span role="cell" className="text-right text-hud-strong">
              30%
            </span>
          </HudTableRow>
        </div>
      </div>
    }
    today={
      <div className="w-80">
        <LabHoldings />
      </div>
    }
  />
);

const EventsSection = ({ store }: { store: NativeFactStore }) => (
  <Element
    name="Event row, notice and banner"
    rule="What happened, said once: its time, a mark in its tone or its kind's painting, the words (every toast is a row in Events); pressed, it goes where it happened, with its one action beside it (Retry); a notice says a line about the screen it sits in; a banner is news across the top of the map, its side in its tone."
    sheet={
      <div className="flex w-96 flex-col">
        <HudEventRow time="12:04">
          Explored: <strong>+100 Labor</strong>
        </HudEventRow>
        <HudEventRow time="12:05" tone="good">
          Dormant spire found: <strong>+3,000 Essence</strong>
        </HudEventRow>
        <HudEventRow time="12:07" tone="bad">
          Army lost: <strong>1,000 Knights</strong> to The Vanguard
        </HudEventRow>
        <HudEventRow time="12:08" tone="warn">
          Not sent: the army needs 30 stamina
        </HudEventRow>
        <HudEventRow
          time="12:09"
          icon="military"
          tip="Kestrel's army beat yours at the Moonhand gate"
          onOpen={() => undefined}
        >
          Kestrel's army beat yours at the Moonhand gate
        </HudEventRow>
        <HudEventRow
          tone="bad"
          icon="network-off"
          trail={
            <HudButton kind="quiet" size="sm" icon="refresh">
              Retry
            </HudButton>
          }
        >
          Offline
        </HudEventRow>
        <div className="mt-4 flex flex-col gap-2">
          <HudNotice tone="good" line="Transfer sent · arrives in 4m" />
          <HudNotice tone="warn" line="Wheat storage full" />
          <HudNotice tone="bad" line={staminaShortfall(10, 30, 24)} />
          <HudNotice tone="bad" line={failureLine("notifications")} retry={() => undefined} />
        </div>
        <div className="mt-4 flex flex-col gap-2" data-announcement-cards>
          {LAB_HEADLINES.map((headline) => (
            <HeadlineCard key={headline.id} headline={headline} />
          ))}
          <TriumphBanner phase="active" entry={LAB_TRIUMPH} />
          {LAB_NOTICES.map((notice) => (
            <NoticeCardView key={notice.kind} notice={notice} />
          ))}
        </div>
      </div>
    }
    today={
      <div className="flex w-80 flex-col gap-1">
        {eventStories(store).map((event) => (
          <FeedRowLine key={event.id} event={event} />
        ))}
      </div>
    }
  />
);

const WindowSection = () => (
  <Element
    name="Window"
    rule="A panel the size of a task: its title bar with a way out (dragging it moves the window), its body, which scrolls within the window, and a foot of actions: the way out and what it costs on the left, the one verb alone on the right (the combat forecast's Details and Attack too). Four sizes, by what it holds: task, page, workspace, and fit, as large as its content (a table)."
    sheet={
      <div className="flex flex-col items-start gap-4">
        <HudWindow title="Edit structure" icon="edit" size="task" onClose={() => undefined}>
          <HudWindowFoot>
            <HudButton kind="primary">Save</HudButton>
          </HudWindowFoot>
          <HudField value="Egonal" aria-label="Structure name" onChange={() => undefined} />
        </HudWindow>
        <HudWindow title="Military" icon="military" onClose={() => undefined}>
          <HudWindowFoot note="Deploying costs 1,000 wheat">
            <HudButton kind="quiet">Cancel</HudButton>
            <HudButton kind="primary" icon="military">
              Deploy
            </HudButton>
          </HudWindowFoot>
          <HudTroopAmount name="Paladins" value={1_000} most={1_800} held={2_000} onChange={() => undefined} />
        </HudWindow>
        <div className="ui ui-popover w-72 rounded-xl p-3">
          <span className="text-hud-label text-hud-muted">The combat forecast's foot</span>
          <HudActions className="mt-2">
            <HudButton kind="secondary">Details</HudButton>
            <HudButton kind="primary">Attack</HudButton>
          </HudActions>
        </div>
        <HudWindow title="Leaderboard" icon="victory" size="fit" onClose={() => undefined}>
          <HudTableHead cols={TABLE_COLS}>
            <span>Rank</span>
            <span>Name</span>
            <span>Tiles</span>
            <span className="text-right">Points</span>
          </HudTableHead>
          <HudTableRow cols={TABLE_COLS} label="djizus: their points" onClick={() => undefined}>
            <span>#1</span>
            <span className="text-hud-strong">djizus</span>
            <span>8</span>
            <span className="text-right text-hud-strong">40</span>
          </HudTableRow>
        </HudWindow>
      </div>
    }
    today={
      <div className={cn(OVERLAY_SURFACE_BASE, "w-[30rem] rounded-xl")}>
        <SurfaceFrame title="Military" icon="military" onClose={() => undefined} bodyClassName="p-4">
          <HudTroopAmount name="Troops" value={200} most={500} held={500} onChange={() => undefined} />
        </SurfaceFrame>
      </div>
    }
  />
);

/** A sheet is fixed to the screen; in the lab its frame holds it, as the screen would. */
const SHEET_FRAME = "relative h-96 w-[30rem] overflow-hidden [transform:translateZ(0)]";

const SheetSection = () => (
  <Element
    name="Sheet"
    rule="A panel over the stage, the Frontier HUD's army, site and menu: its name and its way out in the header band (a back arrow when it opened from another panel). A bottom sheet with a handle on a phone, docked under the top bar from the desktop width up; Escape and the system back close it."
    sheet={
      <div className={SHEET_FRAME}>
        <HudSheet label="Refill" onClose={() => undefined}>
          <HudChip>
            <Icon name="stamina" size={18} />
            +40
          </HudChip>
          <HudButton kind="primary">Refill</HudButton>
        </HudSheet>
      </div>
    }
    today={
      <div className={SHEET_FRAME}>
        <KitSheet label="Refill" onClose={() => undefined}>
          <h2 className="frontier-title">Refill</h2>
          <HudButton kind="primary">Refill</HudButton>
        </KitSheet>
      </div>
    }
  />
);

const ARMY: ArmyPlate = {
  kind: "army",
  relation: "enemy",
  owner: "Moonhand",
  homeName: "Xeswet",
  troops: { type: "paladin", tier: 3, count: 300 },
  stamina: { current: 84, max: 150, perExplore: 20 },
};
const REALM: StructurePlate = {
  kind: "structure",
  relation: "own",
  owner: "djizus",
  name: "Sangsang",
  named: true,
  guards: [
    { type: "archer", tier: 1, count: 516 },
    { type: "knight", tier: 2, count: 577 },
    { type: "paladin", tier: 3, count: 638 },
  ],
  arrivals: [{ troops: { type: "paladin", tier: 2, count: 300 }, secondsLeft: 780 }],
  icon: "realm",
};
const RIFT: StructurePlate = {
  kind: "structure",
  relation: "neutral",
  owner: "The Vanguard",
  name: "Essence Rift",
  named: false,
  place: siteName(7 * 2 ** 32 + 103),
  reward: "1,200 Essence",
  guards: [{ type: "knight", tier: 2, count: 300 }],
  arrivals: [],
  icon: "rift",
};
const CAMP: StructurePlate = {
  ...RIFT,
  name: "Camp",
  place: siteName(7 * 2 ** 32 + 41),
  reward: "640 Labor",
  guards: [{ type: "archer", tier: 1, count: 250 }],
  icon: "camp",
};

/** A thing as the layer draws it, standing in the page instead of over the map: its token, or its plate opened. */
const PlateAt = ({
  plate,
  open = false,
  selected = false,
}: {
  plate: ArmyPlate | StructurePlate;
  open?: boolean;
  selected?: boolean;
}) => (
  <div className="mp !static !overflow-visible">
    <div
      className="mp-at !static"
      data-relation={plate.relation}
      data-selected={selected}
      style={plateSideStyle(plate)}
    >
      {open ? <Plate plate={plate} /> : <Token plate={plate} />}
    </div>
  </div>
);

const PlatesSection = () => (
  <Element
    name="Map plate"
    rule="At rest every thing is its token: a disk in its side's colour, then its tier and count, a site's holding, an army's stamina bar; undefended, a dashed ring. Selected, its token is ringed in gold and stays at rest: its detail is the HUD's panel. Hovered, its plate opens in the token's place, at most three rows, never an id. An army: player | home, then troops, then its stamina bar and exact x/y. A realm: player | name, its guard slots with each one's stamina, its arrivals (time first). A Frontier realm: player | name alone, since nobody can attack it. A camp or rift: its owner, its lore name and kind, its guard and what it holds."
    sheet={
      <div className="flex flex-wrap items-end gap-4">
        <PlateAt plate={ARMY} />
        <PlateAt plate={ARMY} open />
        <PlateAt plate={REALM} selected />
        <PlateAt plate={REALM} open selected />
        <PlateAt plate={RIFT} />
        <PlateAt plate={RIFT} open />
        <PlateAt plate={CAMP} />
        <PlateAt plate={CAMP} open />
        <PlateAt plate={{ ...REALM, relation: "ally", owner: "Kestrel", name: "Šommun", guards: [] }} />
        <PlateAt plate={{ ...REALM, relation: "own", owner: "djizus", name: "Niziz", guards: null }} />
      </div>
    }
    today={
      <span className="text-sm text-white/70">
        The plates already draw on the panel's surface (map-labels round 5); the sheet gives their colours and surface
        from its tokens instead of the plates' own variables, so they follow the sheet.
      </span>
    }
  />
);

const MINIMAP_HEXES = Array.from({ length: 42 }, (_, index) => index);

const MinimapSection = () => (
  <Element
    name="Minimap frame"
    rule="A panel with no header, its map in a well."
    sheet={
      <div className="w-80">
        <HudMinimapFrame>
          <svg viewBox="0 0 280 180" className="block h-44 w-full">
            {MINIMAP_HEXES.map((index) => (
              <circle
                key={index}
                cx={20 + (index % 7) * 40 + (Math.floor(index / 7) % 2) * 20}
                cy={20 + Math.floor(index / 7) * 28}
                r={12}
                fill={index % 5 === 0 ? "rgb(var(--hud-accent) / 0.6)" : "rgb(255 255 255 / 0.08)"}
              />
            ))}
          </svg>
        </HudMinimapFrame>
      </div>
    }
    today={<div className="h-40 w-72 rounded bg-black/40" />}
  />
);

/** The HUD scope's tokens, read from src/tokens.ts and editable: a change applies at once to the sheet's elements here; Copy gives the changed values. */
const tokenGroups = (mode: HudMode): readonly { group: string; names: readonly string[] }[] => [
  {
    group: "Type (HUD_TYPE)",
    names: Object.keys(HUD_TYPE).flatMap((role) => [`--hud-text-${role}`, `--hud-weight-${role}`]),
  },
  { group: `Surface (HUD_MODES.${mode})`, names: Object.keys(HUD_MODES[mode]).map((name) => `--hud-${name}`) },
  { group: "Sheet (HUD_SHEET)", names: Object.keys(HUD_SHEET).map((name) => `--hud-${name}`) },
  { group: "Built from the accent (HUD_DERIVED)", names: Object.keys(HUD_DERIVED).map((name) => `--hud-${name}`) },
];

const TokenEditor = ({ target, mode }: { target: React.RefObject<HTMLDivElement | null>; mode: HudMode }) => {
  const groups = tokenGroups(mode);
  // The tokens as this mode sets them, read where the mode applies (the editor mounts again with each mode).
  const [values, setValues] = useState<Record<string, string>>(() => {
    const probe = document.createElement("div");
    probe.dataset.hudMode = mode;
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const read = Object.fromEntries(
      tokenGroups(mode)
        .flatMap(({ names }) => names)
        .map((name) => [name, style.getPropertyValue(name).trim()]),
    );
    probe.remove();
    return read;
  });
  const [changed, setChanged] = useState<Record<string, string>>({});
  const set = (name: string, value: string) => {
    target.current?.style.setProperty(name, value);
    setValues((current) => ({ ...current, [name]: value }));
    setChanged((current) => ({ ...current, [name]: value }));
  };
  const copy = () =>
    void navigator.clipboard?.writeText(
      `:root {\n${Object.entries(changed)
        .map(([name, value]) => `  ${name}: ${value};`)
        .join("\n")}\n}`,
    );
  return (
    <aside
      data-lab-chrome
      className="sticky top-4 flex w-80 flex-none flex-col gap-3 rounded-lg border border-white/10 bg-black/40 p-3 text-xs text-white/80"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white">Tokens</h2>
        <button type="button" onClick={copy} className="rounded border border-white/30 px-2 py-0.5">
          Copy {Object.keys(changed).length} changed
        </button>
      </div>
      {groups.map(({ group, names }) => (
        <div key={group} className="flex flex-col gap-1">
          <h3 className="font-sans text-xs font-semibold text-white/60">{group}</h3>
          {names.map((name) => (
            <label key={name} className="flex items-center gap-2">
              <span
                className="size-4 flex-none rounded border border-white/20"
                style={{ background: /^\d+ \d+ \d+$/.test(values[name] ?? "") ? `rgb(${values[name]})` : values[name] }}
              />
              <span className="w-32 flex-none truncate font-mono">{name.replace("--hud-", "")}</span>
              <input
                value={values[name] ?? ""}
                onChange={(event) => set(name, event.target.value)}
                className="min-w-0 flex-1 rounded bg-black/60 px-1 py-0.5 font-mono"
              />
            </label>
          ))}
        </div>
      ))}
    </aside>
  );
};
