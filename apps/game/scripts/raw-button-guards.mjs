export const RAW_BUTTON_RULE = "raw-button/no-raw-button";

const KIT = "apps/game/src/ui/design-system/**";

const message =
  "A raw <button> draws a look of its own beside the kit's: use the kit's button (HudButton, HudIconButton, AppButton or another part of src/ui/design-system).";

const noRawButton = {
  create: (context) => ({
    "JSXOpeningElement[name.name='button']"(node) {
      context.report({ node, message });
    },
  }),
};

export const rawButtonGuardConfigs = [
  {
    files: ["apps/game/src/**/*.tsx"],
    ignores: [KIT, "apps/game/src/**/*.test.tsx"],
    plugins: { "raw-button": { rules: { "no-raw-button": noRawButton } } },
    rules: { [RAW_BUTTON_RULE]: "error" },
  },
];
