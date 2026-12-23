import type { UiPageSize } from "@/three/ui/parts/page";
import { badge, button, card, cardGrid, loadingRows, dockedPanel, panel, read, tabs } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { APP_LOOK } from "@/three/ui/ui-look";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { ArmySkinChoice, SkinAction, SkinCard, SkinsView } from "./use-skins-view";

const { type: TYPE, tone: TONE } = APP_LOOK;
const PANEL_WIDTH = 860;
const CARD_GAP = 8;
const CARDS_ACROSS = { phone: 3, desktop: 6 } as const;
const PICTURE = { phone: 64, desktop: 84 } as const;
const ARMY_PICTURE = { phone: 52, desktop: 60 } as const;

interface SkinsLinks {
  linkWallet: () => void;
  open: (path: string) => void;
}

export function skinsScreen(view: SkinsView, links: SkinsLinks, size: UiPageSize): UiBox {
  const layout = size.phone ? "phone" : "desktop";
  const frame = { label: words.launcherHome.skins, width: PANEL_WIDTH, gap: CARD_GAP, at: "foot" as const };
  if (view.state === "loading")
    return dockedPanel({ ...frame, body: () => [loadingRows(words.homeStep.loading, 2)] }, size);
  return dockedPanel(
    {
      ...frame,
      attributes: { "data-skins": view.shown.id },
      body: (inside) => [
        row(
          [
            column(
              [
                text(view.name, TYPE.heading, TONE.gold, { lines: 2, element: { tag: "h2" } }),
                !(size.phone && view.action.kind === "wallet") &&
                  text(view.action.kind === "note" ? view.action.line : view.line, TYPE.label, TONE.muted, {
                    lines: 2,
                  }),
              ],
              { grow: 1, shrink: true },
            ),
            actionNode(view.action, links),
          ],
          { gap: 10, align: "center" },
        ),
        cardGrid(
          view.cards.map((shown) => skinCard(shown, PICTURE[layout])),
          { width: inside, across: CARDS_ACROSS[layout], gap: CARD_GAP },
        ),
        text(words.armySkins.title, TYPE.label, TONE.gold, { element: { tag: "p" } }),
        cardGrid(
          view.armySkins.map((shown) => armySkinCard(shown, ARMY_PICTURE[layout], size.phone)),
          { width: inside, across: view.armySkins.length, gap: CARD_GAP },
        ),
        tabs({
          label: words.rank,
          face: "boxed",
          choices: view.ranks.map(({ key, name }) => ({ key, label: name })),
          chosen: view.ranks.find(({ picked }) => picked)?.key ?? null,
          choose: (chosen) => view.ranks.find(({ key }) => key === chosen)?.pick(),
        }),
      ],
    },
    size,
  );
}

const lockBadge = (size: "regular" | "large" = "large") =>
  badge({ iconUrl: iconUrl("lock"), tint: "line", face: "outlined", size });

const armySkinCard = (
  { id, name, icon, held, worn, picked, pick }: ArmySkinChoice,
  picture: number,
  pictureOnly: boolean,
): UiBox =>
  card({
    inPanel: true,
    key: id,
    title: name,
    pictureUrl: iconUrl(icon, 128),
    pictureSize: picture,
    pictureOnly,
    state: worn ? "own" : held ? "plain" : "locked",
    vivid: true,
    chosen: picked,
    corner: held ? undefined : lockBadge(pictureOnly ? "regular" : "large"),
    press: pick,
    attributes: { "data-army-skin": id, "data-held": String(held), ...(worn && { "data-worn": "" }) },
  });

const skinCard = ({ id, name, icon, standing, worn, picked, pick }: SkinCard, picture: number): UiBox =>
  card({
    inPanel: true,
    key: id,
    title: name,
    pictureUrl: iconUrl(icon, 128),
    pictureSize: picture,
    state: worn ? "own" : standing === "owned" ? "plain" : "locked",
    vivid: true,
    chosen: picked,
    corner: standing === "owned" ? undefined : lockBadge(),
    press: pick,
    attributes: { "data-skin": id, "data-standing": standing, ...(worn && { "data-equipped": "" }) },
  });

const ACTION_SIZE = { size: "regular" } as const;

function actionNode(action: SkinAction, { linkWallet, open }: SkinsLinks): UiBox | null {
  switch (action.kind) {
    case "loading":
      return loadingRows(words.homeStep.loading, 1);
    case "note":
    case "locked":
    case "army":
      return null;
    case "wallet":
      return button(words.cosmetics.connectWallet, linkWallet, { ...ACTION_SIZE, iconUrl: iconUrl("backpack") });
    case "sign-in":
      return button(words.cosmetics.connectToEquip, action.press, { ...ACTION_SIZE, kind: "primary" });
    case "account":
      return accountPrompt(action.prompt, open);
    case "equip": {
      const { label, press, ...state } = action.button;
      return button(label, press, { ...ACTION_SIZE, kind: "primary", ...state });
    }
    case "worn":
      return wornAction(action.reset);
  }
}

const wornAction = (reset: Extract<SkinAction, { kind: "worn" }>["reset"]): UiBox => {
  if (!reset) return button(words.cosmetics.equipped, null, { ...ACTION_SIZE, disabled: true });
  const { label, press, ...state } = reset;
  return button(label, press, { ...ACTION_SIZE, ...state });
};

const accountPrompt = (
  { line, pending, error, actions }: Extract<SkinAction, { kind: "account" }>["prompt"],
  open: SkinsLinks["open"],
): UiBox =>
  panel({
    body: [
      column(
        [
          read(line, { element: { tag: "p", attributes: { role: "alert" } } }),
          ...actions.map(
            (action): UiNode =>
              "href" in action
                ? button(action.label, () => open(action.href), { href: action.href })
                : button(action.label, action.press, { disabled: pending }),
          ),
          error && text(error, TYPE.label, TONE.bad),
        ],
        { gap: 8 },
      ),
    ],
  });

export const panelHeightOf = (docked: UiBox, width: number): number =>
  heightWithin({ ...docked, height: undefined }, width);
