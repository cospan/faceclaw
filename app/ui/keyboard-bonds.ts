import { KeyboardBondsUnsupported } from "../g2/keyboard/client";
import type { KeyboardBond } from "../g2/keyboard/protocol";
import { keyboardService } from "../g2/keyboard/service";
import type { LayerContext } from "./layers";
import { MenuLayer, type MenuItem } from "./menu";

/**
 * Settings > Bluetooth keyboard > Stored keyboard bonds. The glasses keep a
 * bond for every keyboard address they paired with and refuse a new one once
 * five are stored ("no room"). A keyboard that takes a new random address
 * whenever its own pairings are cleared fills that up; this lists the stored
 * keyboard bonds and forgets the ones picked. Needs the g2flash
 * keyboard-forget firmware (LIST/FORGET); older firmware says so.
 */

const info = (label: string): MenuItem => ({ label, disabled: true, onSelect: () => {} });

type View =
  | { kind: "loading" }
  | { kind: "list"; bonds: KeyboardBond[] }
  | { kind: "confirm"; bonds: KeyboardBond[]; picked: KeyboardBond[] }
  | { kind: "working" }
  | { kind: "error"; message: string; retry: boolean };

class KeyboardBondsLayer extends MenuLayer {
  private ctx: LayerContext | null = null;
  private view: View = { kind: "loading" };
  private closed = false;

  constructor(viewport: { width: number; height: number }) {
    super("Stored keyboard bonds", [], {
      x: "center",
      y: 8,
      width: Math.min(320, viewport.width - 40),
      minHeight: Math.min(160, viewport.height - 40),
      maxHeight: Math.min(240, viewport.height - 40),
      depth: 5,
    });
  }

  open(ctx: LayerContext): void {
    this.ctx = ctx;
    ctx.stack.push(this);
    this.load();
  }

  onRemoved(): void {
    this.closed = true;
  }

  private show(view: View): void {
    if (this.closed) return;
    this.view = view;
    this.updateRows();
    this.ctx?.actions.requestRender();
  }

  private load(): void {
    this.show({ kind: "loading" });
    keyboardService.bridge.listBonds().then(
      (bonds) => this.show({ kind: "list", bonds }),
      (e: unknown) => this.show({
        kind: "error",
        message: e instanceof KeyboardBondsUnsupported ? "This firmware can't list bonds." : messageOf(e),
        retry: !(e instanceof KeyboardBondsUnsupported),
      }),
    );
  }

  private forget(picked: KeyboardBond[]): void {
    this.show({ kind: "working" });
    keyboardService.bridge.forgetBonds(picked).then(
      () => this.load(),
      (e: unknown) => this.show({ kind: "error", message: messageOf(e), retry: true }),
    );
  }

  private updateRows(): void {
    const view = this.view;
    const saved = keyboardService.snapshot().saved;
    const label = (bond: KeyboardBond): string => {
      const notes = [bond.address === saved?.address ? "this keyboard" : "", bond.valid ? "" : "unfinished"].filter(Boolean);
      return notes.length ? `${bond.address} (${notes.join(", ")})` : bond.address;
    };
    const rows: MenuItem[] = [];
    if (view.kind === "loading") {
      rows.push(info("Reading..."));
    } else if (view.kind === "working") {
      rows.push(info("Forgetting..."));
    } else if (view.kind === "error") {
      rows.push(info(view.message));
      if (view.retry) rows.push({ label: "Try again", onSelect: () => this.load() });
    } else if (view.kind === "list") {
      if (!view.bonds.length) rows.push(info("None stored."));
      const confirm = (picked: KeyboardBond[]): void => this.show({ kind: "confirm", bonds: view.bonds, picked });
      rows.push(...view.bonds.map((bond): MenuItem => ({ label: label(bond), onSelect: () => confirm([bond]) })));
      if (view.bonds.length > 1) rows.push({ label: `Forget all ${view.bonds.length}`, onSelect: () => confirm(view.bonds) });
    } else {
      const what = view.picked.length === 1 ? view.picked[0]!.address : `${view.picked.length} bonds`;
      rows.push(
        info(`Forget ${what}?`),
        info("That keyboard must pair again."),
        { label: "Forget", onSelect: () => this.forget(view.picked) },
        { label: "Cancel", onSelect: () => this.show({ kind: "list", bonds: view.bonds }) },
      );
    }
    const firstAction = rows.findIndex((row) => row.disabled !== true);
    this.setItems(rows, Math.max(0, firstAction));
  }
}

/** The row in the keyboard menu that opens the bond list. */
export function keyboardBondsMenuItem(disabled: boolean): MenuItem {
  return {
    label: "Stored keyboard bonds",
    disabled,
    onSelect: (ctx) => new KeyboardBondsLayer(ctx.stack.getBaseSize()).open(ctx),
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
