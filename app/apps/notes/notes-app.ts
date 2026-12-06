import type { KeyEvent } from "../../g2/keyboard/keys";
import { keyboardService } from "../../g2/keyboard/service";
import { type Layer, type LayerContext } from "../../ui/layers";
import { MenuLayer, type MenuItem } from "../../ui/menu";
import {
  createInProcessWindow,
  YieldAtRootLayer,
  type InProcessAppOptions,
  type InProcessWindow,
} from "../../ui/shell/in-process-window";
import { NoteEditorLayer } from "./editor-layer";
import { shareText } from "../../native/share-text";
import { deleteNote, listNotes, loadNote, newNoteId, saveNote } from "./notes-store";

export const NOTES_WINDOW_ID = "notes";
export const NOTES_SURFACE_ID = "window:notes";

const HOME_LAYOUT = { page: true, width: 400 } as const;
const NEW_NOTE_LABEL = "+ New note";
const UNTITLED_LABEL = "(empty)";
const CONFIRM_DELETE_LABEL = "Press Delete again to remove";
const JOPLIN_PACKAGE = "net.cozic.joplin";

/**
 * The Notes app window: a list of notes with "+ New note" first, newest note
 * next. Opening one pushes the editor (see NoteEditorLayer), which takes the
 * keyboard's keys; on the list the keys act as navigation, as in the other
 * apps, and Delete twice removes the selected note.
 */
export function createNotesAppWindow(options: InProcessAppOptions): InProcessWindow {
  const home = new MenuLayer("Notes", [], HOME_LAYOUT);
  let created: InProcessWindow | null = null;
  let editor: NoteEditorLayer | null = null;
  /** The note each list row stands for (null for "+ New note"), and the one waiting for a second Delete. */
  let rowIds: (string | null)[] = [];
  let confirming: string | null = null;

  const requestRender = () => created?.requestRender();

  function refreshHome(selected?: number): void {
    const items: MenuItem[] = [{ label: NEW_NOTE_LABEL, onSelect: (ctx) => openNote(ctx, newNoteId()) }];
    rowIds = [null];
    for (const note of listNotes()) {
      const label = note.id === confirming ? CONFIRM_DELETE_LABEL : note.title || UNTITLED_LABEL;
      items.push({ label, onSelect: (ctx) => openNote(ctx, note.id) });
      rowIds.push(note.id);
    }
    home.setItems(items, selected ?? 0);
  }

  /** Delete on the list: the first press asks, the second removes; any other key cancels. */
  function handleListKey(event: KeyEvent): void {
    if (event.phase !== "down") return;
    const selected = home.selectedIndex ?? 0;
    const id = rowIds[selected] ?? null;
    if (event.key === "Delete" && id !== null) {
      if (confirming === id) {
        deleteNote(id);
        confirming = null;
        refreshHome(selected);
      } else {
        confirming = id;
        refreshHome(selected);
      }
      requestRender();
      return;
    }
    if (confirming !== null) {
      confirming = null;
      refreshHome(selected);
    }
    keyboardService.handleUnhandledKey(event);
  }

  function openNote(ctx: LayerContext, id: string): void {
    const layer: NoteEditorLayer = new NoteEditorLayer(loadNote(id), {
      requestRender,
      save: (text) => saveNote(id, text),
      back: () => {
        ctx.stack.popThrough(layer);
        refreshHome();
        requestRender();
      },
      newNote: () => {
        ctx.stack.popThrough(layer);
        openNote(ctx, newNoteId());
        requestRender();
      },
      share: (text) => {
        if (text.trim().length > 0) shareText(text, JOPLIN_PACKAGE);
      },
    });
    editor = layer;
    ctx.stack.push(layer);
  }

  const topLayer = (): Layer | null => {
    let top: Layer | null = null;
    created?.stack.topMatches((layer) => {
      top = layer;
      return true;
    });
    return top;
  };

  refreshHome();

  created = createInProcessWindow({
    appId: "notes",
    windowId: NOTES_WINDOW_ID,
    title: "Notes",
    iconLetter: "N",
    icon: "file-text",
    closeable: true,
    actions: options.actions,
    baseLayer: new YieldAtRootLayer(home),
    // The editor takes every key; on the list they are navigation.
    handleKeyEvent: (event: KeyEvent) => {
      const top = topLayer();
      if (top !== null && top === editor) editor.handleKey(event);
      else handleListKey(event);
    },
    submitFrame: options.submitFrame,
    setSurfaceVisible: options.setSurfaceVisible,
    removeSurface: options.removeSurface,
    onClosed: options.onClosed,
  });
  return created;
}
