import { formatTypedNumber, typedNumberText } from "@bibliothecadao/types";

import { readTypedAmount } from "@/utils/typed-amount";

import type { UiLook } from "./ui-look";
import {
  column,
  image,
  input,
  row,
  slider,
  stack,
  text,
  type UiBox,
  type UiInput,
  type UiNode,
  type UiPaint,
  type UiSlider,
  type UiTextStyle,
  withAlpha,
} from "./ui-node";
import { textWidth } from "./ui-type";

interface UiAmountOptions extends Pick<UiTypingOptions, "label" | "disabled" | "focusWhen" | "onKey" | "align"> {
  value: number;
  min?: number;
  max: number;
  decimals?: boolean;
  onAmount: (amount: number) => void;
}

interface UiSlideOptions extends Pick<UiSlider, "value" | "max" | "stop" | "onSlide" | "grow" | "width"> {
  label: string;
  min?: number;
  step?: number;
  disabled?: boolean;
  touch?: boolean;
  fill?: UiSlider["fill"];
  rest?: UiSlider["rest"];
}

type KeyboardKind = "text" | "email" | "numeric" | "decimal";

interface UiTypingFieldOptions extends UiTypingOptions {
  hint?: string;
  error?: string;
  labelUnseen?: boolean;
}

interface UiTypingOptions extends Pick<
  UiInput,
  "value" | "onType" | "onCaret" | "onKey" | "focusWhen" | "holds" | "align" | "grow" | "width"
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
const AMOUNT_LEAST_DIGITS = 3;
const THUMB = { mouse: 18, touch: 28 } as const;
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
      holds: options.holds,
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

  const amountField = ({ value, min = 0, max, decimals = false, onAmount, ...options }: UiAmountOptions): UiBox => {
    const range = { min, max, decimals };
    const digits = Math.max(AMOUNT_LEAST_DIGITS, formatTypedNumber(max).length);
    return typingWell({
      ...options,
      value: formatTypedNumber(value),
      keyboard: decimals ? "decimal" : "numeric",
      width: Math.ceil(textWidth("0", look.field.type) * digits) + look.field.pad * 2 + 2,
      onType: (text) => onAmount(readTypedAmount(text, range) ?? min),
      holds: (typed) => {
        if (typed.trim() === "") return value === min;
        return decimals && typedNumberText(typed) === typed && readTypedAmount(typed, range) === value;
      },
    });
  };

  const slide = ({
    label,
    min = 0,
    step = 1,
    disabled = false,
    touch = false,
    fill = tone.gold,
    rest = look.bar.track,
    ...range
  }: UiSlideOptions): UiSlider =>
    slider({
      ...range,
      min,
      step,
      disabled,
      fill,
      rest,
      thumbFace: disabled ? look.disc.add.off : look.disc.add.rest,
      stopMark: tone.bad,
      thumb: THUMB[touch ? "touch" : "mouse"],
      height: touch ? look.control : undefined,
      element: { tag: "input", label },
    });

  return { typingField, codeBoxes, amountField, slide };
};
