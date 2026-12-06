/**
 * The text of one note and its cursor. Lines are wrapped here, at a fixed
 * column count, so up and down move by what is on the glasses. Pure logic with
 * no platform imports: it runs under node in the tests.
 */

/** One display row: where it starts in the text, and what it shows. */
export type NoteRow = { start: number; text: string };

/** Rows of context kept below the cursor when the view follows it. */
const ROWS_BELOW_CURSOR = 1;

export class NoteBuffer {
  text: string;
  cursor: number;

  constructor(
    text: string,
    private columns: number,
  ) {
    this.text = text;
    this.cursor = text.length;
  }

  setColumns(columns: number): void {
    this.columns = Math.max(1, columns);
  }

  insert(s: string): void {
    this.text = this.text.slice(0, this.cursor) + s + this.text.slice(this.cursor);
    this.cursor += s.length;
  }

  backspace(): void {
    if (this.cursor === 0) return;
    this.text = this.text.slice(0, this.cursor - 1) + this.text.slice(this.cursor);
    this.cursor--;
  }

  deleteForward(): void {
    this.text = this.text.slice(0, this.cursor) + this.text.slice(this.cursor + 1);
  }

  left(): void {
    this.cursor = Math.max(0, this.cursor - 1);
  }

  right(): void {
    this.cursor = Math.min(this.text.length, this.cursor + 1);
  }

  /** Move the cursor n display rows (negative: up), keeping its column. */
  moveRows(n: number): void {
    const rows = this.rows();
    const at = this.rowIndex(rows);
    const to = Math.max(0, Math.min(rows.length - 1, at + n));
    const column = this.cursor - rows[at]!.start;
    this.cursor = Math.min(rows[to]!.start + column, this.rowEnd(rows, to));
  }

  home(): void {
    const rows = this.rows();
    this.cursor = rows[this.rowIndex(rows)]!.start;
  }

  end(): void {
    const rows = this.rows();
    this.cursor = this.rowEnd(rows, this.rowIndex(rows));
  }

  /** Every display row, wrapped at the last space that fits, else mid-word. */
  rows(): NoteRow[] {
    const rows: NoteRow[] = [];
    let start = 0;
    for (const line of this.text.split("\n")) {
      let from = 0;
      while (line.length - from > this.columns) {
        const space = line.lastIndexOf(" ", from + this.columns - 1);
        const to = space > from ? space + 1 : from + this.columns;
        rows.push({ start: start + from, text: line.slice(from, to) });
        from = to;
      }
      rows.push({ start: start + from, text: line.slice(from) });
      start += line.length + 1;
    }
    return rows;
  }

  /** Index of the row holding the cursor. */
  rowIndex(rows: NoteRow[] = this.rows()): number {
    let index = rows.length - 1;
    while (index > 0 && rows[index]!.start > this.cursor) index--;
    return index;
  }

  /** The first row to show so the cursor row stays on screen. */
  firstVisibleRow(rows: NoteRow[], visible: number): number {
    const at = this.rowIndex(rows);
    const last = Math.max(0, rows.length - visible);
    return Math.max(0, Math.min(at + ROWS_BELOW_CURSOR + 1 - visible, last));
  }

  /** Last cursor position that still belongs to row i. */
  private rowEnd(rows: NoteRow[], i: number): number {
    const end = rows[i]!.start + rows[i]!.text.length;
    // On a wrapped row, the position past the last character is the next row's start.
    return rows[i + 1]?.start === end ? end - 1 : end;
  }
}
