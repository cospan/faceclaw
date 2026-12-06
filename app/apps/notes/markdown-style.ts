/**
 * Light Markdown styling for a note shown in a fixed-width font. Nothing in
 * the text changes and no character moves: the markers stay where they are,
 * dimmed, and a few are swapped for a glyph of the same width. So the cursor
 * and the columns always match the text. Pure logic with no platform imports:
 * it runs under node in the tests.
 */

/** How one character is drawn. */
export type CharStyle = {
  value: number;
  bold: boolean;
  underline: boolean;
  /** Drawn in place of the character, when the font has it. */
  glyph?: string;
};

/** Brightness levels. */
export const TEXT_VALUE = 215;
export const EMPHASIS_VALUE = 255;
export const QUOTE_VALUE = 160;
export const CODE_VALUE = 145;
export const MARKER_VALUE = 65;

const BULLET_GLYPH = "•";
const CHECK_GLYPH = "√";
const QUOTE_GLYPH = "│";
const RULE_GLYPH = "─";

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})(\s+)/;
const BULLET = /^(\s*)([-*+])(\s+)/;
const TASK = /^(\s*[-*+]\s+)\[([ xX])\]/;
const QUOTE = /^(\s*)(>[> ]*)/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const CODE = /`([^`]+)`/g;
const BOLD = /(\*\*|__)(?=\S)([^*_]+?)(\*\*|__)/g;
const ITALIC = /(?<![*\w])([*_])(?=[^\s*_])([^*_]+?)\1(?![*\w])/g;
const LINK = /\[([^\]]+)\]\(([^)]*)\)/g;

function plain(): CharStyle {
  return { value: TEXT_VALUE, bold: false, underline: false };
}

function paint(styles: CharStyle[], from: number, to: number, change: Partial<CharStyle>): void {
  for (let index = from; index < to; index++) Object.assign(styles[index]!, change);
}

/** Apply a pattern's matches that do not touch an inline-code span. */
function eachMatch(line: string, pattern: RegExp, taken: boolean[], apply: (match: RegExpExecArray, at: number) => void): void {
  pattern.lastIndex = 0;
  for (let match = pattern.exec(line); match !== null; match = pattern.exec(line)) {
    const end = match.index + match[0].length;
    if (taken.slice(match.index, end).some(Boolean)) continue;
    apply(match, match.index);
  }
}

/** The style of every character of one line that is not in a code fence. */
function styleLine(line: string): CharStyle[] {
  const styles = Array.from({ length: line.length }, plain);
  if (RULE.test(line)) {
    for (const style of styles) Object.assign(style, { value: MARKER_VALUE, glyph: RULE_GLYPH });
    return styles;
  }
  let inlineFrom = 0;
  const heading = HEADING.exec(line);
  const quote = QUOTE.exec(line);
  const bullet = BULLET.exec(line);
  if (heading) {
    const marker = heading[1]!.length + heading[2]!.length;
    paint(styles, 0, marker, { value: MARKER_VALUE });
    paint(styles, marker, line.length, { value: EMPHASIS_VALUE, bold: true });
    inlineFrom = marker;
  } else if (quote) {
    const marker = quote[1]!.length + quote[2]!.length;
    paint(styles, 0, line.length, { value: QUOTE_VALUE });
    paint(styles, quote[1]!.length, marker, { value: MARKER_VALUE });
    for (let index = quote[1]!.length; index < marker; index++) {
      if (line[index] === ">") styles[index]!.glyph = QUOTE_GLYPH;
    }
    inlineFrom = marker;
  } else if (bullet) {
    const at = bullet[1]!.length;
    Object.assign(styles[at]!, { value: EMPHASIS_VALUE, glyph: BULLET_GLYPH });
    const task = TASK.exec(line);
    if (task) {
      const box = task[1]!.length;
      paint(styles, box, box + 3, { value: EMPHASIS_VALUE });
      if (task[2] !== " ") styles[box + 1]!.glyph = CHECK_GLYPH;
      inlineFrom = box + 3;
    }
  }

  // Inline spans, code first: what is inside code is left as typed.
  const taken: boolean[] = new Array<boolean>(line.length).fill(false);
  for (let index = 0; index < inlineFrom; index++) taken[index] = true;
  eachMatch(line, CODE, taken, (match, at) => {
    const end = at + match[0].length;
    paint(styles, at, end, { value: MARKER_VALUE });
    paint(styles, at + 1, end - 1, { value: CODE_VALUE });
    taken.fill(true, at, end);
  });
  eachMatch(line, BOLD, taken, (match, at) => {
    const mark = match[1]!.length;
    const end = at + match[0].length;
    paint(styles, at, at + mark, { value: MARKER_VALUE });
    paint(styles, at + mark, end - mark, { value: EMPHASIS_VALUE, bold: true });
    paint(styles, end - mark, end, { value: MARKER_VALUE });
    taken.fill(true, at, end);
  });
  eachMatch(line, ITALIC, taken, (match, at) => {
    const end = at + match[0].length;
    paint(styles, at, at + 1, { value: MARKER_VALUE });
    paint(styles, at + 1, end - 1, { underline: true });
    paint(styles, end - 1, end, { value: MARKER_VALUE });
    taken.fill(true, at, end);
  });
  eachMatch(line, LINK, taken, (match, at) => {
    const label = match[1]!.length;
    const end = at + match[0].length;
    paint(styles, at, at + 1, { value: MARKER_VALUE });
    paint(styles, at + 1, at + 1 + label, { underline: true });
    paint(styles, at + 1 + label, end, { value: MARKER_VALUE });
    taken.fill(true, at, end);
  });
  return styles;
}

/** The style of every character of every line of the text, code fences included as typed. */
export function styleText(text: string): CharStyle[][] {
  let fenced = false;
  return text.split("\n").map((line) => {
    const fence = FENCE.test(line);
    const inside = fenced || fence;
    if (fence) fenced = !fenced;
    if (inside) return Array.from({ length: line.length }, () => ({ ...plain(), value: fence ? MARKER_VALUE : CODE_VALUE }));
    return styleLine(line);
  });
}
