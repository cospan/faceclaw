import { appFilesDirPath, deletePathRecursively, listDirectory, readTextFile, writeBinaryFile } from "../../native/file-access";

/**
 * Notes live as plain Markdown files in the app's private storage, one per
 * note, named by when it was started. Nothing leaves the phone.
 */
const NOTES_DIRECTORY = "notes";
const NOTE_EXTENSION = ".md";
/** Longest title shown in the note list. */
const TITLE_MAX_CHARS = 40;
const PAD_WIDTH = 2;
const PAD_WIDTH_MILLIS = 3;

export type NoteSummary = { id: string; title: string; modifiedMs: number };

function directory(): string {
  return `${appFilesDirPath()}/${NOTES_DIRECTORY}`;
}

function pathOf(id: string): string {
  return `${directory()}/${id}${NOTE_EXTENSION}`;
}

function pad(value: number, width = PAD_WIDTH): string {
  return String(value).padStart(width, "0");
}

/** A name for a new note: the time it was started, which also sorts by age. */
export function newNoteId(now = new Date()): string {
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${date}-${time}-${pad(now.getMilliseconds(), PAD_WIDTH_MILLIS)}`;
}

/** The first line with something on it, trimmed to fit the list. */
export function titleOf(text: string): string {
  const line = text.split("\n").find((candidate) => candidate.trim().length > 0) ?? "";
  return line.trim().slice(0, TITLE_MAX_CHARS);
}

/** Saved notes, newest first. */
export function listNotes(): NoteSummary[] {
  const entries = listDirectory(directory()) ?? [];
  const notes: NoteSummary[] = [];
  for (const entry of entries) {
    if (entry.isDirectory || !entry.name.endsWith(NOTE_EXTENSION)) continue;
    const id = entry.name.slice(0, -NOTE_EXTENSION.length);
    notes.push({ id, title: titleOf(readTextFile(entry.path) ?? ""), modifiedMs: entry.modifiedMs });
  }
  return notes.sort((a, b) => b.modifiedMs - a.modifiedMs);
}

export function loadNote(id: string): string {
  return readTextFile(pathOf(id)) ?? "";
}

export function deleteNote(id: string): void {
  deletePathRecursively(pathOf(id));
}

/** Write the note; one with nothing in it is removed rather than kept. */
export function saveNote(id: string, text: string): void {
  if (text.trim().length === 0) {
    deletePathRecursively(pathOf(id));
    return;
  }
  if (!writeBinaryFile(pathOf(id), new TextEncoder().encode(text))) {
    console.warn(`notes: could not save ${id}`);
  }
}
