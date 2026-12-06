import { GrayImage, type UiFont } from "../../graphics/image";
import type { KeyEvent } from "../../g2/keyboard/keys";
import { type ShareResult } from "../../native/share-text";
import { type InputEvent } from "../../ui/gestures";
import { Layer, type LayerContext } from "../../ui/layers";
import { styleText, type CharStyle } from "./markdown-style";
import { NoteBuffer, type NoteRow } from "./note-buffer";
import { getNotesFont, stepNotesFontSize } from "./notes-font";

/** Brightness of the cursor. */
const CURSOR_VALUE = 255;
/** Where an underline sits above the bottom of a cell, so it clears the cursor's. */
const UNDERLINE_OFFSET = 3;
const UNDERLINE_THICKNESS = 1;
/** Bold without a bold face is the text drawn again this many pixels to the right. */
const OVERSTRIKE_OFFSET = 1;
/** Height of the underline that marks the cursor, in pixels. */
const CURSOR_THICKNESS = 2;
/** How long after the last edit the note is written out. */
const SAVE_DELAY_MS = 1000;
/** How long a message stays at the bottom of the note. */
const TOAST_MS = 2500;
/** What the share to Joplin said, in words for the glasses. */
const SHARE_MESSAGES: Record<ShareResult | "empty", string> = {
  posted: "Tap phone notification to send",
  disabled: "Turn on FaceClaw notifications",
  failed: "Could not send the note",
  empty: "Nothing to send",
};
/** What the Tab key types. */
const TAB_TEXT = "  ";
/** Glyphs used to tell whether a font keeps to its cell width. */
const WIDTH_PROBE = "MMMMMMMM";

export type EditorHooks = {
  requestRender: () => void;
  save: (text: string) => void;
  /** Leave the note for the list. */
  back: () => void;
  /** Start another note, replacing this one. */
  newNote: () => void;
  /** Hand the note's text to Joplin. */
  share: (text: string) => ShareResult;
};

function sameLook(a: CharStyle, b: CharStyle): boolean {
  return a.value === b.value && a.bold === b.bold && a.underline === b.underline;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** "2026-12-06 14:05", the same stamp the Even Hub notes plugin writes. */
function timestamp(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/**
 * One note on screen in a fixed-width font, edited with a hardware keyboard
 * (keys arrive through handleKey, from the window's key hook). Esc goes back
 * to the list, Ctrl+N starts a note, Ctrl+Shift+T types the time, Ctrl+Shift+J
 * sends the note to Joplin, Ctrl+Shift+B and Ctrl+Shift+S make the text
 * bigger and smaller. The ring's
 * scroll moves the cursor by row, and a double tap goes back.
 */
export class NoteEditorLayer implements Layer {
  private readonly buffer: NoteBuffer;
  private rowsVisible = 1;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set once the note is deleted: nothing more is written for it. */
  private discarded = false;
  /** A short message shown in the last row, and when to take it down. */
  private toast: string | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    text: string,
    private readonly hooks: EditorHooks,
  ) {
    this.buffer = new NoteBuffer(text, 1);
  }

  paint(ctx: LayerContext): GrayImage {
    const { font, bold, cellWidth, cellHeight } = getNotesFont();
    const { width, height, padding } = ctx.stack.getBaseSize();
    const image = new GrayImage(width, height, 0);
    const bodyWidth = width - padding.left - padding.right;
    const bodyHeight = height - padding.top - padding.bottom;
    this.buffer.setColumns(Math.floor(bodyWidth / cellWidth));
    this.rowsVisible = Math.max(1, Math.floor(bodyHeight / cellHeight));

    const rows = this.buffer.rows();
    const first = this.buffer.firstVisibleRow(rows, this.rowsVisible);
    const cursorRow = this.buffer.rowIndex(rows);
    const styles = this.rowStyles(rows);
    // A message takes the last row for a moment.
    const noteRows = this.toast === null ? this.rowsVisible : this.rowsVisible - 1;
    if (this.toast !== null) {
      this.drawRow(image, { font, bold }, { cellWidth, cellHeight }, padding.left, padding.top + noteRows * cellHeight, this.toast, this.toastStyles(this.toast));
    }
    for (let index = 0; index < noteRows && first + index < rows.length; index++) {
      const row = rows[first + index]!;
      const y = padding.top + index * cellHeight;
      this.drawRow(image, { font, bold }, { cellWidth, cellHeight }, padding.left, y, row.text, styles[first + index]!);
      if (first + index === cursorRow) {
        const column = this.buffer.cursor - row.start;
        image.fillRect(padding.left + column * cellWidth, y + cellHeight - CURSOR_THICKNESS, cellWidth, CURSOR_THICKNESS, CURSOR_VALUE);
      }
    }
    return image;
  }

  private toastStyles(text: string): CharStyle[] {
    return Array.from({ length: text.length }, () => ({ value: CURSOR_VALUE, bold: true, underline: false }));
  }

  /** The style of each character of each display row, from the text's Markdown. */
  private rowStyles(rows: NoteRow[]): CharStyle[][] {
    const lines = styleText(this.buffer.text);
    const starts: number[] = [];
    let at = 0;
    for (const line of lines) {
      starts.push(at);
      at += line.length + 1;
    }
    let line = 0;
    return rows.map((row) => {
      while (line + 1 < starts.length && starts[line + 1]! <= row.start) line++;
      const from = row.start - starts[line]!;
      return lines[line]!.slice(from, from + row.text.length);
    });
  }

  private keepsCells(font: UiFont, cellWidth: number): boolean {
    return font.measureText(WIDTH_PROBE) === cellWidth * WIDTH_PROBE.length;
  }

  /** Draw a row on the font's cell grid, a run of same-styled characters at a time. */
  private drawRow(
    image: GrayImage,
    fonts: { font: UiFont; bold: UiFont | null },
    cell: { cellWidth: number; cellHeight: number },
    x: number,
    y: number,
    text: string,
    styles: CharStyle[],
  ): void {
    const exact = this.keepsCells(fonts.font, cell.cellWidth);
    let column = 0;
    while (column < text.length) {
      const style = styles[column]!;
      let end = column + 1;
      while (end < text.length && sameLook(styles[end]!, style)) end++;
      const font = style.bold && fonts.bold ? fonts.bold : fonts.font;
      const overstrike = style.bold && !fonts.bold;
      let run = "";
      for (let index = column; index < end; index++) {
        const glyph = styles[index]!.glyph;
        run += glyph && font.hasGlyph(glyph.codePointAt(0)!) ? glyph : text[index]!;
      }
      const runX = x + column * cell.cellWidth;
      for (const shift of overstrike ? [0, OVERSTRIKE_OFFSET] : [0]) {
        if (exact) {
          font.drawText(image, runX + shift, y, run, style.value);
        } else {
          for (let index = 0; index < run.length; index++) {
            font.drawText(image, runX + shift + index * cell.cellWidth, y, run[index]!, style.value);
          }
        }
      }
      if (style.underline) {
        image.fillRect(runX, y + cell.cellHeight - UNDERLINE_OFFSET, run.length * cell.cellWidth, UNDERLINE_THICKNESS, style.value);
      }
      column = end;
    }
  }

  handleInput(event: InputEvent): void {
    switch (event.type) {
      case "double-click":
        this.hooks.back();
        return;
      case "scroll-up":
        this.buffer.moveRows(-1);
        return;
      case "scroll-down":
        this.buffer.moveRows(1);
        return;
      default:
        return;
    }
  }

  /** One key from the hardware keyboard. */
  handleKey(event: KeyEvent): void {
    if (event.phase !== "down") return;
    const { shift, ctrl, alt } = event.modifiers;
    if (ctrl && !alt) {
      const key = event.key.toLowerCase();
      if (key === "n" && !shift) this.flushAndThen(this.hooks.newNote);
      else if (key === "t" && shift) this.insertTimestamp();
      else if (key === "j" && shift) this.sendToJoplin();
      else if (shift && (key === "b" || key === "s")) this.resize(key === "b" ? 1 : -1);
      return;
    }
    if (alt) return;
    if (event.key === "Escape") {
      this.hooks.back();
      return;
    }
    if (this.applyEdit(event)) {
      this.scheduleSave();
    }
    this.hooks.requestRender();
  }

  /** Act on a key that edits or moves; true when it changed the text. */
  private applyEdit(event: KeyEvent): boolean {
    const page = Math.max(1, this.rowsVisible - 1);
    switch (event.key) {
      case "Backspace":
        this.buffer.backspace();
        return true;
      case "Delete":
        this.buffer.deleteForward();
        return true;
      case "Enter":
        this.buffer.insert("\n");
        return true;
      case "Tab":
        this.buffer.insert(TAB_TEXT);
        return true;
      case "ArrowLeft":
        this.buffer.left();
        return false;
      case "ArrowRight":
        this.buffer.right();
        return false;
      case "ArrowUp":
        this.buffer.moveRows(-1);
        return false;
      case "ArrowDown":
        this.buffer.moveRows(1);
        return false;
      case "PageUp":
        this.buffer.moveRows(-page);
        return false;
      case "PageDown":
        this.buffer.moveRows(page);
        return false;
      case "Home":
        this.buffer.home();
        return false;
      case "End":
        this.buffer.end();
        return false;
      default:
        if (!event.text) return false;
        this.buffer.insert(event.text);
        return true;
    }
  }

  /** Send the note's text to Joplin, and say how it went. */
  sendToJoplin(): void {
    this.flushAndThen(() => {
      const empty = this.buffer.text.trim().length === 0;
      this.showToast(SHARE_MESSAGES[empty ? "empty" : this.hooks.share(this.buffer.text)]);
    });
  }

  private showToast(message: string): void {
    this.toast = message;
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.toastTimer = null;
      this.hooks.requestRender();
    }, TOAST_MS);
    this.hooks.requestRender();
  }

  /** Make the text one size bigger (+1) or smaller (-1). */
  resize(direction: 1 | -1): void {
    if (stepNotesFontSize(direction)) this.hooks.requestRender();
  }

  /** The note is being deleted: leave without writing it again. */
  discard(): void {
    this.discarded = true;
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  private insertTimestamp(): void {
    const before = this.buffer.text.slice(0, this.buffer.cursor);
    this.buffer.insert(`${before && !before.endsWith("\n") ? "\n" : ""}${timestamp()}\n`);
    this.scheduleSave();
    this.hooks.requestRender();
  }

  private scheduleSave(): void {
    if (this.discarded) return;
    this.saveTimer ??= setTimeout(() => this.save(), SAVE_DELAY_MS);
  }

  private save(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.discarded) this.hooks.save(this.buffer.text);
  }

  private flushAndThen(action: () => void): void {
    this.save();
    action();
  }

  /** Written out whenever the layer leaves, however it leaves. */
  onRemoved(): void {
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = null;
    this.save();
  }
}
