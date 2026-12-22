import type { UiLook } from "./ui-look";
import {
  column,
  image,
  input,
  row,
  stack,
  text,
  type UiBox,
  type UiInput,
  type UiNode,
  type UiPaint,
  type UiTextStyle,
  withAlpha,
} from "./ui-node";

type KeyboardKind = "text" | "email" | "numeric" | "decimal";

interface UiTypingFieldOptions extends UiTypingOptions {
  hint?: string;
  error?: string;
  labelUnseen?: boolean;
}

interface UiTypingOptions extends Pick<
  UiInput,
  "value" | "onType" | "onCaret" | "onKey" | "focusWhen" | "align" | "grow" | "width"
> {
  label: string;
  iconUrl?: string;
  placeholder?: string;
  keyboard?: KeyboardKind;
  autofill?: "email" | "nickname" | "one-time-code" | "off";
  mostLetters?: number;
  disabled?: boolean;
  attributes?: Readonly<Record<string, string>>;
}

const DISABLED_STRENGTH = 0.5;
const FIELD_GAP = 8;
const CODE_BOX = { width: 48, height: 64 } as const;

const inputAttributes = ({
  keyboard = "text",
  autofill,
  mostLetters,
  disabled,
  attributes,
}: UiTypingOptions): Record<string, string> => ({
  inputmode: keyboard,
  ...(autofill && { autocomplete: autofill }),
  ...(mostLetters !== undefined && { maxlength: String(mostLetters) }),
  ...(disabled && { disabled: "" }),
  ...attributes,
});

export const fieldsOf = (look: UiLook) => {
  const { type, tone } = look;

  const typingWell = (options: UiTypingOptions & { refused?: boolean }): UiBox => {
    const { label, iconUrl, placeholder, disabled, refused = false, grow } = options;
    const { iconSize, pad } = look.field;
    const strength = disabled ? DISABLED_STRENGTH : 1;
    const wellInput = input({
      value: options.value,
      onType: options.onType,
      onCaret: options.onCaret,
      onKey: options.onKey,
      focusWhen: options.focusWhen,
      align: options.align,
      width: options.width,
      height: look.control,
      pad: [0, pad, 0, iconUrl ? pad + iconSize + FIELD_GAP : pad],
      style: look.field.type,
      color: withAlpha(tone.ink, strength),
      placeholder: placeholder ? { text: placeholder, color: withAlpha(tone.muted, strength) } : undefined,
      paint: { ...look.surface.well.rest, ...(refused && { border: tone.bad, borderWidth: 2 }) },
      hover: refused ? undefined : look.surface.well.hover,
      focus: refused ? undefined : look.surface.well.chosen,
      element: {
        tag: "input",
        label,
        attributes: { ...inputAttributes(options), ...(refused && { "aria-invalid": "true" }) },
      },
    });
    const mark: UiNode | undefined = iconUrl
      ? image(iconUrl, iconSize, { offset: [pad, 0], opacity: strength })
      : undefined;
    return stack([wellInput, mark], { grow, align: "center" });
  };

  const typingField = ({ hint, error, labelUnseen = false, ...options }: UiTypingFieldOptions): UiBox => {
    const line = error ?? hint;
    return column(
      [
        !labelUnseen && text(options.label, type.label, tone.muted, { silent: true }),
        typingWell({
          ...options,
          refused: error !== undefined,
          attributes: { ...options.attributes, ...(line && { "aria-description": line }) },
        }),
        line && text(line, type.label, error === undefined ? tone.muted : tone.bad),
      ],
      { gap: 6, grow: options.grow },
    );
  };

  const codeBoxes = ({
    length,
    refused,
    most = Infinity,
    ...options
  }: Omit<UiTypingOptions, "keyboard" | "autofill" | "mostLetters"> & {
    length: number;
    refused: boolean;
    most?: number;
  }): UiBox => {
    const { value: code, disabled } = options;
    const strength = disabled ? DISABLED_STRENGTH : 1;
    const gaps = (length - 1) * FIELD_GAP;
    const width = Math.min(most, length * CODE_BOX.width + gaps);
    const digit: UiTextStyle = { ...type.strong, size: type.title.size, line: type.title.line };
    const { rest, chosen, off } = look.surface.well;
    const paintOf = (index: number): UiPaint => {
      if (disabled) return off;
      if (refused) return { ...rest, border: tone.bad, borderWidth: 2 };
      return index === code.length ? chosen : rest;
    };
    const box = (_: unknown, index: number): UiBox =>
      row([code[index] && text(code[index], digit, withAlpha(tone.ink, strength), { silent: true })], {
        width: (width - gaps) / length,
        height: CODE_BOX.height,
        align: "center",
        justify: "center",
        paint: paintOf(index),
      });
    return stack(
      [
        row(Array.from({ length }, box), { gap: FIELD_GAP }),
        input({
          value: code,
          onType: options.onType,
          onKey: options.onKey,
          focusWhen: options.focusWhen,
          width,
          height: CODE_BOX.height,
          style: digit,
          color: tone.ink,
          unseen: true,
          element: {
            tag: "input",
            label: options.label,
            attributes: {
              ...inputAttributes({ ...options, keyboard: "numeric", autofill: "one-time-code", mostLetters: length }),
              ...(refused && { "aria-invalid": "true" }),
            },
          },
        }),
      ],
      { justify: "center" },
    );
  };

  return { typingField, codeBoxes };
};
