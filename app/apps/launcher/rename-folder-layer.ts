import type { KeyEvent } from "../../g2/keyboard/keys";
import { TextPageLayer } from "../../ui/menu";
import { FOLDER_NAME_MAX_LENGTH, renameFolder } from "./launcher-folders";

const HELP = "Type the new name, then Enter. Esc cancels.";
const TAKEN = "That name is taken.";
const CURSOR = "_";

/** Types a folder's new name on the hardware keyboard. */
export class RenameFolderLayer extends TextPageLayer {
  private name = "";
  private note = "";

  constructor(
    private readonly folder: string,
    private readonly requestRender: () => void,
    private readonly done: () => void,
  ) {
    super(`Rename ${folder}`, "");
    this.refresh();
  }

  handleKey(event: KeyEvent): void {
    if (event.phase !== "down") return;
    const { ctrl, alt, meta } = event.modifiers;
    this.note = "";
    if (event.key === "Escape") return this.done();
    if (event.key === "Enter") {
      if (!this.name.trim() || renameFolder(this.folder, this.name)) return this.done();
      this.note = TAKEN;
    } else if (event.key === "Backspace") {
      this.name = this.name.slice(0, -1);
    } else if (event.text && !ctrl && !alt && !meta) {
      this.name = (this.name + event.text).slice(0, FOLDER_NAME_MAX_LENGTH);
    }
    this.refresh();
    this.requestRender();
  }

  private refresh(): void {
    this.body = [`${this.name}${CURSOR}`, this.note || HELP].join("\n\n");
  }
}
