import { AudioCategory } from "../types";

/** The volume sliders under Master, each setting one or more sound categories. */
export type CategorySlider = "music" | "effects" | "ambient";

/** The slider each sound category follows: Ambient takes the beds and the weather, Effects every other sound. */
const SLIDER_OF = {
  [AudioCategory.MUSIC]: "music",
  [AudioCategory.UI]: "effects",
  [AudioCategory.RESOURCE]: "effects",
  [AudioCategory.BUILDING]: "effects",
  [AudioCategory.COMBAT]: "effects",
  [AudioCategory.AMBIENT]: "ambient",
  [AudioCategory.ENVIRONMENT]: "ambient",
} as const satisfies Record<AudioCategory, CategorySlider>;

/** The categories a slider sets, in the categories' order. */
export const categoriesOf = (slider: CategorySlider): AudioCategory[] =>
  Object.values(AudioCategory).filter((category) => SLIDER_OF[category] === slider);
