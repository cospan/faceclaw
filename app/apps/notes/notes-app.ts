import type { KeyEvent } from "../../g2/keyboard/keys";
import { keyboardService } from "../../g2/keyboard/service";
import { type Layer, type LayerContext } from "../../ui/layers";
import { MenuLayer, openModalMenu, type MenuItem } from "../../ui/menu";
import {
  createInProcessWindow,
  YieldAtRootLayer,
  type InProcessAppOptions,
  type InProcessWindow,
} from "../../ui/shell/in-process-window";
import { NoteEditorLayer } from "./editor-layer";
import { queueShare, type ShareResult } from "../../native/share-text";
import { deleteNote, listNotes, titleOf, loadNote, newNoteId, saveNote } from "./notes-store";

export const NOTES_WINDOW_ID = "notes";
export const NOTES_SURFACE_ID = "window:notes";

const HOME_LAYOUT = { page: true, width: 400 } as const;
const NEW_NOTE_LABEL = "+ New note";
const UNTITLED_LABEL = "(empty)";
const CONFIRM_DELETE_LABEL = "Press Delete again to remove";
const JOPLIN_PACKAGE = "net.cozic.joplin";
const JOPLIN_LABEL = "Joplin";
const NOTICE_MS = 2500;
const SEND_LABEL = "Send to Joplin";
const SHARE_NOTICES: Record<ShareResult, string> = {
  posted: "Tap phone notification to send",
  disabled: "Turn on FaceClaw notifications",
  failed: "Could not send the note",
};
const DELETE_TITLE = "Delete this note?";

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
  /** The note open in the editor. */
  let openId: string | null = null;
  /** A short answer shown in place of one note's title, and when to take it away. */
  let notice: { id: string; message: string } | null = null;
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;

  const requestRender = () => created?.requestRender();

  function refreshHome(selected?: number): void {
    const items: MenuItem[] = [{ label: NEW_NOTE_LABEL, onSelect: (ctx) => openNote(ctx, newNoteId()) }];
    rowIds = [null];
    for (const note of listNotes()) {
      const label =
        note.id === confirming ? CONFIRM_DELETE_LABEL : note.id === notice?.id ? notice.message : note.title || UNTITLED_LABEL;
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
      share: (text) => queueShare(text, titleOf(text), JOPLIN_PACKAGE, JOPLIN_LABEL),
    });
    editor = layer;
    openId = id;
    ctx.stack.push(layer);
  }

  /** "Send to Joplin" for a note on the list: the answer replaces the row's title for a moment. */
  function sendItem(id: string): MenuItem {
    return {
      label: SEND_LABEL,
      onSelect: (ctx) => {
        ctx.stack.pop();
        const text = loadNote(id);
        notice = { id, message: text.trim().length === 0 ? "Nothing to send" : SHARE_NOTICES[queueShare(text, titleOf(text), JOPLIN_PACKAGE, JOPLIN_LABEL)] };
        if (noticeTimer !== null) clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => {
          notice = null;
          noticeTimer = null;
          refreshHome(home.selectedIndex ?? 0);
          requestRender();
        }, NOTICE_MS);
        refreshHome(home.selectedIndex ?? 0);
        requestRender();
      },
    };
  }

  /** "Delete note" in the app menu: asks first, Cancel being the default. */
  function deleteItem(id: string, inEditor: NoteEditorLayer | null): MenuItem {
    return {
      label: "Delete note",
      onSelect: (ctx) =>
        openModalMenu(ctx, DELETE_TITLE, [
          { label: "Cancel", onSelect: (inner) => inner.stack.pop() },
          {
            label: "Delete",
            onSelect: (inner) => {
              deleteNote(id);
              if (inEditor) {
                inEditor.discard();
                inner.stack.popThrough(inEditor);
              } else {
                inner.stack.pop();
                inner.stack.pop();
              }
              refreshHome();
              requestRender();
            },
          },
        ]),
    };
  }

  /** The app menu: note actions in the editor, Delete for the selected note on the list. */
  function appMenuItems(): MenuItem[] {
    const top = topLayer();
    if (top !== null && top === editor && openId !== null) {
      const layer = editor;
      return [
        { label: SEND_LABEL, onSelect: (ctx) => { ctx.stack.pop(); layer.sendToJoplin(); } },
        { label: "Bigger text", onSelect: (ctx) => { ctx.stack.pop(); layer.resize(1); } },
        { label: "Smaller text", onSelect: (ctx) => { ctx.stack.pop(); layer.resize(-1); } },
        deleteItem(openId, layer),
      ];
    }
    const id = rowIds[home.selectedIndex ?? 0] ?? null;
    return id === null ? [] : [sendItem(id), deleteItem(id, null)];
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
    menuItems: appMenuItems,
    baseLayer: new YieldAtRootLayer(home),
    // The editor takes every key; on the list they are navigation, plus Delete;
    // over a menu they are navigation alone.
    handleKeyEvent: (event: KeyEvent) => {
      const top = topLayer();
      if (top === null) handleListKey(event);
      else if (top === editor) editor.handleKey(event);
      else keyboardService.handleUnhandledKey(event);
    },
    submitFrame: options.submitFrame,
    setSurfaceVisible: options.setSurfaceVisible,
    removeSurface: options.removeSurface,
    onClosed: options.onClosed,
  });
  return created;
}
