import { type AppDefinition } from "../app-definition";
import { createNotesAppWindow, NOTES_SURFACE_ID, NOTES_WINDOW_ID } from "./notes-app";

const notesApp: AppDefinition = {
  appId: "notes",
  title: "Notes",
  icon: "file-text",
  launch: (ctx) => ctx.launchInProcessApp(NOTES_WINDOW_ID, NOTES_SURFACE_ID, createNotesAppWindow),
};

export default notesApp;
