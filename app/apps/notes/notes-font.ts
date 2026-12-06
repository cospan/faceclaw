import { getTerminusFont, TERMINUS_SIZES } from "../../graphics/bdffont";
import { type UiFont } from "../../graphics/image";
import { getStringSetting, setStringSetting } from "../../native/settings-store";

/** Where the chosen size is kept, so it holds across restarts. */
const SIZE_KEY = "notes.fontSize";
/** The size used until one is chosen: the smallest, which fits the most text. */
const DEFAULT_SIZE = TERMINUS_SIZES[0];
/** Terminus has no heavier face at this size or below, so bold is drawn by overstriking. */
export const LARGEST_SIZE_WITHOUT_BOLD_FACE = 12;
/** A character wide enough to read a cell's width from. */
const CELL_PROBE = "M";

export type NotesFont = {
  font: UiFont;
  /** The font's own bold face, where it has one that differs. */
  bold: UiFont | null;
  cellWidth: number;
  cellHeight: number;
};

function currentSize(): number {
  const stored = Number(getStringSetting(SIZE_KEY, String(DEFAULT_SIZE)));
  return (TERMINUS_SIZES as readonly number[]).includes(stored) ? stored : DEFAULT_SIZE;
}

/** The notes font at the chosen size: Terminus, a fixed-width bitmap face. */
export function getNotesFont(): NotesFont {
  const size = currentSize();
  const font = getTerminusFont(size, false)!;
  return {
    font,
    bold: size > LARGEST_SIZE_WITHOUT_BOLD_FACE ? getTerminusFont(size, true) : null,
    cellWidth: font.measureText(CELL_PROBE),
    cellHeight: font.lineHeight,
  };
}

/** Choose the next larger (+1) or smaller (-1) size; false at the end of the range. */
export function stepNotesFontSize(direction: 1 | -1): boolean {
  const sizes = TERMINUS_SIZES as readonly number[];
  const next = sizes[sizes.indexOf(currentSize()) + direction];
  if (next === undefined) return false;
  setStringSetting(SIZE_KEY, String(next));
  return true;
}
