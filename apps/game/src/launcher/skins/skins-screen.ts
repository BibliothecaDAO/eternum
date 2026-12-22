import type { UiPageSize } from "@/three/ui/parts/page";
import { badge, button, card, cardGrid, loadingRows, panel, plate, read, tabs } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { APP_LOOK } from "@/three/ui/ui-look";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { SkinAction, SkinCard, SkinsView } from "./use-skins-view";

const { type: TYPE, tone: TONE } = APP_LOOK;
const PANEL_WIDTH = 860;
const PHONE_EDGE = 8;
const PANEL_PAD = 14;
const CARD_GAP = 8;
const CARDS_ACROSS = { phone: 3, desktop: 6 } as const;
const PICTURE = { phone: 64, desktop: 84 } as const;

interface SkinsLinks {
  linkWallet: () => void;
  open: (path: string) => void;
}

export function skinsScreen(view: SkinsView, links: SkinsLinks, { width, height, phone }: UiPageSize): UiBox {
  const wide = phone ? width - PHONE_EDGE * 2 : Math.min(PANEL_WIDTH, width - PHONE_EDGE * 2);
  const atFoot = (part: UiBox): UiBox =>
    stack([part], { width, height, align: "end", justify: "center", pad: [0, 0, PHONE_EDGE * 2, 0] });
  if (view.state === "loading") return atFoot(column([loadingRows(words.homeStep.loading, 2)], { width: wide }));
  const layout = phone ? "phone" : "desktop";
  return atFoot(
    plate(
      column(
        [
          row(
            [
              column(
                [
                  text(view.name, TYPE.heading, TONE.gold, { lines: 1, element: { tag: "h2" } }),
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
            { width: wide - PANEL_PAD * 2, across: CARDS_ACROSS[layout], gap: CARD_GAP },
          ),
          tabs({
            label: words.rank,
            face: "boxed",
            choices: view.ranks.map(({ key, name }) => ({ key, label: name })),
            chosen: view.ranks.find(({ picked }) => picked)?.key ?? null,
            choose: (chosen) => view.ranks.find(({ key }) => key === chosen)?.pick(),
          }),
        ],
        {
          width: wide,
          gap: CARD_GAP,
          pad: [PANEL_PAD, PANEL_PAD, PANEL_PAD, PANEL_PAD],
          element: { tag: "section", label: words.launcherHome.skins, attributes: { "data-skins": view.shown.id } },
        },
      ),
    ),
  );
}

const skinCard = ({ id, name, icon, standing, worn, picked, pick }: SkinCard, picture: number): UiBox =>
  plate(
    card({
      key: id,
      title: name,
      pictureUrl: iconUrl(icon, 128),
      pictureSize: picture,
      state: worn ? "own" : standing === "owned" ? "plain" : "locked",
      chosen: picked,
      corner:
        standing === "owned"
          ? undefined
          : badge({ iconUrl: iconUrl("lock"), tint: "line", face: "outlined", size: "large" }),
      press: pick,
      attributes: { "data-skin": id, "data-standing": standing, ...(worn && { "data-equipped": "" }) },
    }),
    { face: "quiet", chosen: picked },
  );

const ACTION_SIZE = { size: "regular" } as const;

function actionNode(action: SkinAction, { linkWallet, open }: SkinsLinks): UiBox | null {
  switch (action.kind) {
    case "loading":
      return loadingRows(words.homeStep.loading, 1);
    case "note":
    case "locked":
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
  if (!reset) return button(words.cosmetics.equipped, () => {}, { ...ACTION_SIZE, disabled: true });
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
