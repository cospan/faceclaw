/**
 * Asks on the glasses before connecting a keyboard found under the saved name
 * at a new address: a name proves nothing, and whatever connects can type into
 * a terminal. The keyboard isn't connected, so this is answered with the
 * glasses or ring. See connectIfMoved in app/g2/keyboard/bridge.ts.
 */
import { keyboardService } from "../g2/keyboard/service";
import { MenuLayer } from "./menu";
import { shell } from "./shell/shell";

const NOTIFICATION_KEY_PREFIX = "keyboard-moved:";
const PROMPT_LAYOUT = { page: true, width: 400 } as const;

/** Watch the keyboard bridge for a move to ask about. Call once. */
export function watchForMovedKeyboard(): void {
  let asked: string | null = null;
  keyboardService.subscribe(() => {
    const moved = keyboardService.snapshot().moved;
    if (!moved) {
      asked = null;
      return;
    }
    if (moved.address === asked) return;
    asked = moved.address;
    shell.postAppNotification({
      key: `${NOTIFICATION_KEY_PREFIX}${moved.address}`,
      createLayer: (close) => new MenuLayer(`${moved.name}: new address`, [
        // "No" first, so a stray tap connects nothing.
        { label: "Don't connect", onSelect: () => { close(); keyboardService.bridge.declineMoved(); } },
        {
          label: `Connect ${moved.address}`,
          onSelect: () => { close(); void keyboardService.bridge.acceptMoved().catch(() => {}); },
        },
      ], PROMPT_LAYOUT),
    });
  });
}
